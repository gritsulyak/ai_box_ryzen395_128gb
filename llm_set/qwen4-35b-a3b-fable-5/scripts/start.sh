#!/usr/bin/env bash
# Start Qwen4-35B-A3B Fable-5 Coding Distill detached and wait until /health answers.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
PORT="${PORT:-8087}"
QUANT="${QUANT:-Q4_K_M}"
MODEL="${MODEL:-models/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF-$QUANT.gguf}"
ENGRAM="${ENGRAM:-models/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF/engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf}"

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi
if [ ! -f "$MODEL" ] || [ ! -f "$ENGRAM" ]; then
  if [ "${AUTO_DOWNLOAD:-1}" = "0" ]; then
    echo "model or engram table missing (run scripts/download_model.sh)" >&2
    exit 1
  fi
  echo "weights or engram table missing; downloading $QUANT ..."
  QUANT="$QUANT" ./scripts/download_model.sh
  [ -f "$MODEL" ] || { echo "download did not produce $MODEL" >&2; exit 1; }
  [ -f "$ENGRAM" ] || { echo "download did not produce $ENGRAM" >&2; exit 1; }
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
