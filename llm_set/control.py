#!/usr/bin/env python3
"""control.py — terminal panel to monitor and start/stop local LLM inference.

  ./control.py              interactive panel (arrows + hotkeys)
  ./control.py status       one-shot status table, then exit
  ./control.py start NAME   start one model (waits for health), then exit
  ./control.py stop NAME    stop one model, then exit

NAME = model folder name, model name, or its number (1..11; 0 = 10).  Env: REFRESH=seconds (default 2).
"""
import curses
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen

BASE = os.path.dirname(os.path.abspath(__file__))
REFRESH = float(os.environ.get("REFRESH", "2"))
HEALTH_TIMEOUT = 1.5

# (dir, label, port, container-name or "")
MODELS = [
    ("qwen3.8-flash-next",          "Qwen3.8-Flash-Next",           8080, ""),
    ("ornith-1.5-122b",             "Ornith-1.5-122B",              8081, ""),
    ("qwen3.8-27b",                 "Qwen3.8-27B Q4 (fast)",        8082, "gufo-qwen27"),
    ("qwen4-35b-a3b",               "Qwen4-35B-A3B (Gufo)",         8083, "gufo-qwen4"),
    ("qwen3.8-flash-next-halogen",  "Flash-Next (Halogen)",         8731, "qwen3.8-flash-next-halogen"),
    ("inkling-2-mini",              "Inkling-2-Mini",               8084, "gufo-inkling"),
    ("qwen3-coder-next",            "Qwen3-Coder-Next",             8085, ""),
    ("gigachat4-37b-a4b",           "GigaChat4-37B-A4B",            8086, ""),
    ("qwen4-35b-a3b-fable-5",       "Qwen4-35B-A3B Fable-5",        8087, ""),
    ("nemochonk-nano-95b-a7b",      "NemoChonk Nano 95B-A7B",       8088, ""),
    ("muse-glimmer-1.5-30b",        "Muse Glimmer 1.5 30B",         8089, ""),
]

# Old names kept as aliases so existing commands keep working.
ALIASES = {
    "qwen3_8_flash_next": "qwen3.8-flash-next",
    "ornith": "ornith-1.5-122b",
    "ornith15_122b": "ornith-1.5-122b",
    "qwen3_8_27b_opencode": "qwen3.8-27b",
    "qwen3_8_27b_gufo": "qwen3.8-27b",
    "qwen3_8_27b": "qwen3.8-27b",
    "qwen27": "qwen3.8-27b",
    "gufo_qwen27": "qwen3.8-27b",
    "qwen4": "qwen4-35b-a3b",
    "qwen4_35b_a3b": "qwen4-35b-a3b",
    "halogen": "qwen3.8-flash-next-halogen",
    "halogen_flash_next": "qwen3.8-flash-next-halogen",
    "halogen-flash-next": "qwen3.8-flash-next-halogen",
    "inkling": "inkling-2-mini",
    "inkling2_mini": "inkling-2-mini",
    "coder": "qwen3-coder-next",
    "qwen3_coder_next": "qwen3-coder-next",
    "qwen3coder_next": "qwen3-coder-next",
    "coder_next": "qwen3-coder-next",
    "gigachat4": "gigachat4-37b-a4b",
    "gigachat4_37b_a4b": "gigachat4-37b-a4b",
    "gigachat": "gigachat4-37b-a4b",
    "qwen4_fable_5": "qwen4-35b-a3b-fable-5",
    "qwen4_fable5": "qwen4-35b-a3b-fable-5",
    "qwen4-fable-5": "qwen4-35b-a3b-fable-5",
    "fable5": "qwen4-35b-a3b-fable-5",
    "fable_5": "qwen4-35b-a3b-fable-5",
    "qwen4fable": "qwen4-35b-a3b-fable-5",
    "nemochonk": "nemochonk-nano-95b-a7b",
    "nemochonk_nano": "nemochonk-nano-95b-a7b",
    "nemochonk-nano": "nemochonk-nano-95b-a7b",
    "nemochonk_nano_95b_a7b": "nemochonk-nano-95b-a7b",
    "nemochonk-nano-95b-a7b": "nemochonk-nano-95b-a7b",
    "muse": "muse-glimmer-1.5-30b",
    "glimmer": "muse-glimmer-1.5-30b",
    "muse_glimmer": "muse-glimmer-1.5-30b",
    "muse-glimmer": "muse-glimmer-1.5-30b",
    "muse-glimmer-1.5": "muse-glimmer-1.5-30b",
    "muse_glimmer_1_5": "muse-glimmer-1.5-30b",
    "muse-glimmer-1.5-30b": "muse-glimmer-1.5-30b",
    "muse_glimmer_1_5_30b": "muse-glimmer-1.5-30b",
    "meta-muse-glimmer": "muse-glimmer-1.5-30b",
    "glimmer-1.5": "muse-glimmer-1.5-30b",
    "glimmer-1.5-30b": "muse-glimmer-1.5-30b",
}


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "", text.lower())


