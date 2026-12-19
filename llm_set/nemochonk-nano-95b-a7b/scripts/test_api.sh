#!/usr/bin/env bash
# Smoke-test the running server: plain chat + tool calling + reasoning split.
set -euo pipefail
PORT="${PORT:-8088}"
MODEL="${ALIAS:-nemochonk-nano-95b-a7b}"
exec python3 - "$PORT" "$MODEL" <<'PY'
import json, sys, time, urllib.request
port, model = sys.argv[1], sys.argv[2]
url = f"http://127.0.0.1:{port}/v1/chat/completions"

def post(payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=600) as r:
        out = json.load(r)
    return out, time.time() - t

base = {"model": model, "temperature": 0, "max_tokens": 2048}
r, dt = post({**base, "messages": [{"role": "user", "content": "Reply with exactly: local inference is alive"}]})
m = r["choices"][0]["message"]
print("PLAIN:", repr((m.get("content") or "").strip())[:200])
print("reasoning split:", "yes" if m.get("reasoning_content") else "no",
      f"({len(m.get('reasoning_content') or '')} chars)")
print("finish:", r["choices"][0].get("finish_reason"))
tm = r.get("timings") or {}
if tm:
    print(f"prompt {tm.get('prompt_n')} tok @ {tm.get('prompt_per_second', 0):.1f} t/s | "
          f"gen {tm.get('predicted_n')} tok @ {tm.get('predicted_per_second', 0):.2f} t/s")

tools = [{"type": "function", "function": {
    "name": "get_weather", "description": "Get current weather",
    "parameters": {"type": "object", "properties": {"city": {"type": "string"}},
                   "required": ["city"]}}}]
r, dt = post({**base, "messages": [{"role": "user", "content": "What is the weather in Paris? Use the tool."}],
              "tools": tools})
m = r["choices"][0]["message"]
tc = m.get("tool_calls")
print("TOOL CALLS:", json.dumps(tc)[:500] if tc else "NONE")
print("tool reasoning split:", "yes" if m.get("reasoning_content") else "no")
print("OK" if (m.get("content") or tc) else "EMPTY RESPONSE")
PY
