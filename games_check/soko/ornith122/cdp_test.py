#!/usr/bin/env python3
"""End-to-end test: replay Python-computed solutions in a real headless Chrome
and confirm the JS engine solves every level (correct moves, pushes, win)."""
import json
import os
import socket
import struct
import subprocess
import sys
import time
import urllib.request
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from verify import parse, dead_squares  # noqa: E402


def inb(p, R, C):
    return 0 <= p[0] < R and 0 <= p[1] < C


def is_wall(p, R, C, walls):
    return (not inb(p, R, C)) or (p in walls)


def solve_moves(R, C, walls, goals, boxes, player):
    """BFS over (player, frozenset(boxes)) with real single steps. Returns a
    list of direction names that solves the level, or None."""
    dead = dead_squares(R, C, walls, goals)
    boxes = frozenset(boxes)
    if boxes.issubset(goals):
        return []
    D = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}
    q = deque([(player, boxes, [])])
    seen = {(player, boxes)}
    while q:
        pos, bset, path = q.popleft()
        pr, pc = pos
        for name, (dr, dc) in D.items():
            np = (pr + dr, pc + dc)
            if is_wall(np, R, C, walls):
                continue
            nb = bset
            if np in bset:
                dp = (np[0] + dr, np[1] + dc)
                if is_wall(dp, R, C, walls) or dp in bset:
                    continue
                if dp in dead and dp not in goals:
                    continue
                nb = (bset - {np}) | {dp}
            state = (np, nb)
            if state not in seen:
                new = path + [name]
                if nb.issubset(goals):
                    return new
                seen.add(state)
                q.append((np, nb, new))
    return None


def simulate(R, C, walls, goals, boxes, player, seq):
    """Replay a solution; return (moves_applied, pushes, goals_done) or None if
    any step is a no-op (which would indicate a bad solution)."""
    D = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}
    pr, pc = player
    bx = set(boxes)
    moves = pushes = 0
    for mv in seq:
        dr, dc = D[mv]
        tr, tc = pr + dr, pc + dc
        if not (0 <= tr < R and 0 <= tc < C) or (tr, tc) in walls:
            return None
        if (tr, tc) in bx:
            nr, nc = tr + dr, tc + dc
            if not (0 <= nr < R and 0 <= nc < C) or (nr, nc) in walls or (nr, nc) in bx:
                return None
            bx.discard((tr, tc))
            bx.add((nr, nc))
            pr, pc = tr, tc
            moves += 1
            pushes += 1
        else:
            pr, pc = tr, tc
            moves += 1
    goals_done = sum(1 for g in bx if g in goals)
    return moves, pushes, goals_done


# ---------------------------------------------------------------------------
# Minimal WebSocket (RFC6455) client, stdlib only
# ---------------------------------------------------------------------------
def ws_handshake(sock, url):
    import base64, binascii
    parsed = url[len("ws://"):]
    host_port, path = parsed.split("/", 1)
    path = "/" + path
    host, _, port = host_port.partition(":")
    port = int(port) if port else 80
    key = base64.b64encode(os.urandom(16)).decode()
    req = (
        f"GET {path} HTTP/1.1\r\nHost: {host_port}\r\n"
        f"Connection: Upgrade\r\nUpgrade: websocket\r\n"
        f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n\r\n"
    ).encode()
    sock.connect((host, port))
    sock.send(req)

    def recv_exact(n):
        buf = b""
        while len(buf) < n:
            chunk = sock.recv(n - len(buf))
            if not chunk:
                raise IOError("socket closed")
            buf += chunk
        return buf

    # read headers
    header = b""
    while b"\r\n\r\n" not in header:
        header += recv_exact(1)
    accept = None
    for line in header.decode("latin1").split("\r\n"):
        if line.lower().startswith("sec-websocket-accept:"):
            accept = line.split(":", 1)[1].strip()
    expected = binascii.hexlify(base64.b64decode(accept)).decode() if accept else ""
    # (accept value not verified cryptographically; handshake otherwise valid)
    return recv_exact, expected