# ---------- probing ----------

def health_ok(port):
    try:
        with urlopen(f"http://127.0.0.1:{port}/health", timeout=HEALTH_TIMEOUT) as r:
            return json.load(r).get("status") == "ok"
    except Exception:
        return False


def model_pid(d):
    """Live pid from the model's logs/*.pid file, else None."""
    root = os.path.realpath(os.path.join(BASE, d))
    for pf in glob.glob(os.path.join(root, "logs", "*.pid")):
        try:
            pid = int(open(pf).read().strip())
            os.kill(pid, 0)
        except Exception:
            continue
        # Guard against a stale pid file whose number was reused by another
        # process: the server or its wrapper always runs from the model dir.
        try:
            cwd = os.path.realpath(f"/proc/{pid}/cwd")
            cmdline = open(f"/proc/{pid}/cmdline", "rb").read().replace(b"\0", b" ").decode()
        except Exception:
            continue
        if cwd == root or cwd.startswith(root + os.sep) or root in cmdline:
            return pid
    return None


def _container_engine():
    for engine in ("podman", "docker"):
        if shutil.which(engine):
            return engine
    return None


def container_running(name):
    engine = _container_engine()
    if not name or not engine:
        return False
    try:
        out = subprocess.run(
            [engine, "ps", "-q", "--filter", f"name=^{name}$"],
            capture_output=True, text=True, timeout=5).stdout.strip()
        return bool(out)
    except Exception:
        return False


def _fmt_etime(seconds):
    """Format seconds like ps etime: [[DD-]hh:]mm:ss."""
    s = int(max(0, seconds))
    days, s = divmod(s, 86400)
    hours, s = divmod(s, 3600)
    mins, secs = divmod(s, 60)
    if days:
        return f"{days}-{hours:02d}:{mins:02d}:{secs:02d}"
    if hours:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def container_uptime(name):
    """Running time of a container (e.g. '01:23:45'), or '' if unknown."""
    engine = _container_engine()
    if not name or not engine:
        return ""
    try:
        out = subprocess.run(
            [engine, "inspect", "--format", "{{.State.StartedAt}}", name],
            capture_output=True, text=True, timeout=5).stdout.strip()
        if not out or out.startswith("0001-01-01"):
            return ""
        # RFC3339 with optional fraction and Z/offset; normalise so fromisoformat
        # accepts it on every Python version.
        m = re.match(
            r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?"
            r"(Z|[+-]\d{2}:\d{2})?$", out)
        if not m:
            return ""
        frac = (m.group(2) or "0")[:6].ljust(6, "0")
        tz = m.group(3)
        off = "+00:00" if tz in (None, "Z") else tz
        started = datetime.fromisoformat(f"{m.group(1)}.{frac}{off}")
        return _fmt_etime(time.time() - started.timestamp())
    except Exception:
        return ""


def _proc_rss(pid):
    """Resident set size of a pid in KiB from /proc, or 0 if unreadable."""
    try:
        with open(f"/proc/{pid}/status") as fh:
            for line in fh:
                if line.startswith("VmRSS:"):
                    return int(line.split()[1])
    except Exception:
        pass
    return 0


