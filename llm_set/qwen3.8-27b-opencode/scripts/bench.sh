#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
MODELS="$ROOT/models/Qwen3.8-27B-opencode-adapted-GGUF"
MODEL="${MODEL:-$MODELS/Qwen3.8-27B-opencode-Q8_0.gguf}"
DEPTHS="${DEPTHS:-0,16384}"
if curl -sf http://127.0.0.1:8082/health >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 --n-cpu-moe 0 -fa on \
  --load-mode mmap --no-host --no-repack --fit off \
  -p 512 -n 128 -d "$DEPTHS" -b 2048 -ub 1024 \
  -ctk q8_0 -ctv q8_0 -t 16 -r 2
