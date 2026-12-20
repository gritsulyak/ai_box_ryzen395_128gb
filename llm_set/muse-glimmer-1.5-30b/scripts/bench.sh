#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODEL="${MODEL:-$ROOT/models/Muse-Glimmer-1.5-30B-GGUF/$QUANT/Muse-Glimmer-1.5-30B-$QUANT.gguf}"
DEPTHS="${DEPTHS:-0,32768,131072}"
BATCH="${BATCH:-8192}"
UBATCH="${UBATCH:-1024}"
KV_TYPE="${KV_TYPE:-f16}"
PORT="${PORT:-8089}"
if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 -fa on \
  --load-mode mmap --no-host 1 --repack 0 \
  -p 512 -n 128 -d "$DEPTHS" -b "$BATCH" -ub "$UBATCH" \
  -ctk "$KV_TYPE" -ctv "$KV_TYPE" -t 8 -r 2
