#!/usr/bin/env python3
"""op_ctx.py — set per-model context windows and sync OpenCode/Pi settings.

Each model directory stores its start-up context in `.ctx` (read by every
model launcher). This tool is the single control point for that file and for
the matching client settings:

  op_ctx list                         show saved/running/OpenCode/Pi contexts
  op_ctx sync                         create missing .ctx and fix client configs
  op_ctx get MODEL                    show one model
  op_ctx set MODEL CTX [--restart]    save .ctx, sync configs, optionally restart/start
  op_ctx set MODEL CTX --start        save .ctx, sync configs, start the model
  op_ctx MODEL CTX                    shorthand for `set MODEL CTX`

CTX accepts bytes or K/M suffixes (262144, 256K, 1M). MODEL accepts a folder
name, display name, number (1..11, 0 = 10), or alias such as `muse`.

Files synced:
  ~/.config/opencode/opencode.json   local provider model limit.context
  ~/.pi/agent/models.json            local provider model contextWindow

Override paths with OPENCODE_CONFIG / PI_MODELS or --opencode / --pi.
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from urllib.parse import urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
if BASE not in sys.path:
    sys.path.insert(0, BASE)

import control  # noqa: E402  (same directory, safe: has __main__ guard)

OPENCODE_CONFIG = os.environ.get(
    "OPENCODE_CONFIG", os.path.expanduser("~/.config/opencode/opencode.json")
)
PI_MODELS = os.environ.get(
    "PI_MODELS", os.path.expanduser("~/.pi/agent/models.json")
)
DEFAULT_CTX = 262144
MIN_CTX = 1024

# Native / practical maximum context per model folder.
MAX_CTX = {
    "qwen3.8-flash-next": 262144,
    "ornith-1.5-122b": 262144,
    "qwen3.8-27b": 262144,
    "qwen4-35b-a3b": 1048576,
    "qwen3.8-flash-next-halogen": 262144,
    "inkling-2-mini": 1048576,
    "qwen3-coder-next": 262144,
    "gigachat4-37b-a4b": 1048576,
    "qwen4-35b-a3b-fable-5": 1048576,
    "nemochonk-nano-95b-a7b": 1048576,
    "muse-glimmer-1.5-30b": 1048576,
}

# Pi model entries missing from the current ~/.pi/agent/models.json.
PI_TEMPLATES = {
    "nemochonk-nano-95b-a7b": {
        "provider": "nemochonk-local",
        "name": "NemoChonk Nano 95B-A7B (local llama.cpp)",
        "baseUrl": "http://127.0.0.1:8088/v1",
        "models": [
            {
                "id": "nemochonk-nano-95b-a7b",
                "name": "NemoChonk Nano 95B-A7B Preview UD-Q4_K_XL",
                "reasoning": True,
                "input": ["text"],
                "contextWindow": DEFAULT_CTX,
                "maxTokens": 32768,
            }
        ],
    },
    "muse-glimmer-1.5-30b": {
        "provider": "muse-glimmer-local",
        "name": "Muse Glimmer 1.5 30B (local llama.cpp)",
        "baseUrl": "http://127.0.0.1:8089/v1",
        "models": [
            {
                "id": "muse-glimmer-1.5-30b",
                "name": "Muse Glimmer 1.5 30B UD-Q4_K_XL",
                "reasoning": True,
                "input": ["text", "image"],
                "contextWindow": DEFAULT_CTX,
                "maxTokens": 32768,
            }
        ],
    },
}

PORT_TO_MODEL = {port: d for d, _label, port, _cont in control.MODELS}
MODEL_INFO = {d: (label, port, cont) for d, label, port, cont in control.MODELS}


def resolve_model(name: str) -> str:
    name = (name or "").strip()
    if name.isdigit():
        n = int(name)
        if 1 <= n <= len(control.MODELS):
            return control.MODELS[n - 1][0]
        if n == 0 and len(control.MODELS) >= 10:
            return control.MODELS[9][0]
    low = name.lower()
    low = control.ALIASES.get(low, low)
    for d, label, _p, _c in control.MODELS:
        if low in (d.lower(), label.lower()):
            return d
    key = control._slug(low)
    if key:
        for d, label, _p, _c in control.MODELS:
            if key in (control._slug(d), control._slug(label)):
                return d
    raise ValueError(f"unknown model: {name}")


def parse_ctx(value) -> int:
    s = str(value).strip().lower().replace("_", "").replace(",", "")
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*([km]?)", s)
    if not m:
        raise ValueError(f"invalid context value: {value!r} (use bytes, 256K or 1M)")
    n = float(m.group(1)) * {"": 1, "k": 1024, "m": 1024 * 1024}[m.group(2)]
    if n != int(n):
        raise ValueError(f"context must resolve to an integer: {value!r}")
    out = int(n)
    if out < MIN_CTX or out % 1024 != 0:
        raise ValueError(
            f"context must be a multiple of 1024 and >= {MIN_CTX}, got {out}"
        )
    return out


def validate_ctx(model: str, ctx: int) -> int:
    max_ctx = MAX_CTX.get(model, 1048576)
    if ctx < MIN_CTX or ctx % 1024 != 0:
        raise ValueError(
            f"context must be a multiple of 1024 and >= {MIN_CTX}, got {ctx}"
        )
    if ctx > max_ctx:
        raise ValueError(
            f"{model}: context {ctx} exceeds max {max_ctx} ({ctx_label(max_ctx)})"
        )
    return ctx


def ctx_label(ctx: int) -> str:
    if ctx % 1048576 == 0:
        return f"{ctx // 1048576}M"
    if ctx % 1024 == 0:
        return f"{ctx // 1024}K"
    return str(ctx)


def ctx_path(model: str) -> str:
    return os.path.join(BASE, model, ".ctx")


def read_saved_ctx(model: str) -> int | None:
    path = ctx_path(model)
    if not os.path.exists(path):
        return None
    raw = open(path, encoding="utf-8").read().strip()
    if not raw.isdigit():
        raise ValueError(f"{path}: invalid .ctx content {raw!r}")
    return validate_ctx(model, int(raw))


def write_saved_ctx(model: str, ctx: int) -> str:
    path = ctx_path(model)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(f"{ctx}\n")
    return path


def _provider_port(obj: dict) -> int | None:
    settings = obj.get("settings")
    settings = settings if isinstance(settings, dict) else {}
    url = (
        obj.get("baseURL")
        or obj.get("baseUrl")
        or settings.get("baseURL")
        or settings.get("baseUrl")
    )
    if not isinstance(url, str):
        return None
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    host = (parsed.hostname or "").lower()
    if host not in ("127.0.0.1", "localhost", "::1"):
        return None
    return parsed.port


def _service_ctx(model: str) -> int | None:
    """Actual n_ctx from a running llama.cpp server, if available."""
    _label, port, _cont = MODEL_INFO[model]
    for path in ("/props", "/v1/props"):
        try:
            with urllib.request.urlopen(
                f"http://127.0.0.1:{port}{path}", timeout=1.5
            ) as r:
                data = json.load(r)
            gen = data.get("default_generation_settings") or {}
            n = gen.get("n_ctx") or data.get("n_ctx")
            if isinstance(n, int) and n > 0:
                return n
        except Exception:
            continue
    return None


def _provided_ctxs(provider: dict, key: str) -> list[int]:
    models = provider.get("models") or []
    items = models.values() if isinstance(models, dict) else models
    vals = []
    for item in items:
        if isinstance(item, dict):
            if key == "limit":
                n = (item.get("limit") or {}).get("context")
            else:
                n = item.get("contextWindow")
            if isinstance(n, int):
                vals.append(n)
    return vals


def _load_json(path: str, default: dict) -> tuple[dict, bool]:
    if not os.path.exists(path):
        return copy.deepcopy(default), False
    with open(path, encoding="utf-8") as fh:
        return json.load(fh), True


def _write_json(path: str, data: dict) -> None:
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    mode = os.stat(path).st_mode & 0o777 if os.path.exists(path) else 0o644
    fd, tmp = tempfile.mkstemp(prefix=".op_ctx-", suffix=".json", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2, ensure_ascii=False)
            fh.write("\n")
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


CTX_SUFFIX_RE = re.compile(r"\s*·\s*[^·]*\bctx\b.*$", re.IGNORECASE)


def format_model_name(name: str, ctx: int) -> str:
    base = CTX_SUFFIX_RE.sub("", name or "").strip()
    if re.search(r"\bctx\b", base, re.IGNORECASE):
        base = re.sub(
            r"\s*[-–—]?\s*\([^()]*\bctx\b[^()]*\)\s*$", "", base, flags=re.IGNORECASE
        ).strip()
    return f"{base} · {ctx_label(ctx)} ctx" if base else base


def _needed_contexts(
    models: list[str], opencode_path: str, pi_path: str
) -> dict[str, int]:
    oc, _ = _load_json(opencode_path, {"providers": {}})
    pi, _ = _load_json(pi_path, {"providers": {}})
    out: dict[str, int] = {}
    for model in models:
        try:
            saved = read_saved_ctx(model)
        except ValueError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            raise SystemExit(1)
        if saved is not None:
            out[model] = saved
            continue
        candidates = []
        running = _service_ctx(model)
        if running:
            candidates.append(running)
        port = MODEL_INFO[model][1]
        for prov in (oc.get("providers") or {}).values():
            if _provider_port(prov) == port:
                candidates.extend(_provided_ctxs(prov, "limit"))
        for prov in (pi.get("providers") or {}).values():
            if _provider_port(prov) == port:
                candidates.extend(_provided_ctxs(prov, "contextWindow"))
        picked = DEFAULT_CTX
        max_ctx = MAX_CTX.get(model, DEFAULT_CTX)
        for cand in candidates:
            if MIN_CTX <= cand <= max_ctx and cand % 1024 == 0:
                picked = cand
                break
        picked = min(picked, max_ctx)
        write_saved_ctx(model, picked)
        print(f"init {model}: wrote .ctx = {picked} ({ctx_label(picked)})")
        out[model] = picked
    return out


def sync_opencode(path: str, ctxs: dict[str, int]) -> list[str]:
    data, existed = _load_json(path, {"$schema": "https://opencode.ai/config.json", "providers": {}})
    changes: list[str] = []
    for pname, prov in (data.get("providers") or {}).items():
        if not isinstance(prov, dict):
            continue
        model = PORT_TO_MODEL.get(_provider_port(prov))
        if not model or model not in ctxs:
            continue
        ctx = ctxs[model]
        for mid, item in (prov.get("models") or {}).items():
            if not isinstance(item, dict):
                continue
            limit = item.setdefault("limit", {})
            old = limit.get("context")
            if old != ctx:
                changes.append(f"opencode {pname}/{mid}: context {old} -> {ctx}")
                limit["context"] = ctx
            out = limit.get("output")
            if isinstance(out, int) and out > ctx:
                changes.append(f"opencode {pname}/{mid}: output {out} -> {ctx}")
                limit["output"] = ctx
            old_name = item.get("name")
            if isinstance(old_name, str):
                new_name = format_model_name(old_name, ctx)
                if new_name != old_name:
                    changes.append(f"opencode {pname}/{mid}: name -> {new_name!r}")
                    item["name"] = new_name
    if changes:
        _write_json(path, data)
    elif not existed:
        _write_json(path, data)
    return changes


def sync_pi(path: str, ctxs: dict[str, int]) -> list[str]:
    data, existed = _load_json(
        path, {"$schema": "https://pi.dev/schemas/models.schema.json", "providers": {}}
    )
    providers = data.setdefault("providers", {})
    changes: list[str] = []
    seen: set[str] = set()
    for pname, prov in providers.items():
        if not isinstance(prov, dict):
            continue
        model = PORT_TO_MODEL.get(_provider_port(prov))
        if not model or model not in ctxs:
            continue
        seen.add(model)
        ctx = ctxs[model]
        for item in prov.get("models") or []:
            if not isinstance(item, dict):
                continue
            mid = item.get("id", "?")
            old = item.get("contextWindow")
            if old != ctx:
                changes.append(f"pi {pname}/{mid}: contextWindow {old} -> {ctx}")
                item["contextWindow"] = ctx
            max_tokens = item.get("maxTokens")
            if isinstance(max_tokens, int) and max_tokens > ctx:
                changes.append(f"pi {pname}/{mid}: maxTokens {max_tokens} -> {ctx}")
                item["maxTokens"] = ctx
            old_name = item.get("name")
            if isinstance(old_name, str):
                new_name = format_model_name(old_name, ctx)
                if new_name != old_name:
                    changes.append(f"pi {pname}/{mid}: name -> {new_name!r}")
                    item["name"] = new_name

    for model, template in PI_TEMPLATES.items():
        if model in seen or model not in ctxs:
            continue
        ctx = ctxs[model]
        entry = {
            "name": template["name"],
            "baseUrl": template["baseUrl"],
            "api": "openai-completions",
            "apiKey": "local",
            "models": copy.deepcopy(template["models"]),
        }
        for item in entry["models"]:
            item["contextWindow"] = ctx
            if isinstance(item.get("maxTokens"), int) and item["maxTokens"] > ctx:
                item["maxTokens"] = ctx
            item["name"] = format_model_name(item["name"], ctx)
        providers[template["provider"]] = entry
        changes.append(
            f"pi {template['provider']}: added model {entry['models'][0]['id']} "
            f"with contextWindow {ctx} ({ctx_label(ctx)})"
        )

    if changes:
        _write_json(path, data)
    elif not existed:
        _write_json(path, data)
    return changes


def sync_all(
    models: list[str], opencode_path: str, pi_path: str, quiet: bool = False
) -> dict[str, int]:
    ctxs = _needed_contexts(models, opencode_path, pi_path)
    changes = []
    changes.extend(sync_opencode(opencode_path, ctxs))
    changes.extend(sync_pi(pi_path, ctxs))
    if not quiet:
        if changes:
            print(f"synced {len(changes)} setting(s):")
            for line in changes:
                print("  " + line)
        else:
            print("settings already in sync")
    return ctxs


def _client_contexts(path: str, port: int, key: str) -> str:
    try:
        data, _ = _load_json(path, {})
    except Exception:
        return "ERR"
    vals = []
    for prov in (data.get("providers") or {}).values():
        if isinstance(prov, dict) and _provider_port(prov) == port:
            vals.extend(_provided_ctxs(prov, key))
    if not vals:
        return "-"
    labels = sorted({ctx_label(v) for v in vals})
    return ",".join(labels)


def cmd_list(opencode_path: str, pi_path: str) -> int:
    oc, _ = _load_json(opencode_path, {})
    pi, _ = _load_json(pi_path, {})
    rows = []
    for i, (model, label, port, _cont) in enumerate(control.MODELS, 1):
        try:
            saved = read_saved_ctx(model)
            saved_s = ctx_label(saved) if saved else "-"
        except ValueError:
            saved, saved_s = None, "BAD"
        running = _service_ctx(model)
        run_s = ctx_label(running) if running else "-"

        def get_ctx(data: dict, key: str) -> list[int]:
            vals = []
            for prov in (data.get("providers") or {}).values():
                if isinstance(prov, dict) and _provider_port(prov) == port:
                    vals.extend(_provided_ctxs(prov, key))
            return vals

        oc_vals = get_ctx(oc, "limit")
        pi_vals = get_ctx(pi, "contextWindow")
        oc_s = ",".join(sorted({ctx_label(v) for v in oc_vals})) if oc_vals else "-"
        pi_s = ",".join(sorted({ctx_label(v) for v in pi_vals})) if pi_vals else "-"
        problems = []
        if saved is None:
            problems.append("NO_CTX")
        if saved is not None and (oc_vals != [saved] * len(oc_vals) or not oc_vals):
            problems.append("OC")
        if saved is not None and (pi_vals != [saved] * len(pi_vals) or not pi_vals):
            problems.append("PI")
        if running and saved is not None and running != saved:
            problems.append("RESTART")
        status = "ok" if not problems else ",".join(problems)
        max_s = ctx_label(MAX_CTX.get(model, 1048576))
        rows.append(
            (str(i), label, model, str(port), saved_s, run_s, oc_s, pi_s, max_s, status)
        )

    headers = ("#", "LABEL", "FOLDER", "PORT", "SAVED", "RUN", "OPENCODE", "PI", "MAX", "STATUS")
    widths = [max(len(str(r[c])) for r in rows + [headers]) for c in range(len(headers))]
    print("  ".join(f"{headers[c]:<{widths[c]}}" for c in range(len(headers))))
    for r in rows:
        print("  ".join(f"{str(r[c]):<{widths[c]}}" for c in range(len(headers))))
    return 0


def cmd_get(model: str, opencode_path: str, pi_path: str) -> int:
    model = resolve_model(model)
    label, port, _cont = MODEL_INFO[model]
    saved = read_saved_ctx(model)
    running = _service_ctx(model)
    print(f"model       : {label} [{model}]")
    print(f"port        : {port}")
    print(f"saved .ctx  : {saved} ({ctx_label(saved)})" if saved else "saved .ctx  : -")
    print(f"running ctx : {running} ({ctx_label(running)})" if running else "running ctx : -")
    print(f"max ctx     : {MAX_CTX.get(model, 1048576)} ({ctx_label(MAX_CTX.get(model, 1048576))})")
    print(f"opencode    : {_client_contexts(opencode_path, port, 'limit')}")
    print(f"pi          : {_client_contexts(pi_path, port, 'contextWindow')}")
    return 0


def _model_running(model: str) -> bool:
    _label, port, _cont = MODEL_INFO[model]
    return control.health_ok(port) or bool(control.model_pid(model))


def _run_model_script(model: str, script: str) -> int:
    root = os.path.join(BASE, model)
    path = os.path.join(root, "scripts", script)
    print(f"running {model}/scripts/{script} ...")
    return subprocess.run([path], cwd=root).returncode


def cmd_set(
    model: str,
    ctx_value: str,
    restarts: bool,
    starts: bool,
    no_sync: bool,
    opencode_path: str,
    pi_path: str,
) -> int:
    model = resolve_model(model)
    ctx = validate_ctx(model, parse_ctx(ctx_value))
    path = write_saved_ctx(model, ctx)
    print(f"{model}: saved .ctx = {ctx} ({ctx_label(ctx)}) at {path}")
    if not no_sync:
        sync_all(list(MODEL_INFO), opencode_path, pi_path)
    if restarts or starts:
        running = _model_running(model)
        if restarts and running:
            rc = _run_model_script(model, "stop.sh")
            if rc != 0:
                return rc
            running = False
        if not running:
            rc = _run_model_script(model, "start.sh")
            if rc != 0:
                return rc
        else:
            print(f"{model} is already running; restart it to apply the new context")
    else:
        actual = _service_ctx(model)
        if actual is not None and actual != ctx:
            print(
                f"note: running server is at {actual} ({ctx_label(actual)}); "
                f"restart to apply {ctx} ({ctx_label(ctx)})"
            )
        elif actual is None:
            print("start/restart the model to use this context")
    return 0


def main() -> int:
    # Friendly shorthand: `op_ctx MODEL CTX` -> `set MODEL CTX`.
    commands = {"list", "ls", "sync", "get", "show", "set", "help"}
    args_in = sys.argv[1:]
    if args_in and not args_in[0].startswith("-") and args_in[0] not in commands:
        args_in = ["set", *args_in]

    ap = argparse.ArgumentParser(
        prog="op_ctx",
        description="Set per-model .ctx and sync OpenCode/Pi context windows.",
        epilog=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("--opencode", default=OPENCODE_CONFIG, help="OpenCode config JSON")
    ap.add_argument("--pi", default=PI_MODELS, help="Pi models.json")
    sub = ap.add_subparsers(dest="cmd")

    sub.add_parser("list", aliases=["ls"], help="show saved/running/client contexts")
    sub.add_parser("sync", help="create missing .ctx and fix OpenCode/Pi settings")
    p_get = sub.add_parser("get", aliases=["show"], help="show one model")
    p_get.add_argument("model")
    p_set = sub.add_parser("set", help="save .ctx and sync client settings")
    p_set.add_argument("model")
    p_set.add_argument("ctx", help="context in tokens or K/M suffix (262144, 256K, 1M)")
    p_set.add_argument("--restart", action="store_true", help="restart model after setting")
    p_set.add_argument("--start", action="store_true", help="start model after setting")
    p_set.add_argument("--no-sync", action="store_true", help="skip OpenCode/Pi sync")
    sub.add_parser("help", help="show help")

    ns = ap.parse_args(args_in)
    oc_path = os.path.abspath(os.path.expanduser(ns.opencode))
    pi_path = os.path.abspath(os.path.expanduser(ns.pi))

    try:
        if ns.cmd in ("list", "ls", None):
            return cmd_list(oc_path, pi_path)
        if ns.cmd == "sync":
            sync_all(list(MODEL_INFO), oc_path, pi_path)
            return cmd_list(oc_path, pi_path)
        if ns.cmd in ("get", "show"):
            return cmd_get(ns.model, oc_path, pi_path)
        if ns.cmd == "set":
            return cmd_set(
                ns.model, ns.ctx, ns.restart, ns.start, ns.no_sync, oc_path, pi_path
            )
        ap.print_help()
        return 0
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
