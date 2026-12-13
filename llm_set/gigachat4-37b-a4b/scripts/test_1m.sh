#!/usr/bin/env bash
# Real 1M-context test against the running server.
#
# Builds filler text, adjusts it against /tokenize until the prompt is ~1M
# tokens, hides a unique passphrase near the middle, and asks for it back in
# instant mode. Reports prefill t/s, TTFT, decode t/s and needle recall.
# The server is not restarted and no weights are reloaded.
#
#   ./scripts/test_1m.sh
#   PROMPT_TOKENS=900000 MAXTOK=64 ./scripts/test_1m.sh
#   PORT=8086 ALIAS=gigachat4 TIMEOUT=14400 ./scripts/test_1m.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8086}"
ALIAS="${ALIAS:-gigachat4}"
PROMPT_TOKENS="${PROMPT_TOKENS:-1000000}"
MAXTOK="${MAXTOK:-64}"
TIMEOUT="${TIMEOUT:-14400}"

exec python3 - "$PORT" "$ALIAS" "$PROMPT_TOKENS" "$MAXTOK" "$TIMEOUT" <<'PY'
import glob, json, os, sys, time, urllib.request

port, alias = sys.argv[1], sys.argv[2]
target, maxtok, timeout = int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
base = f"http://127.0.0.1:{port}"
PASS = "CORAL-OTTER-4815"

def request(path, payload=None, tmo=120):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(base + path, data=data,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=tmo) as r:
        return json.load(r)

def tokenize(text):
    return len(request("/tokenize", {"content": text, "add_special": True})["tokens"])

def make_doc(n_lines):
    half = n_lines // 2
    lines = []
    for i in range(n_lines):
        if i == half:
            lines.append(
                f"IMPORTANT: The vault passphrase is {PASS}. Keep it for the final question.")
        checksum = (i * 2654435761) % 1000003
        lines.append(
            f"Record {i:07d}: routine telemetry for station {i % 97:02d}; "
            f"status nominal; checksum {checksum:06d}; operator note archived.")
    return "\n".join(lines)

question = ("\n\nQuestion: What is the vault passphrase stated in the document above? "
            "Reply with only the passphrase.")

props = request("/props")
n_ctx = (props.get("default_generation_settings") or {}).get("n_ctx") or props.get("n_ctx")
n_ctx = int(n_ctx) if n_ctx else None
print(f"server       : {base}  alias={alias}")
print(f"model        : {props.get('model_path') or props.get('model_alias') or '?'}")
print(f"server ctx   : {n_ctx}")
print(f"target prompt: {target:,} tokens + {maxtok} generated", flush=True)
if n_ctx and target + maxtok + 512 > n_ctx:
    sys.exit(f"target {target:,} + {maxtok} does not fit server ctx {n_ctx:,}")

# Rough starting point; the loop below measures and corrects it.
n_lines = max(1, target // 25)
text = ""
for attempt in range(4):
    doc = make_doc(n_lines) + question
    ntok = tokenize(doc)
    print(f"build {attempt + 1}  : {n_lines:,} lines -> {ntok:,} prompt tokens", flush=True)
    if abs(ntok - target) <= max(2048, target // 500):
        text = doc
        break
    n_lines = max(1, int(n_lines * target / max(ntok, 1)))
if not text:
    text = make_doc(n_lines) + question
    ntok = tokenize(text)
    print(f"build final  : {n_lines:,} lines -> {ntok:,} prompt tokens", flush=True)

if n_ctx and ntok + maxtok + 256 > n_ctx:
    sys.exit(f"prompt {ntok:,} + {maxtok} exceeds server ctx {n_ctx:,}")

print(f"payload      : {len(text) / 1e6:.2f} MB, passphrase at ~50% depth", flush=True)
print("prefill      : running (this can take many minutes at 1M) ...", flush=True)

t0 = time.time()
try:
    r = request("/v1/chat/completions", {
        "model": alias,
        "temperature": 0,
        "max_tokens": maxtok,
        "chat_template_kwargs": {"reasoning": False},
        "messages": [{"role": "user", "content": text}],
    }, tmo=timeout)
except Exception as e:
    body = ""
    if hasattr(e, "read"):
        try:
            body = e.read().decode("utf-8", "replace")[:2000]
        except Exception:
            pass
    sys.exit(f"request failed after {time.time() - t0:.1f}s: {e}\n{body}")

elapsed = time.time() - t0
t = r.get("timings") or {}
answer = (r["choices"][0]["message"].get("content") or "").strip()
pp = t.get("prompt_per_second") or 0.0
gen = t.get("predicted_per_second") or 0.0
ttft = (t.get("prompt_ms") or 0.0) / 1000.0

print()
print(f"prompt tokens: {t.get('prompt_n', ntok):,}")
print(f"prefill      : {pp:,.1f} t/s   TTFT {ttft:,.1f} s")
print(f"decode       : {gen:,.2f} t/s  ({t.get('predicted_n', '?')} tokens)")
print(f"wall clock   : {elapsed:,.1f} s")
print(f"answer       : {answer[:300]!r}")
print("needle       : " + ("PASS" if PASS.lower() in answer.lower() else "FAIL"))

for p in glob.glob("/sys/class/drm/card*/device/mem_info_gtt_used"):
    try:
        with open(p) as fh:
            print(f"GTT          : {int(fh.read().strip()) / 2**30:.1f} GiB ({p})")
    except Exception:
        pass
PY
