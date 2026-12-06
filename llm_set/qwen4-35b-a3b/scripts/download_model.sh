#!/usr/bin/env bash
# Resumable parallel download: Qwen4-35B-A3B (2 shards) + vision projector.
# Shard 1 = the 35B MoE weights, shard 2 = the engram n-gram table. Both required.
#
#   ./scripts/download_model.sh                  # UD-Q4_K_XL, 36.2 GB total
#   QUANT=UD-Q6_K_XL ./scripts/download_model.sh # 52.2 GB, Q8_0 engram table
#   WORKERS=12 ./scripts/download_model.sh       # more connections if HF is slow
#
# Interrupted downloads resume, including plain `wget -c` partial files.
# Uses the HF token from the environment or ~/.bashrc.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-UD-Q4_K_XL}"
WORKERS="${WORKERS:-8}"
ROOT="models/Qwen4-35B-A3B-GGUF"
BASE="https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main"
mkdir -p "$ROOT/$QUANT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

FILES=(
  "$QUANT/Qwen4-35B-A3B-$QUANT-00001-of-00002.gguf"
  "$QUANT/Qwen4-35B-A3B-$QUANT-00002-of-00002.gguf"
  "mmproj-F16.gguf"
)
for f in "${FILES[@]}"; do
  echo "==> $f"
  python3 scripts/hf_parallel.py "$BASE/$f" "$ROOT/$f" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done
echo "ALL DOWNLOADS COMPLETE ($QUANT)"