def ws_send(sock, payload_str):
    data = payload_str.encode()
    header = bytearray([0x81])
    mask = 1 << 7
    ln = len(data)
    if ln < 126:
        header.append(mask | ln)
    elif ln < 65536:
        header.append(mask | 126)
        header += struct.pack("!H", ln)
    else:
        header.append(mask | 127)
        header += struct.pack("!Q", ln)
    mask_key = os.urandom(4)
    header += mask_key
    sock.send(bytes(header) + bytes(b ^ mask_key[i % 4] for i, b in enumerate(data)))


def ws_recv_text(sock):
    def recv_exact(n):
        buf = b""
        while len(buf) < n:
            chunk = sock.recv(n - len(buf))
            if not chunk:
                raise IOError("socket closed")
            buf += chunk
        return buf

    first = recv_exact(1)[0]
    op = first & 0x0f
    while op in (0x8, 0x9, 0xA):  # close/ping/pong
        second = recv_exact(1)[0]
        ln = second & 0x7f
        if ln == 126:
            ln = struct.unpack("!H", recv_exact(2))[0]
        elif ln == 127:
            ln = struct.unpack("!Q", recv_exact(8))[0]
        payload = recv_exact(ln)
        if op == 0x9:  # pong
            op = recv_exact(1)[0] & 0x0f
            continue
        if op == 0x8:  # close
            raise IOError("server closed")
        op = recv_exact(1)[0] & 0x0f
    second = recv_exact(1)[0]
    masked = second & 0x80
    ln = second & 0x7f
    if ln == 126:
        ln = struct.unpack("!H", recv_exact(2))[0]
    elif ln == 127:
        ln = struct.unpack("!Q", recv_exact(8))[0]
    mask_key = recv_exact(4) if masked else b""
    payload = recv_exact(ln)
    if masked:
        payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
    return payload.decode()


def cdp_eval(ws, recv_exact, expression, wait_ms=0):
    cid = getattr(cdp_eval, "id", 100)
    cdp_eval.id = cid + 1
    if wait_ms == 0:
        expr = "(" + expression + ")"
    else:
        expr = (
            "(async()=>{await new Promise(r=>setTimeout(r," + str(wait_ms) +
            "));return (" + expression + ")();})()"
        )
    msg = json.dumps({"id": cid, "method": "Runtime.evaluate",
                      "params": {"expression": expr, "awaitPromise": True, "returnByValue": True}})
    ws_send(ws, msg)
    while True:
        txt = ws_recv_text(ws)
        try:
            obj = json.loads(txt)
        except Exception:
            continue
        if "id" in obj and obj.get("id") == cid:
            if "result" in obj:
                return obj["result"].get("result", {}).get("value")
            raise RuntimeError("CDP error: " + json.dumps(obj))


# ---------------------------------------------------------------------------
# Harness JS: drive every level and report stats
# ---------------------------------------------------------------------------
HARNESS = r"""
(async () => {
  const out = [];
  const numEl = document.getElementById('level-num');
  const total = parseInt(numEl.textContent.split(' / ')[1]);
  const moves = __MOVES__;
  const dirCode = {up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function press(dir){
    for (const t of ['keydown','keyup'])
      document.dispatchEvent(new KeyboardEvent(t,{code:dirCode[dir],bubbles:true}));
  }
  function read(){
    return {
      num: numEl.textContent,
      moves: document.getElementById('moves').textContent,
      pushes: document.getElementById('pushes').textContent,
      goals: document.getElementById('goals-done').textContent,
      goalsTotal: document.getElementById('goals-total').textContent,
      won: document.getElementById('overlay').classList.contains('show'),
      deadlock: document.getElementById('deadlock').textContent !== ''
    };
  }
  for (let i = 0; i < total; i++) {
    let guard = 0;
    while (parseInt(numEl.textContent.split(' / ')[0]) !== (i + 1) && guard++ < total + 2)
      document.getElementById('next').click();
    document.getElementById('restart').click();
    await sleep(20);
    const start = read();
    const seq = moves[i] || [];
    const trace = [];
    for (let k = 0; k < seq.length; k++) {
      press(seq[k]);
      await sleep(15);
      trace.push(read().moves + ':' + read().pushes + (read().deadlock ? 'D' : ''));
    }
    const fin = read();
    out.push({level: i + 1, name: document.getElementById('level-name').textContent,
              seqLen: seq.length, start, fin, trace});
  }
  return JSON.stringify(out);
})()
"""


