#!/usr/bin/env bash
# Smoke-test the running server: chat, reasoning split and tool calling.
set -euo pipefail
PORT="${PORT:-8089}"
MODEL="${ALIAS:-muse-glimmer-1.5-30b}"
exec python3 - "$PORT" "$MODEL" <<'PY'
import json, sys, time, urllib.request
port, model = sys.argv[1], sys.argv[2]
url = f"http://127.0.0.1:{port}/v1/chat/completions"

def post(payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=1800) as r:
        out = json.load(r)
    return out, time.time() - t

base = {"model": model, "temperature": 0, "max_tokens": 256}

print("== chat (low effort) ==")
r, dt = post({**base, "chat_template_kwargs": {"reasoning_effort": "low"},
              "messages": [{"role": "user", "content": "Reply with exactly: local inference is alive"}]})
m = r["choices"][0]["message"]
print("PLAIN:", repr((m.get("content") or "").strip())[:200])
print("reasoning split:", "yes" if m.get("reasoning_content") else "no")
tm = r.get("timings") or {}
if tm:
    print(f"prompt {tm.get('prompt_n')} tok @ {tm.get('prompt_per_second', 0):.1f} t/s | "
          f"gen {tm.get('predicted_n')} tok @ {tm.get('predicted_per_second', 0):.2f} t/s")

print("== reasoning mode (high effort) ==")
r, dt = post({**base, "max_tokens": 1024, "chat_template_kwargs": {"reasoning_effort": "high"},
              "messages": [{"role": "user", "content": "What is 17 * 23? Think it through."}]})
m = r["choices"][0]["message"]
print("ANSWER:", repr((m.get("content") or "").strip())[:160])
print("reasoning_content:", "yes" if m.get("reasoning_content") else "no",
      ("(%d chars)" % len(m.get("reasoning_content") or "")) if m.get("reasoning_content") else "")

tools = [{"type": "function", "function": {
    "name": "get_weather", "description": "Get current weather",
    "parameters": {"type": "object", "properties": {"city": {"type": "string"}},
                   "required": ["city"]}}}]
r, dt = post({**base, "chat_template_kwargs": {"reasoning_effort": "low"},
              "messages": [{"role": "user", "content": "What is the weather in Paris? Use the tool."}],
              "tools": tools})
m = r["choices"][0]["message"]
tc = m.get("tool_calls")
print("== tools ==")
print("TOOL CALLS:", json.dumps(tc)[:300] if tc else "NONE")
print("OK" if (m.get("content") or tc) else "EMPTY RESPONSE")
PY
