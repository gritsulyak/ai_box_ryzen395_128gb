#!/usr/bin/env bash
# Resumable download: Qwen3.8-27B + OpenCode LoRA (merged) + projector.
#
#   ./scripts/download_model.sh                 # default quant (Q6_K)
#   QUANT=Q8_0 ./scripts/download_model.sh      # the original 29.05 GB file
#   QUANT=Q5_K_M ./scripts/download_model.sh    # 19.54 GB, faster decode
#   QUANT=Q4_K_M ./scripts/download_model.sh    # 16.81 GB, fastest, most quality loss
#
# Available in the repo: IQ2_M IQ3_XXS IQ4_XS Q2_K_XL Q3_K_M Q3_K_XL Q4_K_M
# Q4_K_XL Q5_K_M Q6_K Q8_0 (there is no Q6_K_XL/Q5_K_XL for this adapter).
# Uses the HF token from the environment or ~/.bashrc.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-Q6_K}"
WORKERS="${WORKERS:-8}"
ROOT="models/Qwen3.8-27B-opencode-adapted-GGUF"
BASE="https://huggingface.co/netprojects/Qwen3.8-27B-opencode-adapted-GGUF/resolve/main"
mkdir -p "$ROOT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

for f in "Qwen3.8-27B-opencode-$QUANT.gguf" mmproj-Qwen3.8-27B-opencode-F16.gguf; do
  if [ -f "$ROOT/$f" ]; then
    echo "already present: $f"
    continue
  fi
  echo "==> $f"
  python3 scripts/hf_parallel.py "$BASE/$f" "$ROOT/$f" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done

# Gufo's DFlash2 drafter (1.14 GB, shared by every target quant).
DRAFT="Qwen3.8-27B-DFlash2-Q4_K_M.gguf"
DRAFT_URL="https://huggingface.co/z-lab/Qwen3.8-27B-DFlash2-GGUF/resolve/2d9571f8ce46e151f61c6499c99dee6079e1d610/$DRAFT"
if [ -f "$ROOT/$DRAFT" ]; then
  echo "already present: $DRAFT"
else
  echo "==> $DRAFT"
  python3 scripts/hf_parallel.py "$DRAFT_URL" "$ROOT/$DRAFT" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $DRAFT" >&2; exit 1; }
fi

echo "ALL DOWNLOADS COMPLETE ($QUANT)"