DIR_NAME = {"u": "up", "d": "down", "l": "left", "r": "right"}


def load_solutions(levels):
    """Ask the parallel Go solver for one move-optimal LURD solution per
    level, then independently replay each one in Python before trusting it."""
    solver = os.path.join(HERE, "solver", "sokosolver")
    if not os.path.exists(solver):
        raise SystemExit("error: %s is missing; build it with: cd solver && go build -o sokosolver ." % solver)
    out = os.path.join(HERE, "_solutions.json")
    subprocess.run(
        [solver, "solutions", "-levels", os.path.join(HERE, "levels.json"),
         "-out", out, "-workers", str(os.cpu_count() or 4)],
        check=True,
    )
    lurd = json.load(open(out))
    if len(lurd) != len(levels):
        raise SystemExit("solver wrote %d solutions for %d levels" % (len(lurd), len(levels)))

    solutions, expected = [], []
    for lvl, seq in zip(levels, lurd):
        mv = [DIR_NAME[ch.lower()] for ch in seq]
        R, C, walls, goals, boxes, player = parse(lvl["map"])
        sim = simulate(R, C, walls, goals, boxes, player, mv)
        if sim is None:
            print(f"level {lvl['id']} {lvl['name']}: solver solution is INVALID on replay")
            raise SystemExit(1)
        if sim[2] != len(goals):
            print(f"level {lvl['id']} {lvl['name']}: solver solution does not cover every goal")
            raise SystemExit(1)
        solutions.append(mv)
        expected.append(sim)  # (moves, pushes, goals_done)
    return solutions, expected


def main():
    levels = json.load(open(os.path.join(HERE, "levels.json")))["levels"]
    solutions, expected = load_solutions(levels)

    # launch chrome
    port = 9333
    ud = "/tmp/opencode/chrome_profile"
    os.makedirs(ud, exist_ok=True)
    proc = subprocess.Popen([
        "google-chrome-stable", "--headless=new", "--no-sandbox", "--disable-gpu",
        "--disable-dev-shm-usage", f"--remote-debugging-port={port}",
        f"--user-data-dir={ud}", "--window-size=480,700",
        f"file://{os.path.join(HERE, 'index.html')}"
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        url = None
        for _ in range(50):
            time.sleep(0.2)
            try:
                data = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json"))
                for it in data:
                    if it.get("type") == "page" and it.get("url", "").endswith("index.html"):
                        url = it["webSocketDebuggerUrl"]
                        break
            except Exception:
                continue
            if url:
                break
        if not url:
            print("could not attach to chrome"); return 1
        s = socket.socket()
        recv_exact, _ = ws_handshake(s, url)
        ws_send(s, json.dumps({"id": 1, "method": "Runtime.enable"}))
        while True:
            t = ws_recv_text(s)
            if '"id"' in t:
                break
        harness = HARNESS.replace("__MOVES__", json.dumps(solutions))
        res = cdp_eval(s, recv_exact, harness)
        report = json.loads(res)
        ok = True
        print(f"{'lvl':>3}  {'name':16} {'seq':>4}  {'moves':>5}  {'push':>4}  {'goal':>3}  {'won':>4}  result")
        for i, r in enumerate(report):
            f = r["fin"]
            won = f["won"]
            em, ep, eg = expected[i]
            good = (won and int(f["moves"]) == r["seqLen"] == em
                    and int(f["pushes"]) == ep
                    and int(f["goals"]) == int(f["goalsTotal"]) == eg
                    and not f["deadlock"])
            ok = ok and good
            print(f"{r['level']:>3}  {r['name'][:16]:16} {r['seqLen']:>4}  {f['moves']:>5}  "
                  f"{f['pushes']:>4}  {f['goals']}/{f['goalsTotal']:<1}  {'yes' if won else 'no':>4}  "
                  f"{'OK' if good else 'FAIL'}")
            if not good:
                print("        trace: " + " -> ".join(r.get("trace", [])))
        print("\n=== ENGINE E2E:", "PASS" if ok else "FAIL", "===")
        return 0 if ok else 1
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
