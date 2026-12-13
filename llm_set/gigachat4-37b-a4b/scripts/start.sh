#!/usr/bin/env bash
# Start GigaChat4-37B-A4B detached and wait until /health answers.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
mkdir -p logs
PORT="${PORT:-8086}"
QUANT="${QUANT:-Q4_K_M}"
MODEL="${MODEL:-models/GigaChat4-37B-A4B-GGUF/GigaChat4-37B-A4B-$QUANT/GigaChat4-37B-A4B-$QUANT.gguf}"

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi
supports_gigachat4() {
  local f
  for f in runtime/vulkan/bin/libllama.so* runtime/vulkan/bin/llama-server; do
    [ -e "$f" ] || continue
    # grep -c (not -q) so it never closes the pipe early under `pipefail`.
    if strings "$f" 2>/dev/null | grep -c 'gigachat4' >/dev/null; then
      return 0
    fi
  done
  return 1
}
if [ ! -x "runtime/vulkan/llama-server" ] || ! supports_gigachat4; then
  echo "runtime missing or predates GigaChat4; run ./scripts/get_runtime.sh first" >&2
  exit 1
fi
if [ ! -f "$MODEL" ]; then
  if [ "${AUTO_DOWNLOAD:-1}" = "0" ]; then
    echo "model missing: $MODEL (run scripts/download_model.sh)" >&2
    exit 1
  fi
  echo "weights missing; downloading $QUANT ..."
  QUANT="$QUANT" ./scripts/download_model.sh
  [ -f "$MODEL" ] || { echo "download did not produce $MODEL" >&2; exit 1; }
fi
setsid nohup ./scripts/run.sh >> logs/server.out 2>&1 < /dev/null &
echo "started llama.cpp pid $! (log: logs/server.out, model log: logs/llama-server.log)"
for _ in $(seq 1 900); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "healthy on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "server did not become healthy within 15 min; see logs/server.out" >&2
exit 1