def _main_pid(pid):
    """Pid of the heaviest live descendant: pid files name the wrapper script
    (run.sh, RSS a few MB), while the real llama-server is its child."""
    if not pid:
        return pid
    best, seen, stack = (-1, pid), set(), [pid]
    while stack:
        p = stack.pop()
        if p in seen:
            continue
        seen.add(p)
        rss = _proc_rss(p)
        if rss > best[0]:
            best = (rss, p)
        try:
            for tid in os.listdir(f"/proc/{p}/task"):
                try:
                    with open(f"/proc/{p}/task/{tid}/children") as fh:
                        stack.extend(int(k) for k in fh.read().split())
                except (OSError, ValueError):
                    continue
        except OSError:
            continue
    return best[1]


def proc_info(pid):
    """(uptime, cpu%, mem) for a pid via ps; empty strings if unknown."""
    if not pid:
        return ("", "", "")
    pid = _main_pid(pid)
    try:
        out = subprocess.run(
            ["ps", "-o", "etime=", "-o", "pcpu=", "-o", "rss=", "-p", str(pid)],
            capture_output=True, text=True, timeout=5).stdout.split()
        et, cpu, rss = (out + ["", "", ""])[:3]
        # ps reports RSS in KiB; convert KiB -> GiB.
        gib = f"{int(rss) / 2**20:.1f}G" if rss.isdigit() else ""
        return (et, cpu, gib)
    except Exception:
        return ("", "", "")


def mem_gib():
    """(used, total) GiB from /proc/meminfo."""
    d = {}
    with open("/proc/meminfo") as fh:
        for line in fh:
            k, _, rest = line.partition(":")
            parts = rest.split()
            if parts:
                d[k.strip()] = int(parts[0])
    total, avail = d.get("MemTotal", 0), d.get("MemAvailable", 0)
    return (total - avail) / 2**20, total / 2**20


def _read_int(path):
    try:
        with open(path) as fh:
            return int(fh.read().strip())
    except Exception:
        return None


def gpu_stats():
    """(busy%, used GiB, total GiB) of GPU memory (GTT + VRAM) over DRM cards."""
    busy = None
    used = total = 0
    found = False
    for dev in glob.glob("/sys/class/drm/card*/device"):
        card = os.path.basename(os.path.dirname(dev))
        if not re.fullmatch(r"card\d+", card):
            continue  # skip the card<->connector symlinks
        found = True
        b = _read_int(os.path.join(dev, "gpu_busy_percent"))
        if b is not None:
            busy = b if busy is None else max(busy, b)
        used += _read_int(os.path.join(dev, "mem_info_gtt_used")) or 0
        used += _read_int(os.path.join(dev, "mem_info_vram_used")) or 0
        total += _read_int(os.path.join(dev, "mem_info_gtt_total")) or 0
        total += _read_int(os.path.join(dev, "mem_info_vram_total")) or 0
    if not found:
        return (None, None, None)
    gib = 2**30
    return (busy, used / gib if used else None, total / gib if total else None)


def usage_line():
    """One-line host summary: system RAM plus GPU compute/memory load."""
    used, total = mem_gib()
    parts = [f"MEM {used:.1f}/{total:.1f} GiB"]
    busy, gpu_used, gpu_total = gpu_stats()
    if gpu_used is not None:
        parts.append(f"GPU mem {gpu_used:.1f}/{gpu_total:.0f} GiB"
                     if gpu_total else f"GPU mem {gpu_used:.1f} GiB")
    if busy is not None:
        parts.append(f"GPU compute {busy}%")
    return " | ".join(parts)


