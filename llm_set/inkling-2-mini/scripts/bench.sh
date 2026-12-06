#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
MODELS="$ROOT/models/Inkling-2-Mini-GGUF"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODEL="${MODEL:-$MODELS/$QUANT/mainline/Inkling-2-Mini-$QUANT.gguf}"
DEPTHS="${DEPTHS:-0,16384}"
if curl -sf http://127.0.0.1:8084/health >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 -fa on \
  --load-mode mmap --no-host 1 --repack 0 \
  -p 512 -n 128 -d "$DEPTHS" -b 4096 -ub 2048 \
  -ctk q8_0 -ctv q8_0 -t 16 -r 2
