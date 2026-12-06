#!/usr/bin/env bash
# Resumable download: Ornith-1.5-122B Q4_K_M (~75.8 GB) + vision projector.
# Uses the HF token from the environment or ~/.bashrc (kept out of `ps` via a private wgetrc).
set -u
cd "$(dirname "$0")/.."
ROOT="models/Ornith-1.5-122B-GGUF"
BASE="https://huggingface.co/ornith-ai/Ornith-1.5-122B-GGUF/resolve/main"
mkdir -p "$ROOT"

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
WGETRC_TMP="$(mktemp)"; chmod 600 "$WGETRC_TMP"
trap 'rm -f "$WGETRC_TMP"' EXIT
if [ -n "${HF_TOKEN:-}" ]; then
  printf 'header = Authorization: Bearer %s\n' "$HF_TOKEN" > "$WGETRC_TMP"
  export WGETRC="$WGETRC_TMP"
fi

for f in Ornith-1.5-122B-Q4_K_M.gguf mmproj-Ornith-1.5-122B-BF16.gguf; do
  echo "==> $f"
  wget -c --tries=30 --timeout=60 --waitretry=10 --progress=dot:giga \
    -O "$ROOT/$f" "$BASE/$f" || { echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done
echo "ALL DOWNLOADS COMPLETE"