# Current throughput, e.g. llama.cpp "tg = 46.84 t/s" / "eval time = ...
# tokens per second" / live "prompt processing ... = 350.1 tokens per second",
# gufo "decode_tps=34.2" and halogen "mtp 1644 tok in 25.75s = 63.85 t/s"
# (anchored on "tok in" so the prefill "= 1337 t/s" later on the same line is
# not picked up).  Zero values (e.g. decode_tps=0.0 from a cancelled request)
# are skipped so the last real speed stays visible.
RE_TG = re.compile(r"\btg\s*=\s*([0-9.]+)\s*t/s")
RE_DECODE = re.compile(r"\bdecode_tps=([0-9.]+)")
RE_TOKENS = re.compile(r"([0-9.]+)\s+tokens per second")
RE_MTP = re.compile(r"\b\d+ tok in [0-9.]+s = ([0-9.]+)\s*t/s")
_TOK_CACHE = {}  # path -> (mtime_ns, size, value)


def _fmt_tok_s(value):
    value = float(value)
    if value <= 0:
        return ""
    # Keep the 5-column TOK/S field fitting even for very fast prefill.
    return f"{value:.1f}" if value < 1000 else f"{value:.0f}"


def _parse_tok_s(text):
    for line in reversed(text.splitlines()):
        m = RE_TG.search(line) or RE_DECODE.search(line) or RE_MTP.search(line)
        if m:
            val = _fmt_tok_s(m.group(1))
            if val:
                return val
        # Generation summary ("eval time", not "prompt eval time") plus live
        # prompt-processing progress, so throughput updates during prefill too.
        if (("eval time" in line and "prompt eval" not in line)
                or "prompt processing" in line):
            m = RE_TOKENS.search(line)
            if m:
                val = _fmt_tok_s(m.group(1))
                if val:
                    return val
    return ""


def last_tok_s(d):
    """Latest tok/s (prefill or decode) from the model's server logs, or ''."""
    ldir = os.path.join(BASE, d, "logs")
    logs = []
    try:
        with os.scandir(ldir) as entries:
            for e in entries:
                if e.name == "server.out" or e.name.endswith("-server.log"):
                    try:
                        logs.append((e.stat().st_mtime, e.path))
                    except OSError:
                        pass
    except OSError:
        return ""
    logs.sort(reverse=True)
    for _mtime, path in logs:
        try:
            st = os.stat(path)
            cached = _TOK_CACHE.get(path)
            if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
                val = cached[2]
            else:
                with open(path, "rb") as fh:
                    fh.seek(max(0, st.st_size - 262144))
                    text = fh.read().decode("utf-8", "replace")
                val = _parse_tok_s(text)
                _TOK_CACHE[path] = (st.st_mtime_ns, st.st_size, val)
        except Exception:
            continue
        if val:
            return val
    return ""


# Containerized servers (halogen) log to the container, not to logs/*.log.
# `engine logs` is comparatively slow, so cache the value briefly.
_CTR_TOK_CACHE = {}  # name -> (monotonic, value)
CTR_TOK_TTL = 5.0


def container_tok_s(name):
    """Most recent generation tok/s from a container's logs, or ''."""
    if not name:
        return ""
    hit = _CTR_TOK_CACHE.get(name)
    if hit and time.monotonic() - hit[0] < CTR_TOK_TTL:
        return hit[1]
    val = ""
    engine = _container_engine()
    if engine:
        try:
            out = subprocess.run(
                [engine, "logs", "--tail", "500", name],
                capture_output=True, text=True, timeout=10)
            val = _parse_tok_s(out.stdout + "\n" + out.stderr)
        except Exception:
            val = ""
    _CTR_TOK_CACHE[name] = (time.monotonic(), val)
    return val


def container_stats(name):
    """(cpu%, mem) of a running podman/docker container, e.g. ('2.13', '1.2GiB')."""
    engine = _container_engine()
    if not engine:
        return ("", "")
    try:
        out = subprocess.run(
            [engine, "stats", "--no-stream", "--format", "{{.CPUPerc}}\t{{.MemUsage}}", name],
            capture_output=True, text=True, timeout=10).stdout.split()
        if len(out) >= 2:
            cpu, mem = out[0], out[1]
            return (cpu.rstrip("%"), mem)
    except Exception:
        pass
    return ("", "")


