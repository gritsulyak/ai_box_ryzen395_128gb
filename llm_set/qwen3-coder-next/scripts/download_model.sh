#!/usr/bin/env bash
# Resumable parallel download: Qwen3-Coder-Next (unsloth GGUF).
#
# 80B total / 3B active MoE (Qwen3-Next architecture, 512 experts, 10 active),
# native 262144 context, coding-agent oriented, non-thinking only.
#
#   ./scripts/download_model.sh                  # UD-Q4_K_XL, 49.6 GB (~4.96 bpw)
#   QUANT=IQ4_XS ./scripts/download_model.sh     # 42.7 GB (closest to the ~44 GB 4-bit estimate)
#   QUANT=UD-IQ4_XS ./scripts/download_model.sh  # 38.4 GB, smaller 4-bit ladder
#   WORKERS=12 ./scripts/download_model.sh       # more connections if HF is slow
#
# The 4-bit and smaller quants are single files at the repository root.
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-UD-Q4_K_XL}"
WORKERS="${WORKERS:-8}"
REPO="${REPO:-unsloth/Qwen3-Coder-Next-GGUF}"
ROOT="models/Qwen3-Coder-Next-GGUF"
BASE="https://huggingface.co/$REPO/resolve/main"
FILE="Qwen3-Coder-Next-$QUANT.gguf"

# Quants shipped as one file at the repo root. Split quants live in subdirs and
# would need a different layout; keep the downloader to the single-file set.
case "$QUANT" in
  UD-Q2_K_XL|UD-Q3_K_S|UD-Q3_K_M|UD-Q3_K_XL|UD-Q4_K_S|UD-Q4_K_M|UD-Q4_K_XL|\
  UD-IQ1_S|UD-IQ1_M|UD-IQ2_XXS|UD-IQ2_M|UD-IQ3_XXS|UD-IQ3_S|UD-IQ4_XS|UD-IQ4_NL|\
  UD-TQ1_0|IQ4_NL|IQ4_XS|MXFP4_MOE|Q2_K|Q2_K_L|Q3_K_S|Q3_K_M|Q4_0|Q4_K_S|Q4_K_M) ;;
  *)
    echo "QUANT=$QUANT is not a single-file root quant; pick one of the list in this script" >&2
    exit 2 ;;
esac

mkdir -p "$ROOT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

echo "==> $FILE"
python3 scripts/hf_parallel.py "$BASE/$FILE" "$ROOT/$FILE" "$WORKERS" 32 \
  || { echo "DOWNLOAD FAILED: $FILE" >&2; exit 1; }
echo "ALL DOWNLOADS COMPLETE ($QUANT)"
