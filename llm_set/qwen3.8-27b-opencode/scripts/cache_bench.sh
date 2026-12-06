#!/usr/bin/env bash
# Verify prompt caching on the running server: one long prompt is sent twice,
# then again after an unrelated request. With the Gufo RAM cache (or llama.cpp
# --kv-unified/--cache-ram) the warm runs only evaluate new tokens.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8082}"
ALIAS="${ALIAS:-qwen3.8-27b-opencode}"

PORT="$PORT" ALIAS="$ALIAS" python3 - <<'PY'
import json, os, urllib.request
port, alias = os.environ["PORT"], os.environ["ALIAS"]
url = f"http://127.0.0.1:{port}/v1/chat/completions"

# ~6000 tokens of code-shaped text, deterministic across runs
block = "\n".join(
    f"def handler_{i}(request):\n"
    f"    payload = request.json.get('payload_{i}', {{}})\n"
    f"    return validate(payload, schema=SCHEMAS[{i}], strict=True)"
    for i in range(90))
prompt = ("Review this module for obvious bugs and list them briefly.\n\n```python\n"
          + block + "\n```\n")

def post(text, max_tokens=16):
    payload = {"model": alias, "temperature": 0, "max_tokens": max_tokens,
               "messages": [{"role": "user", "content": text}]}
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.load(r).get("timings", {})

for label, text in [("cold  ", prompt), ("warm  ", prompt),
                    ("other ", "Say the word ok."), ("warm2 ", prompt)]:
    t = post(text)
    print(f"{label} prompt_n={t.get('prompt_n'):>6}  "
          f"prompt_per_second={t.get('prompt_per_second', 0):8.1f} t/s  "
          f"decode={t.get('predicted_per_second', 0):6.2f} t/s", flush=True)
print("Expected with a working prompt cache: warm/warm2 evaluate only a few "
      "hundred tokens at most, cold evaluates the whole ~6k prefix.")
PY
