#!/usr/bin/env bash
# Raw llama-bench throughput. Requires the server to be stopped (needs all the RAM).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
QUANT="${QUANT:-Q4_K_M}"
MODEL="${MODEL:-$ROOT/models/GigaChat4-37B-A4B-GGUF/GigaChat4-37B-A4B-$QUANT/GigaChat4-37B-A4B-$QUANT.gguf}"
DEPTHS="${DEPTHS:-0,32768,262144}"
# ubatch 2048 trips the amdgpu compute-ring watchdog (vk::DeviceLostError)
# from ~64K depth on this GPU; 1024 is the largest measured-safe value.
BATCH="${BATCH:-8192}"
UBATCH="${UBATCH:-1024}"
PORT="${PORT:-8086}"
if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server is running; run scripts/stop.sh first" >&2
  exit 1
fi
exec "$ROOT/runtime/vulkan/llama-bench" \
  -m "$MODEL" -ngl 999 --n-cpu-moe 0 -fa on \
  --load-mode mmap --no-host 1 --repack 0 \
  -p 512 -n 128 -d "$DEPTHS" -b "$BATCH" -ub "$UBATCH" \
  -ctk q8_0 -ctv q8_0 -t 16 -r 2
