#!/usr/bin/env bash
# Measure halogen on this box from the engine's own counters.
#
#   ./scripts/bench.sh             # ~8k-token code prompt: cold, warm, then decode
#   TARGET=32000 ./scripts/bench.sh
#
# Rate sources:
#   * decode  = Δllamacpp:tokens_predicted_total / Δ…predicted_seconds_total
#               (includes MTP draft+verify, excludes prefill)
#   * prefill = Δllamacpp:prompt_tokens_total / Δ…prompt_seconds_total
#               (cached prompts add 0 prompt tokens, so a warm run shows the hit)
#   * accept  = Δhalogen:draft_tokens_accepted_total / Δ…draft_tokens_total
# The same figures, per request, are in `podman logs` as `serve_api: mtp …`.
set -euo pipefail
PORT="${PORT:-8731}"
MODEL="${ALIAS:-halogen-qwen3.8-flash-next}"
TARGET="${TARGET:-8192}"
exec python3 - "$PORT" "$MODEL" "$TARGET" <<'PY'
import json, sys, time, urllib.request

port, model, target = sys.argv[1], sys.argv[2], int(sys.argv[3])
base = f"http://127.0.0.1:{port}"

SNIPPET = '''\
def parse_health(payload: dict) -> dict:
    """Flatten the engine health payload into a small dict.

    Keeps the fields the launcher checks and drops the rest, so a restart
    can compare (status, busy, slots, kv_pool_positions) without diffing the
    whole document. Unknown fields are ignored, not an error.
    """
    keys = ("status", "busy", "slots", "kv_pool_positions", "context")
    return {k: payload.get(k) for k in keys if k in payload}

'''

def post(path, payload, stream=False):
    req = urllib.request.Request(base + path, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(req, timeout=1800)

def count_tokens(text):
    r = post("/v1/messages/count_tokens",
             {"model": model, "messages": [{"role": "user", "content": text}]})
    return json.load(r)["input_tokens"]

def sized_prompt(want):
    """Repeat SNIPPET until the tokenizer says we are within 2% of `want`."""
    lo, hi = 1, max(2, want // 20)
    while count_tokens(SNIPPET * hi) < want:
        hi *= 2
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if count_tokens(SNIPPET * mid) <= want:
            lo = mid
        else:
            hi = mid - 1
    text = SNIPPET * lo
    return text + f"\n# prompt id {time.time_ns()}\n"

def metrics():
    out = {}
    for line in urllib.request.urlopen(base + "/metrics", timeout=60).read().decode().splitlines():
        if line and not line.startswith("#") and " " in line:
            k, v = line.rsplit(" ", 1)
            try:
                out[k] = float(v)
            except ValueError:
                pass
    return out

def ask(label, text, max_tokens):
    before = metrics()
    body = {"model": model, "temperature": 0, "max_tokens": max_tokens, "stream": True,
            "stream_options": {"include_usage": True},
            "messages": [{"role": "user", "content": text}]}
    t0 = time.time()
    ttft = None
    pieces = 0
    usage = {}
    with post("/v1/chat/completions", body) as r:
        for line in r:
            if not line.startswith(b"data: "):
                continue
            data = line[6:].strip()
            if data == b"[DONE]":
                break
            j = json.loads(data)
            if j.get("usage"):
                usage = j["usage"]
            for ch in j.get("choices", []):
                d = ch.get("delta") or {}
                piece = d.get("content") or d.get("reasoning_content") or ""
                if piece:
                    pieces += 1
                    if ttft is None:
                        ttft = time.time() - t0
    wall = time.time() - t0
    after = metrics()
    def d(key):
        return after.get(key, 0.0) - before.get(key, 0.0)
    ptok, psec = d("llamacpp:prompt_tokens_total"), d("llamacpp:prompt_seconds_total")
    dtok, dsec = d("llamacpp:tokens_predicted_total"), d("llamacpp:tokens_predicted_seconds_total")
    draft, acc = d("halogen:draft_tokens_total"), d("halogen:draft_tokens_accepted_total")
    cached = ((usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
    print(f"\n[{label}] prompt={usage.get('prompt_tokens','?')} tok"
          f" ({cached} cached), out={usage.get('completion_tokens','?')} tok"
          f"{', reasoning ' + str(usage['completion_tokens_details']['reasoning_tokens']) if (usage.get('completion_tokens_details') or {}).get('reasoning_tokens') else ''}")
    print(f"  client : ttft {ttft if ttft is None else round(ttft, 2)}s, wall {wall:.2f}s")
    if ptok:
        print(f"  prefill: {ptok:.0f} new tok in {psec:.2f}s = {ptok / psec:.0f} tok/s")
    elif cached:
        print("  prefill: 0 new tok (100% prompt-cache hit)")
    if dsec:
        print(f"  decode : {dtok:.0f} tok in {dsec:.2f}s = {dtok / dsec:.1f} tok/s")
    if draft:
        print(f"  mtp    : {acc / draft:.1%} of {draft:.0f} drafted tok accepted")
    return wall

print(f"halogen bench: model={model} target_prompt={target} tok")
print("size: ", end="", flush=True)
text = sized_prompt(target)
n = count_tokens(text)
print(f"{n} tok (tokenizer)")

ask(f"cold {n} tok", text, 512)
ask(f"warm {n} tok repeat", text, 512)
ask("decode 600", "Write a careful review of the Python style in this module. "
    f"Be concrete and quote lines. Prompt id {time.time_ns()}.\n\n" + SNIPPET * 8, 600)
PY