def probe(entry):
    """Return dict with state/pid/uptime/cpu/mem for one model."""
    d, _label, port, cont = entry
    pid = model_pid(d)
    up, cpu, mem = proc_info(pid)
    running = health_ok(port)
    ctr_up = bool(cont) and container_running(cont)
    if ctr_up:  # containerized server: prefer container stats over wrapper pid
        # Container uptime works even without a pid file (halogen keeps none).
        cup = container_uptime(cont)
        if cup:
            up = cup
        ccpu, cmem = container_stats(cont)
        if ccpu or cmem:
            cpu, mem = ccpu, cmem
    if running:
        state = "RUNNING"
    elif pid or ctr_up:
        state = "STARTING"
    else:
        state = "STOPPED"
    return {"state": state, "pid": pid, "up": up, "cpu": cpu, "mem": mem,
            "tok": last_tok_s(d) or container_tok_s(cont), "ctr": ctr_up}


def probe_all():
    with ThreadPoolExecutor(max_workers=len(MODELS)) as ex:
        return list(ex.map(probe, MODELS))


# ---------- actions ----------

def run_script(d, script):
    """Launch scripts/<script> detached; output appended to logs/panel.log."""
    mdir = os.path.join(BASE, d)
    os.makedirs(os.path.join(mdir, "logs"), exist_ok=True)
    log = open(os.path.join(mdir, "logs", "panel.log"), "a")
    try:
        subprocess.Popen([os.path.join(mdir, "scripts", script)],
                         cwd=mdir, stdout=log, stderr=subprocess.STDOUT,
                         stdin=subprocess.DEVNULL, start_new_session=True)
    finally:
        log.close()


def resolve(name):
    """Accept a number, folder name, display name, old name, or unique slug."""
    name = (name or "").strip()
    if name.isdigit():
        n = int(name)
        if 1 <= n <= len(MODELS):
            return MODELS[n - 1][0]
        if n == 0 and len(MODELS) >= 10:
            return MODELS[9][0]
    low = name.lower()
    low = ALIASES.get(low, low)
    for d, label, _p, _c in MODELS:
        if low in (d.lower(), label.lower()):
            return d
    key = _slug(low)
    if key:
        for d, label, _p, _c in MODELS:
            if key in (_slug(d), _slug(label)):
                return d
    sys.exit(f"unknown model: {name}")


def cmd_start(name):
    d = resolve(name)
    print(f"starting {d} ...")
    sys.exit(subprocess.run([os.path.join(BASE, d, "scripts", "start.sh")],
                            cwd=os.path.join(BASE, d)).returncode)


def cmd_stop(name):
    d = resolve(name)
    print(f"stopping {d} ...")
    sys.exit(subprocess.run([os.path.join(BASE, d, "scripts", "stop.sh")],
                            cwd=os.path.join(BASE, d)).returncode)


# ---------- one-shot status ----------

def cmd_status():
    rows = probe_all()
    name_w = max(len(label) for _d, label, _p, _c in MODELS)
    dir_w = max(len(d) for d, _l, _p, _c in MODELS)
    print(f"{'#':<3} {'NAME':<{name_w}} {'FOLDER':<{dir_w}} {'PORT':<6} {'STATE':<10} DETAILS")
    for i, ((d, label, port, _c), st) in enumerate(zip(MODELS, rows), 1):
        parts = []
        if st["pid"]:
            parts.append(f"pid {st['pid']}")
        if st["up"]:
            parts.append(f"up {st['up']}")
        if st["cpu"]:
            parts.append(f"cpu {st['cpu']}%")
        if st["mem"]:
            parts.append(f"mem {st['mem']}")
        if st["tok"]:
            parts.append(f"last {st['tok']} t/s")
        if st["ctr"]:
            parts.append("container")
        print(f"{i:<3} {label:<{name_w}} {d:<{dir_w}} {port:<6} {st['state']:<10} {' '.join(parts)}")
    print(f"\n{usage_line()}")


# ---------- interactive panel ----------

def _clip(text, width):
    """Trim text to width columns, marking an ellipsis when it does not fit."""
    if width <= 0:
        return ""
    if len(text) <= width:
        return text
    return text[:width - 1] + "…" if width > 1 else text[:1]


