#!/usr/bin/env bash
# Smoke-test halogen: plain chat, tool calling, and a client-side decode rate.
# halogen speaks OpenAI chat completions but returns `usage`, not llama.cpp
# `timings`, so the rate is computed on the client clock.
set -euo pipefail
PORT="${PORT:-8731}"
MODEL="${ALIAS:-halogen-qwen3.8-flash-next}"
exec python3 - "$PORT" "$MODEL" <<'PY'
import json, sys, time, urllib.request
port, model = sys.argv[1], sys.argv[2]
url = f"http://127.0.0.1:{port}/v1/chat/completions"

def post(payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=900) as r:
        out = json.load(r)
    return out, time.time() - t

base = {"model": model, "temperature": 0, "max_tokens": 256}
r, dt = post({**base, "messages": [{"role": "user", "content": "Reply with exactly: halogen is alive"}]})
m = r["choices"][0]["message"]
u = r.get("usage", {})
print("PLAIN:", repr((m.get("content") or "").strip())[:200])
print("reasoning split:", "yes" if m.get("reasoning_content") else "no")
print(f"wall {dt:.2f}s, usage {u}")

r, dt = post({**base, "messages": [{"role": "user", "content":
    "Write a Python function that merges two sorted lists, with a docstring and three unit tests."}]})
u = r.get("usage", {})
n = u.get("completion_tokens", 0)
print(f"decode: {n} tok in {dt:.2f}s = {n / dt:.1f} tok/s (client clock, includes prefill)")

tools = [{"type": "function", "function": {
    "name": "get_weather", "description": "Get current weather",
    "parameters": {"type": "object", "properties": {"city": {"type": "string"}},
                   "required": ["city"]}}}]
r, dt = post({**base, "messages": [{"role": "user", "content": "What is the weather in Paris? Use the tool."}],
              "tools": tools})
m = r["choices"][0]["message"]
tc = m.get("tool_calls")
print("TOOL CALLS:", json.dumps(tc)[:300] if tc else "NONE")
print("OK" if (m.get("content") or tc) else "EMPTY RESPONSE")
PY
