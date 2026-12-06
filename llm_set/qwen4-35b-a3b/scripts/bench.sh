#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
MODELS="$ROOT/models/Qwen4-35B-A3B-GGUF"
MODEL="${MODEL:-$MODELS/UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf}"
DEPTHS="${DEPTHS:-0,16384}"
if curl -sf http://127.0.0.1:8083/health >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 --n-cpu-moe 0 -fa on \
  --load-mode mmap --no-host 1 --repack 0 \
  -ot per_layer_token_embd.weight=CPU \
  -p 512 -n 128 -d "$DEPTHS" -b 8192 -ub 2048 \
  -ctk q8_0 -ctv q8_0 -t 16 -r 2