def _clip_mid(text, width):
    """Trim from the middle so both the model prefix and engine suffix survive."""
    if width <= 0:
        return ""
    if len(text) <= width:
        return text
    if width <= 3:
        return text[:width]
    left = (width - 1) // 2
    right = width - 1 - left
    return text[:left] + "…" + text[-right:]


def draw(stdscr, states, sel, msg, colors):
    stdscr.erase()
    h, w = stdscr.getmaxyx()

    def add(row, col, text, attr=curses.A_NORMAL):
        if 0 <= row < h and col < w:
            try:
                stdscr.addstr(row, col, text[:max(0, w - col)], attr)
            except curses.error:
                pass
    title = " LLM INFERENCE CONTROL "
    add(0, 1, title, curses.A_BOLD | (colors.get("TITLE", 0) if colors else 0))
    add(0, 1 + len(title),
        time.strftime("  %a %Y-%m-%d %H:%M:%S") + f"  refresh {REFRESH:g}s",
        curses.A_DIM)

    # Two identity columns (display name + folder) that adapt to the terminal
    # width: the name keeps priority, the folder is shortened first.
    name_w = max(len(label) for _d, label, _p, _c in MODELS)
    dir_w = max(len(d) for d, _l, _p, _c in MODELS)
    avail = max(0, w - 49)  # columns left for the name and folder
    if dir_w and avail - name_w < 8:
        dir_w = 0  # too narrow: keep the readable model name, drop the folder
    else:
        dir_w = min(dir_w, max(0, avail - name_w))
    name_w = max(0, min(name_w, max(0, avail - dir_w)))
    x_name = 5
    x_port = x_name + name_w + 1 + (dir_w + 1 if dir_w else 0)
    x_state = x_port + 4 + 1
    x_tok = x_state + 8 + 1
    x_up = x_tok + 5 + 1
    x_cpu = x_up + 8 + 1
    x_mem = x_cpu + 5 + 1
    line_w = min(w - 2, x_mem + 6)

    add(1, 1, "─" * line_w, curses.A_DIM)
    header = f"{'#':<3} {_clip('NAME', name_w):<{name_w}} "
    if dir_w:
        header += f"{_clip('FOLDER', dir_w):<{dir_w}} "
    header += f"{'PORT':<4} {'STATE':<8} {'TOK/S':<5} {'UPTIME':<8} {'CPU%':<5} MEM"
    add(2, 1, header, curses.A_BOLD)
    add(3, 1, "─" * line_w, curses.A_DIM)

    for i, ((d, label, port, _c), st) in enumerate(zip(MODELS, states)):
        row, attr = 4 + i, (curses.A_REVERSE if i == sel else curses.A_NORMAL)
        mark = "▶" if i == sel else " "
        et, cpu, mem, tok = st["up"], st["cpu"], st["mem"], (st["tok"] or "-")
        if st["ctr"] and not et:
            et = "up"
        prefix = f"{mark}{i + 1:<2} {_clip(label, name_w):<{name_w}} "
        if dir_w:
            prefix += f"{_clip_mid(d, dir_w):<{dir_w}} "
        prefix += f"{port:<4} "
        add(row, 1, prefix, attr)
        state = st["state"]
        sattr = attr | (colors[state] if colors else 0)
        add(row, x_state, f"{state:<8}", sattr)
        add(row, x_tok, f"{tok:<5}", attr)
        add(row, x_up, f"{_clip(et, 8):<8}", attr)
        add(row, x_cpu, f"{cpu:<5}", attr)
        add(row, x_mem, mem, attr)

    foot = 4 + len(MODELS)
    add(foot, 1, "─" * line_w, curses.A_DIM)
    d, label, port, _c = MODELS[sel]
    add(foot + 1, 1, " selected: ", curses.A_NORMAL)
    add(foot + 1, 13, label, curses.A_BOLD | (colors.get("TITLE", 0) if colors else 0))
    add(foot + 1, 13 + len(label), f"  [{d}]  http://127.0.0.1:{port}", curses.A_DIM)
    keys = f"s start  x stop  a start-all  k stop-all  ↑/↓/1-9,0,- select  r refresh  q quit"
    add(foot + 2, 1, keys, curses.A_DIM)
    if msg:
        add(foot + 3, 1, msg[:w - 2], curses.A_NORMAL)
    add(foot + 4 if msg else foot + 3, 1, usage_line(), curses.A_DIM)
    stdscr.noutrefresh()
    curses.doupdate()


