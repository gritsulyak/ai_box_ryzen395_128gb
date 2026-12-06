#!/usr/bin/env bash
# Resumable download of Qwen3.8-Flash-Next UD-Q4_K_XL + MTP draft + vision projector.
# Plain HTTPS (wget -c) is used because HF's Xet path stalled on this link.
# Safe to re-run at any time: completed files are skipped, partial files resume.
set -u
cd "$(dirname "$0")/.."
ROOT="models/Qwen3.8-Flash-Next-GGUF"
BASE="https://huggingface.co/unsloth/Qwen3.8-Flash-Next-GGUF/resolve/main"
mkdir -p "$ROOT/UD-Q4_K_XL" "$ROOT/MTP"

# Authenticate with HF_TOKEN from the environment or ~/.bashrc, kept out of `ps`.
if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
WGETRC_TMP="$(mktemp)"; chmod 600 "$WGETRC_TMP"
trap 'rm -f "$WGETRC_TMP"' EXIT
if [ -n "${HF_TOKEN:-}" ]; then
  printf 'header = Authorization: Bearer %s\n' "$HF_TOKEN" > "$WGETRC_TMP"
  export WGETRC="$WGETRC_TMP"
fi

FILES=(
  "UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf"
  "UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00002-of-00004.gguf"
  "UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00003-of-00004.gguf"
  "UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00004-of-00004.gguf"
  "MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf"
  "mmproj-BF16.gguf"
)

for f in "${FILES[@]}"; do
  dir="$ROOT/$(dirname "$f")"
  name="$(basename "$f")"
  echo "==> $f"
  wget -c --tries=20 --timeout=30 --waitretry=5 --progress=dot:giga -P "$dir" "$BASE/$f" || {
    echo "DOWNLOAD FAILED: $f" >&2; exit 1; }
done
echo "ALL DOWNLOADS COMPLETE"
