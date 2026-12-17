#!/usr/bin/env bash
# Resumable download: Ornith-1.5-122B UD-Q4_K_XL (Unsloth dynamic, 3 shards,
# ~79.7 GB total) + vision projector from unsloth/Ornith-1.5-122B-GGUF.
#
#   ./scripts/download_model.sh                  # UD-Q4_K_XL (quality default)
#   QUANT=UD-Q3_K_XL ./scripts/download_model.sh # ~59.8 GB, ≈Q4_K_M quality, ~20% faster
#
# Uses the HF token from the environment or ~/.bashrc (kept out of `ps` via a private wgetrc).
set -u
cd "$(dirname "$0")/.."
ROOT="models/Ornith-1.5-122B-GGUF"
BASE="https://huggingface.co/unsloth/Ornith-1.5-122B-GGUF/resolve/main"
QUANT="${QUANT:-UD-Q4_K_XL}"
SHARDS="${SHARDS:-3}"
mkdir -p "$ROOT/$QUANT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
WGETRC_TMP="$(mktemp)"; chmod 600 "$WGETRC_TMP"
trap 'rm -f "$WGETRC_TMP"' EXIT
if [ -n "${HF_TOKEN:-}" ]; then
  printf 'header = Authorization: Bearer %s\n' "$HF_TOKEN" > "$WGETRC_TMP"
  export WGETRC="$WGETRC_TMP"
fi

for i in $(seq 1 "$SHARDS"); do
  f="$QUANT/Ornith-1.5-122B-$QUANT-$(printf '%05d' "$i")-of-$(printf '%05d' "$SHARDS").gguf"
  echo "==> $f"
  wget -c --tries=30 --timeout=60 --waitretry=10 --progress=dot:giga \
    -O "$ROOT/$f" "$BASE/$f" || { echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done
for f in mmproj-BF16.gguf; do
  echo "==> $f"
  wget -c --tries=30 --timeout=60 --waitretry=10 --progress=dot:giga \
    -O "$ROOT/$f" "$BASE/$f" || { echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done
echo "ALL DOWNLOADS COMPLETE ($QUANT)"
