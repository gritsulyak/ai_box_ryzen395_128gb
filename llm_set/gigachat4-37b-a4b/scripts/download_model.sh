#!/usr/bin/env bash
# Resumable parallel download: GigaChat4-37B-A4B (official ai-sage GGUF).
#
# 37B total / 4B active MoE, 1,048,576-token hybrid GDN + DSA/MLA model.
# License: Noncommercial License 1.0 — read LICENSE.txt in the repo first.
#
#   ./scripts/download_model.sh                  # Q4_K_M, 23.25 GB (default)
#   QUANT=Q8_0 ./scripts/download_model.sh       # 40.74 GB, best-quality rollback
#   QUANT=Q6_K ./scripts/download_model.sh       # 31.48 GB, middle ground
#   WORKERS=12 ./scripts/download_model.sh       # more connections if HF is slow
#
# All three quants are single files in a per-quant subdirectory. BF16 is two
# shards in GigaChat4-37B-A4B-bf16/ and is intentionally not handled here.
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc when the repo asks for it.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-Q4_K_M}"
WORKERS="${WORKERS:-8}"
REPO="${REPO:-ai-sage/GigaChat4-37B-A4B-GGUF}"
ROOT="models/GigaChat4-37B-A4B-GGUF"
BASE="https://huggingface.co/$REPO/resolve/main"
FILE="GigaChat4-37B-A4B-$QUANT/GigaChat4-37B-A4B-$QUANT.gguf"

case "$QUANT" in
  Q8_0|Q6_K|Q4_K_M) ;;
  *)
    echo "QUANT=$QUANT is not a single-file quant; pick Q8_0, Q6_K or Q4_K_M" >&2
    exit 2 ;;
esac

mkdir -p "$ROOT/GigaChat4-37B-A4B-$QUANT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

echo "==> $FILE"
python3 scripts/hf_parallel.py "$BASE/$FILE" "$ROOT/$FILE" "$WORKERS" 32 \
  || { echo "DOWNLOAD FAILED: $FILE" >&2; exit 1; }
echo "ALL DOWNLOADS COMPLETE ($QUANT)"
