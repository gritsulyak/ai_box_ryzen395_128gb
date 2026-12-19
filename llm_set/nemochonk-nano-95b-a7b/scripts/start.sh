#!/usr/bin/env bash
# Start NemoChonk-Nano-95B-A7B detached and wait until /health answers.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
PORT="${PORT:-8088}"
QUANT="${QUANT:-UD-Q4_K_XL}"
MTP="${MTP:-1}"
VISION="${VISION:-0}"
MODELS="models/NemoChonk-Nano-95B-A7B-Preview-GGUF"
PREFIX="NemoChonk-Nano-95B-A7B-Preview-$QUANT"
MODEL="${MODEL:-$MODELS/$QUANT/$PREFIX-00001-of-00002.gguf}"
MODEL2="${MODEL2:-$MODELS/$QUANT/$PREFIX-00002-of-00002.gguf}"
MTP_MODEL="${MTP_MODEL:-$MODELS/mtp/mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj/mmproj-F16.gguf}"

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi

missing=0
[ -f "$MODEL" ] || missing=1
[ -f "$MODEL2" ] || missing=1
if [ "$MTP" = "1" ] && [ ! -f "$MTP_MODEL" ]; then missing=1; fi
if [ "$VISION" = "1" ] && [ ! -f "$MMPROJ" ]; then missing=1; fi

if [ "$missing" = "1" ]; then
  if [ "${AUTO_DOWNLOAD:-1}" = "0" ]; then
    echo "weights missing (run scripts/download_model.sh)" >&2
    exit 1
  fi
  echo "weights missing; downloading $QUANT ..."
  QUANT="$QUANT" ./scripts/download_model.sh
  [ -f "$MODEL" ] || { echo "download did not produce $MODEL" >&2; exit 1; }
  [ -f "$MODEL2" ] || { echo "download did not produce $MODEL2" >&2; exit 1; }
  if [ "$MTP" = "1" ]; then
    [ -f "$MTP_MODEL" ] || { echo "download did not produce $MTP_MODEL" >&2; exit 1; }
  fi
  if [ "$VISION" = "1" ]; then
    [ -f "$MMPROJ" ] || { echo "download did not produce $MMPROJ" >&2; exit 1; }
  fi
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
