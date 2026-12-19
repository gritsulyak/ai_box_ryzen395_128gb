#!/usr/bin/env bash
# Resumable parallel download: NemoChonk-Nano-95B-A7B-Preview (Unsloth GGUF).
#
# 95.2B total / 6.7B active MoE, hybrid GDP linear-attention + DSA sparse
# attention, 1M-token context, multimodal, built-in/standalone MTP.
#
#   ./scripts/download_model.sh                  # UD-Q4_K_XL (2 shards, 53.4 GB) + MTP + mmproj
#   QUANT=UD-Q8_K_XL ./scripts/download_model.sh # 58.0 GB, higher quality
#   SKIP_VISION=1 ./scripts/download_model.sh    # skip the 3.3 GB mmproj-F16.gguf
#   WORKERS=12 ./scripts/download_model.sh       # more connections if HF is slow
#
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc when the repo asks for it.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-UD-Q4_K_XL}"
WORKERS="${WORKERS:-12}"
REPO="${REPO:-unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF}"
ROOT="models/NemoChonk-Nano-95B-A7B-Preview-GGUF"
BASE="https://huggingface.co/$REPO/resolve/main"
PREFIX="NemoChonk-Nano-95B-A7B-Preview-$QUANT"
SHARD1="$QUANT/$PREFIX-00001-of-00002.gguf"
SHARD2="$QUANT/$PREFIX-00002-of-00002.gguf"
MTP="mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf"
MMPROJ="mmproj-F16.gguf"
SKIP_VISION="${SKIP_VISION:-0}"

case "$QUANT" in
  UD-Q4_K_XL|UD-Q8_K_XL) ;;
  *)
    echo "QUANT=$QUANT is not published; pick UD-Q4_K_XL or UD-Q8_K_XL" >&2
    exit 2 ;;
esac

mkdir -p "$ROOT/$QUANT" "$ROOT/mtp" "$ROOT/mmproj"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

download() {
  local remote="$1" local_path="$2"
  echo "==> $remote"
  python3 scripts/hf_parallel.py "$BASE/$remote" "$local_path" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $remote" >&2; exit 1; }
}

download "$SHARD1" "$ROOT/$SHARD1"
download "$SHARD2" "$ROOT/$SHARD2"
download "$MTP" "$ROOT/mtp/$MTP"
if [ "$SKIP_VISION" != "1" ]; then
  download "$MMPROJ" "$ROOT/mmproj/$MMPROJ"
fi

echo "ALL DOWNLOADS COMPLETE ($QUANT)"
