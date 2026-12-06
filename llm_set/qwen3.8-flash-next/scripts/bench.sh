#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
MODELS="$ROOT/models/Qwen3.8-Flash-Next-GGUF"
MODEL="${MODEL:-$MODELS/UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf}"
DEPTHS="${DEPTHS:-0,16384}"
if curl -sf http://127.0.0.1:8080/health >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 -ncmoe 0 -fa on \
  --load-mode mmap --no-host 1 \
  -p 512 -n 128 -d "$DEPTHS" -b 2048 -ub 1024 \
  -ctk q8_0 -ctv q8_0 -t 16 -r 2