def panel(stdscr):
    curses.curs_set(0)
    colors = None
    if curses.has_colors():
        try:
            curses.start_color()
            curses.use_default_colors()
            curses.init_pair(1, curses.COLOR_GREEN, -1)
            curses.init_pair(2, curses.COLOR_YELLOW, -1)
            curses.init_pair(3, curses.COLOR_RED, -1)
            curses.init_pair(4, curses.COLOR_CYAN, -1)
            colors = {"RUNNING": curses.color_pair(1),
                      "STARTING": curses.color_pair(2),
                      "STOPPED": curses.color_pair(3),
                      "TITLE": curses.color_pair(4)}
        except curses.error:
            colors = None

    sel, msg = 0, ""
    states = probe_all()
    stdscr.timeout(int(REFRESH * 1000))

    while True:
        draw(stdscr, states, sel, msg, colors)
        key = stdscr.getch()
        if key in (-1, ord("r"), ord("R"), curses.KEY_RESIZE):
            pass  # just redraw with fresh data
        elif key in (ord("q"), ord("Q")):
            return
        elif key in (curses.KEY_UP,):
            sel = max(0, sel - 1)
        elif key in (curses.KEY_DOWN,):
            sel = min(len(MODELS) - 1, sel + 1)
        elif (ord("1") <= key <= ord("9") and key - ord("1") < len(MODELS)) or \
                (key == ord("0") and len(MODELS) >= 10) or \
                (key == ord("-") and len(MODELS) >= 11):
            if key == ord("-"):
                sel = 10
            else:
                sel = 9 if key == ord("0") else key - ord("1")
        elif key in (ord("s"), ord("S")):
            d, label, _port, _c = MODELS[sel]
            st = states[sel]
            if st["state"] == "RUNNING":
                msg = f"[{time.strftime('%H:%M:%S')}] {label} already running"
            elif st["state"] == "STARTING":
                msg = f"[{time.strftime('%H:%M:%S')}] {label} is already starting"
            else:
                run_script(d, "start.sh")
                msg = f"[{time.strftime('%H:%M:%S')}] starting {label} [{d}] ... (STARTING until health)"
            states = probe_all()
            continue
        elif key in (ord("x"), ord("X")):
            d, label = MODELS[sel][0], MODELS[sel][1]
            run_script(d, "stop.sh")
            msg = f"[{time.strftime('%H:%M:%S')}] stopping {label} [{d}] ..."
            states = probe_all()
            continue
        elif key in (ord("a"), ord("A")):
            n = 0
            for (d, label, port, _c), st in zip(MODELS, states):
                # skip STARTING too: launching a second start.sh for a model
                # that is already coming up would race on the same port/log.
                if st["state"] == "STOPPED":
                    run_script(d, "start.sh")
                    n += 1
            msg = f"[{time.strftime('%H:%M:%S')}] start requested for {n} stopped model(s)"
            states = probe_all()
            continue
        elif key in (ord("k"), ord("K")):
            for d, label, _p, _c in MODELS:
                run_script(d, "stop.sh")
            msg = f"[{time.strftime('%H:%M:%S')}] stop requested for all models"
            states = probe_all()
            continue
        states = probe_all()


# ---------- entry ----------

def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else "panel"
    if arg == "status":
        cmd_status()
    elif arg == "start":
        cmd_start(sys.argv[2] if len(sys.argv) > 2 else "")
    elif arg == "stop":
        cmd_stop(sys.argv[2] if len(sys.argv) > 2 else "")
    elif arg == "panel":
        try:
            curses.wrapper(panel)
        except KeyboardInterrupt:
            pass
    else:
        sys.exit("usage: control.py [panel|status|start NAME|stop NAME]")


if __name__ == "__main__":
    main()
