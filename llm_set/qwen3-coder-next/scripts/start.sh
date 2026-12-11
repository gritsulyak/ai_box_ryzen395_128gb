#!/usr/bin/env bash
# Start Qwen3-Coder-Next detached and wait until /health answers.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
PORT="${PORT:-8085}"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODEL="${MODEL:-models/Qwen3-Coder-Next-GGUF/Qwen3-Coder-Next-$QUANT.gguf}"

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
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
for _ in $(seq 1 600); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "healthy on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "server did not become healthy within 10 min; see logs/server.out" >&2
exit 1
