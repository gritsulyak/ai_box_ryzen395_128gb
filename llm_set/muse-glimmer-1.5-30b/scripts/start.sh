#!/usr/bin/env bash
# Start Muse Glimmer 1.5 30B detached and wait until /health answers.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
mkdir -p logs
PORT="${PORT:-8089}"
QUANT="${QUANT:-UD-Q4_K_XL}"
DFLASH_ON="${DFLASH_ON:-1}"

case "$QUANT" in
  UD-Q4_K_XL|UD-Q5_K_M|UD-Q5_K_XL|UD-Q6_K_XL)
    MODEL="${MODEL:-models/Muse-Glimmer-1.5-30B-GGUF/$QUANT/Muse-Glimmer-1.5-30B-$QUANT.gguf}"
    DFLASH_QUANT="${DFLASH_QUANT:-Q4_K_M}"
    DFLASH_MODEL="${DFLASH_MODEL:-models/Muse-Glimmer-1.5-30B-GGUF/dflash/dflash-Muse-Glimmer-1.5-30B-$DFLASH_QUANT.gguf}"
    MMPROJ_QUANT="${MMPROJ_QUANT:-Q4_K_M}"
    MMPROJ_PATH="${MMPROJ_PATH:-models/Muse-Glimmer-1.5-30B-GGUF/mmproj/mmproj-Muse-Glimmer-1.5-30B-$MMPROJ_QUANT.gguf}"
    ;;
  Q4_K_M|Q8_0|BF16)
    MODEL="${MODEL:-models/Muse-Glimmer-1.5-30B-GGUF/$QUANT/Muse-Glimmer-1.5-30B-$QUANT.gguf}"
    DFLASH_QUANT="${DFLASH_QUANT:-Q8_0}"
    DFLASH_MODEL="${DFLASH_MODEL:-models/Muse-Glimmer-1.5-30B-GGUF/dflash/dflash-Muse-Glimmer-1.5-30B-$DFLASH_QUANT.gguf}"
    MMPROJ_QUANT="${MMPROJ_QUANT:-Q8_0}"
    MMPROJ_PATH="${MMPROJ_PATH:-models/Muse-Glimmer-1.5-30B-GGUF/mmproj/mmproj-Muse-Glimmer-1.5-30B-$MMPROJ_QUANT.gguf}"
    ;;
  *)
    echo "QUANT=$QUANT is not supported" >&2
    exit 2 ;;
esac

# VISION=auto (default) loads mmproj when the file exists; 0/1 force it off/on.
VISION="${VISION:-auto}"
if [ "$VISION" = "auto" ]; then
  if [ -f "$MMPROJ_PATH" ]; then VISION=1; else VISION=0; fi
fi

if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi

supports_muse_glimmer() {
  local f mtmd=0 llama=0 common=0
  for f in runtime/vulkan/bin/libmtmd.so*; do
    [ -e "$f" ] || continue
    # grep -c (not -q) so it never closes the pipe early under `pipefail`.
    if strings "$f" 2>/dev/null | grep -c 'muse-glimmer-1.5' >/dev/null; then
      mtmd=1
    fi
  done
  for f in runtime/vulkan/bin/libllama.so*; do
    [ -e "$f" ] || continue
    if strings "$f" 2>/dev/null | grep -c 'muse-glimmer' >/dev/null; then
      llama=1
    fi
  done
  for f in runtime/vulkan/bin/libllama-common.so*; do
    [ -e "$f" ] || continue
    if strings "$f" 2>/dev/null | grep -c 'draft-dflash2' >/dev/null; then
      common=1
    fi
  done
  [ "$mtmd" = 1 ] && [ "$llama" = 1 ] && [ "$common" = 1 ]
}
if [ ! -x "runtime/vulkan/llama-server" ] || ! supports_muse_glimmer; then
  echo "runtime missing or lacks Glimmer 1.5 support (muse-glimmer-1.5 / DFlash-2); run ./scripts/get_runtime.sh first" >&2
  exit 1
fi

missing=0
[ -f "$MODEL" ] || missing=1
if [ "$DFLASH_ON" = "1" ] && [ ! -f "$DFLASH_MODEL" ]; then missing=1; fi
if [ "$VISION" = "1" ] && [ ! -f "$MMPROJ_PATH" ]; then missing=1; fi

if [ "$missing" = "1" ]; then
  if [ "${AUTO_DOWNLOAD:-1}" = "0" ]; then
    echo "weights missing (run scripts/download_model.sh)" >&2
    exit 1
  fi
  echo "weights missing; downloading $QUANT ..."
  QUANT="$QUANT" ./scripts/download_model.sh
  [ -f "$MODEL" ] || { echo "download did not produce $MODEL" >&2; exit 1; }
  if [ "$DFLASH_ON" = "1" ]; then
    [ -f "$DFLASH_MODEL" ] || { echo "download did not produce $DFLASH_MODEL" >&2; exit 1; }
  fi
  if [ "$VISION" = "1" ]; then
    [ -f "$MMPROJ_PATH" ] || { echo "download did not produce $MMPROJ_PATH" >&2; exit 1; }
  fi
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
