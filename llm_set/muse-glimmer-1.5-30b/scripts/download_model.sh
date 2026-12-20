#!/usr/bin/env bash
# Resumable parallel download: Muse Glimmer 1.5 30B (Meta, Apache-2.0).
#
# 29.6B dense multimodal model (52 layers, local/global attention, native 1M
# context), plus the DFlash-2 speculative drafter and the perception encoder.
#
#   ./scripts/download_model.sh                    # UD-Q4_K_XL 15.69 GB + DFlash-2 + mmproj
#   QUANT=UD-Q5_K_M ./scripts/download_model.sh    # 19.19 GB, higher quality
#   QUANT=UD-Q5_K_XL ./scripts/download_model.sh   # 21.78 GB
#   QUANT=UD-Q6_K_XL ./scripts/download_model.sh   # 26.25 GB
#   QUANT=Q4_K_M ./scripts/download_model.sh       # ggml-org Q4_K_M 19.25 GB
#   QUANT=Q8_0 ./scripts/download_model.sh         # ggml-org Q8_0 29.61 GB
#   QUANT=BF16 ./scripts/download_model.sh         # ggml-org BF16 55.73 GB
#   SKIP_VISION=1 ./scripts/download_model.sh      # skip the 1.66 GB mmproj
#   WORKERS=12 ./scripts/download_model.sh         # more connections if HF is slow
#
# Default source is unsloth/Muse-Glimmer-1.5-30B-GGUF (dynamic UD quants).
# The official meta-models GGUF repo is region-gated; ggml-org's standard
# quants are the fallback (SRC auto-switches for non-UD quants).
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc when the repo asks for it.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-UD-Q4_K_XL}"
WORKERS="${WORKERS:-12}"
SKIP_VISION="${SKIP_VISION:-0}"
ROOT="models/Muse-Glimmer-1.5-30B-GGUF"

case "$QUANT" in
  UD-Q4_K_XL|UD-Q5_K_M|UD-Q5_K_XL|UD-Q6_K_XL)
    REPO="${REPO:-unsloth/Muse-Glimmer-1.5-30B-GGUF}"
    TARGET="Muse-Glimmer-1.5-30B-$QUANT.gguf"
    TARGET_DIR="$ROOT/$QUANT"
    DFLASH="${DFLASH:-${DFLASH_QUANT:-Q4_K_M}}"
    MMPROJ="${MMPROJ:-${MMPROJ_QUANT:-Q4_K_M}}"
    DFLASH_REPO="${DFLASH_REPO:-$REPO}"
    MMPROJ_REPO="${MMPROJ_REPO:-$REPO}"
    ;;
  Q4_K_M|Q8_0|BF16)
    REPO="${REPO:-ggml-org/Muse-Glimmer-1.5-30B-GGUF}"
    TARGET="Muse-Glimmer-1.5-30B-$QUANT.gguf"
    TARGET_DIR="$ROOT/$QUANT"
    DFLASH="${DFLASH:-${DFLASH_QUANT:-Q8_0}}"
    MMPROJ="${MMPROJ:-${MMPROJ_QUANT:-Q8_0}}"
    DFLASH_REPO="${DFLASH_REPO:-$REPO}"
    MMPROJ_REPO="${MMPROJ_REPO:-$REPO}"
    ;;
  *)
    echo "QUANT=$QUANT is not supported; pick UD-Q4_K_XL, UD-Q5_K_M, UD-Q5_K_XL, UD-Q6_K_XL, Q4_K_M, Q8_0 or BF16" >&2
    exit 2 ;;
esac

mkdir -p "$TARGET_DIR" "$ROOT/dflash" "$ROOT/mmproj"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

download() {
  local repo="$1" remote="$2" local_path="$3"
  local base="https://huggingface.co/$repo/resolve/main"
  echo "==> $repo/$remote"
  python3 scripts/hf_parallel.py "$base/$remote" "$local_path" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $remote" >&2; exit 1; }
}

download "$REPO" "$TARGET" "$TARGET_DIR/$TARGET"

DFLASH_FILE="dflash-Muse-Glimmer-1.5-30B-$DFLASH.gguf"
download "$DFLASH_REPO" "$DFLASH_FILE" "$ROOT/dflash/$DFLASH_FILE"

if [ "$SKIP_VISION" != "1" ]; then
  MMPROJ_FILE="mmproj-Muse-Glimmer-1.5-30B-$MMPROJ.gguf"
  download "$MMPROJ_REPO" "$MMPROJ_FILE" "$ROOT/mmproj/$MMPROJ_FILE"
fi

echo "ALL DOWNLOADS COMPLETE ($QUANT)"
