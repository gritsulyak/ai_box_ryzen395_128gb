#!/usr/bin/env bash
# Resumable parallel download: Qwen4-35B-A3B Fable-5 Coding Distill (Q4_K_M).
#
# The Fable-5 GGUFs omit the frozen Qwen4 engram/PLE table (20.5B values);
# llama.cpp needs it passed with --ple. Reuse the IQ4_NL table already
# downloaded for the base Qwen4 stack (hard-linked here), or fetch it from
# unsloth when missing.
#
#   ./scripts/download_model.sh                  # Q4_K_M, 22.0 GB (default)
#   QUANT=Q6_K ./scripts/download_model.sh       # 30.5 GB, higher quality
#   WORKERS=12 ./scripts/download_model.sh       # more connections if HF is slow
#
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc when the repo asks for it.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-Q4_K_M}"
WORKERS="${WORKERS:-12}"
REPO="${REPO:-banyohavlusu23/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF}"
ROOT="models/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF"
BASE="https://huggingface.co/$REPO/resolve/main"
FILE="Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF-$QUANT.gguf"
ENGRAM="${ENGRAM:-$ROOT/engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf}"
BASE_ENGRAM="../qwen4-35b-a3b/models/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf"
MMPROJ="$ROOT/mmproj-F16.gguf"
BASE_MMPROJ="../qwen4-35b-a3b/models/Qwen4-35B-A3B-GGUF/mmproj-F16.gguf"

case "$QUANT" in
  Q8_0|Q6_K|Q4_K_M|IQ4_XS|Q3_K_M|IQ2_XS|IQ2_XXS) ;;
  *)
    echo "QUANT=$QUANT is not a published single-file quant" >&2
    exit 2 ;;
esac

mkdir -p "$ROOT" "$(dirname "$ENGRAM")"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

echo "==> $FILE"
python3 scripts/hf_parallel.py "$BASE/$FILE" "$ROOT/$FILE" "$WORKERS" 32 \
  || { echo "DOWNLOAD FAILED: $FILE" >&2; exit 1; }

if [ ! -f "$ENGRAM" ]; then
  if [ -f "$BASE_ENGRAM" ]; then
    echo "==> engram table (hardlink from base Qwen4 stack)"
    ln "$BASE_ENGRAM" "$ENGRAM" 2>/dev/null || cp -l "$BASE_ENGRAM" "$ENGRAM" 2>/dev/null || cp "$BASE_ENGRAM" "$ENGRAM"
  else
    echo "==> engram table (IQ4_NL from unsloth/Qwen4-35B-A3B-GGUF)"
    python3 scripts/hf_parallel.py \
      "https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf_file" \
      "$ENGRAM" "$WORKERS" 32 \
      || { echo "DOWNLOAD FAILED: engram table" >&2; exit 1; }
  fi
fi

if [ ! -f "$MMPROJ" ] && [ -f "$BASE_MMPROJ" ]; then
  echo "==> vision projector (hardlink from base Qwen4 stack)"
  ln "$BASE_MMPROJ" "$MMPROJ" 2>/dev/null || cp -l "$BASE_MMPROJ" "$MMPROJ" 2>/dev/null || cp "$BASE_MMPROJ" "$MMPROJ"
fi

echo "ALL DOWNLOADS COMPLETE ($QUANT)"
