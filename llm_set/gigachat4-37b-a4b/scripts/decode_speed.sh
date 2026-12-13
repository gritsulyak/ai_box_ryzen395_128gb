#!/usr/bin/env bash
# Measure decode speed of the *running* server, and print the MTP acceptance
# the server logged for each request. No restart, no model loading.
#
# Requests use instant mode (chat_template_kwargs.reasoning=false) so the
# numbers are generation speed, not thinking length.
#
#   ./scripts/decode_speed.sh                 # three prompt classes, 250 tokens each
#   MAXTOK=400 RUNS=3 ./scripts/decode_speed.sh
#   PORT=8086 ALIAS=gigachat4 ./scripts/decode_speed.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8086}"
ALIAS="${ALIAS:-gigachat4}"
MAXTOK="${MAXTOK:-250}"
RUNS="${RUNS:-1}"
LOG="${LOG:-logs/llama-server.log}"

PORT="$PORT" ALIAS="$ALIAS" MAXTOK="$MAXTOK" RUNS="$RUNS" python3 - <<'PY'
import json, os, urllib.request
port, alias = os.environ["PORT"], os.environ["ALIAS"]
maxtok, runs = int(os.environ["MAXTOK"]), int(os.environ["RUNS"])
url = f"http://127.0.0.1:{port}/v1/chat/completions"

snippet = '''def normalize_records(records, default_region="eu"):
    """Return a list of normalised records with ids and regions filled in."""
    normalised = []
    for index, record in enumerate(records):
        item = dict(record)
        item["id"] = item.get("id") or f"rec-{index:04d}"
        item["region"] = item.get("region") or default_region
        item["tags"] = sorted(set(item.get("tags") or []))
        normalised.append(item)
    return normalised
'''
prompts = [
    ("code", "Write a Python function that merges two sorted lists into one sorted "
             "list, with a docstring and three unit tests."),
    ("prose", "Explain in detail how a modern CPU cache hierarchy works, covering L1, "
              "L2, L3, cache lines, associativity, and why locality matters."),
    ("agentic", "Here is a function:\n\n```python\n" + snippet + "\n```\n\n"
                "Output the complete function again with every occurrence of the identifier "
                "`normalised` renamed to `cleaned`. Keep everything else identical. "
                "Output only code."),
]

def post(payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=3600) as r:
        return json.load(r)

post({"model": alias, "max_tokens": 8, "temperature": 0,
      "chat_template_kwargs": {"reasoning": False},
      "messages": [{"role": "user", "content": "hi"}]})
for label, text in prompts:
    rates = []
    n = 0
    for _ in range(runs):
        t = post({"model": alias, "temperature": 0, "max_tokens": maxtok,
                  "chat_template_kwargs": {"reasoning": False},
                  "messages": [{"role": "user", "content": text}]}).get("timings", {})
        rates.append(t.get("predicted_per_second", 0.0))
        n = t.get("predicted_n")
    avg = sum(rates) / len(rates)
    print(f"{label:8s} {avg:6.2f} t/s   ({n} tok, runs: "
          + ", ".join(f"{r:.2f}" for r in rates) + ")", flush=True)
PY

if [ -f "$LOG" ]; then
  echo "--- draft acceptance (last requests, from $LOG) ---"
  grep -E 'draft acceptance|acceptance_pct=' "$LOG" | tail -n $((RUNS * 3)) || echo "none (MTP off?)"
fi
