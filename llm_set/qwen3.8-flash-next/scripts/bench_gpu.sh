#!/usr/bin/env bash
# GPU benchmark pass: waits for the Qwen27 download to finish (serial link),
# then runs llama-bench + MTP=1/MTP=0 API timings while nothing else is active.
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
QF="$ROOT/../qwen3.8-27b-opencode/models/Qwen3.8-27B-opencode-adapted-GGUF"

echo "waiting for Qwen27 download..."
for _ in $(seq 1 720); do
  a=$(stat -c %s "$QF/Qwen3.8-27B-opencode-Q8_0.gguf" 2>/dev/null || echo 0)
  b=$(stat -c %s "$QF/mmproj-Qwen3.8-27B-opencode-F16.gguf" 2>/dev/null || echo 0)
  if [ "$a" -ge 29047084480 ] && [ "$b" -ge 927000000 ]; then break; fi
  sleep 10
done
echo "download ready; stopping any server"
./scripts/stop.sh >/dev/null 2>&1 || true

echo "=== llama-bench ==="
./scripts/bench.sh > logs/bench_gpu.txt 2>&1
tail -n 6 logs/bench_gpu.txt

for m in 1 0; do
  echo "=== API MTP=$m ==="
  MTP=$m START_WAIT=900 ./scripts/start.sh > "logs/start_mtp$m.txt" 2>&1 || {
    echo "start failed MTP=$m"; continue; }
  python3 - "$m" > "logs/api_mtp$m.txt" 2>&1 <<'PY'
import json, sys, urllib.request
mtp = sys.argv[1]
URL = "http://127.0.0.1:8080/v1/chat/completions"
def post(p):
    req = urllib.request.Request(URL, data=json.dumps(p).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.load(r)
m = "qwen3.8-flash-next"
post({"messages": [{"role": "user", "content": "hi"}], "model": m, "max_tokens": 8})
p = {"model": m, "temperature": 0, "max_tokens": 200,
     "messages": [{"role": "user", "content": "Write a Python function that merges two sorted lists into one sorted list, with a docstring and three unit tests."}]}
print(f"MTP={mtp}")
for i in range(3):
    t = post(p).get("timings", {})
    print(f"run{i+1}: prompt {t.get('prompt_n')} tok @ {t.get('prompt_per_second',0):.1f} t/s | "
          f"gen {t.get('predicted_n')} tok @ {t.get('predicted_per_second',0):.2f} t/s")
PY
  cat "logs/api_mtp$m.txt"
  ./scripts/status.sh > "logs/status_mtp$m.txt" 2>&1
  grep -E 'Vulkan0 buffer size|offloading|offloaded' logs/llama-server.log | tail -4 >> "logs/status_mtp$m.txt"
  grep -E 'VmRSS|RssFile|RssAnon|GTT' "logs/status_mtp$m.txt" || true
  ./scripts/stop.sh >/dev/null 2>&1 || true
  sleep 15
done
echo "GPU_BENCH_DONE"
