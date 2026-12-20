#!/usr/bin/env bash
# Measure decode speed of the *running* server and print DFlash-2 acceptance
# from the server log. No restart, no model loading.
#
#   ./scripts/decode_speed.sh                 # three prompt classes, 250 tokens each
#   MAXTOK=400 RUNS=3 ./scripts/decode_speed.sh
#   TEMP=1.0 TOPP=0.95 TOPK=64 ./scripts/decode_speed.sh  # model-card sampling
#   PORT=8089 ALIAS=muse-glimmer-1.5-30b ./scripts/decode_speed.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8089}"
ALIAS="${ALIAS:-muse-glimmer-1.5-30b}"
MAXTOK="${MAXTOK:-250}"
RUNS="${RUNS:-1}"
EFFORT="${EFFORT:-low}"
TEMP="${TEMP:-0}"
TOPP="${TOPP:-0.95}"
TOPK="${TOPK:-64}"
LOG="${LOG:-logs/llama-server.log}"
log_start=0
[ -f "$LOG" ] && log_start=$(wc -l < "$LOG")

PORT="$PORT" ALIAS="$ALIAS" MAXTOK="$MAXTOK" RUNS="$RUNS" EFFORT="$EFFORT" \
TEMP="$TEMP" TOPP="$TOPP" TOPK="$TOPK" python3 - <<'PY'
import json, os, urllib.request
port, alias = os.environ["PORT"], os.environ["ALIAS"]
maxtok, runs = int(os.environ["MAXTOK"]), int(os.environ["RUNS"])
effort = os.environ["EFFORT"]
temp, topp, topk = (float(os.environ["TEMP"]), float(os.environ["TOPP"]),
                    int(os.environ["TOPK"]))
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

post({"model": alias, "max_tokens": 8, "temperature": temp,
      "top_p": topp, "top_k": topk,
      "chat_template_kwargs": {"reasoning_effort": effort},
      "messages": [{"role": "user", "content": "hi"}]})
for label, text in prompts:
    rates = []
    n = 0
    for _ in range(runs):
        t = post({"model": alias, "temperature": temp,
                  "top_p": topp, "top_k": topk, "max_tokens": maxtok,
                  "chat_template_kwargs": {"reasoning_effort": effort},
                  "messages": [{"role": "user", "content": text}]}).get("timings", {})
        rates.append(t.get("predicted_per_second", 0.0))
        n = t.get("predicted_n")
    avg = sum(rates) / len(rates)
    print(f"{label:8s} {avg:6.2f} t/s   ({n} tok, runs: "
          + ", ".join(f"{r:.2f}" for r in rates) + ")", flush=True)
PY

if [ -f "$LOG" ]; then
  echo "--- DFlash-2 acceptance (this run, from $LOG) ---"
  tail -n +$((log_start + 1)) "$LOG" | grep -E 'draft acceptance' | tail -n $((RUNS * 3)) \
    || echo "none (DFlash-2 off?)"
fi
