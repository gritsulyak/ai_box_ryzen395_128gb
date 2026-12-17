#!/usr/bin/env bash
# Resumable parallel download: Inkling-2-Mini (unsloth GGUF).
#
# Two tensor layouts are kept side by side, because the engines read different ones:
#   UD-Q4_K_XL/Inkling-2-Mini-UD-Q4_K_XL.gguf           Unsloth looped layout  -> Gufo (default)
#   UD-Q4_K_XL/mainline/Inkling-2-Mini-UD-Q4_K_XL.gguf  mainline layout        -> ENGINE=llama
#   UD-Q4_K_XL/Inkling-2-Mini-DFlash2-Q4_K_M.gguf         Gufo DFlash2 drafter -> Gufo SPEC=dflash2
#   UD-Q4_K_XL/mainline/dspark-Inkling-2-Mini-Q8_0.gguf   mainline DSpark drafter -> ENGINE=llama SPEC=dspark
#
#   ./scripts/download_model.sh                  # everything, including Gufo DFlash2
#   ONLY=gufo ./scripts/download_model.sh        # Gufo target, projector and DFlash2 drafter
#   ONLY=llama ./scripts/download_model.sh       # mainline file + drafter + F16 projector (~18.9 GB)
#   ONLY=dflash2 ./scripts/download_model.sh     # only the Gufo DFlash2 drafter (~300 MB)
#   QUANT=UD-Q8_K_XL ./scripts/download_model.sh # 22.9 GB per layout, higher quality
#
# Interrupted downloads resume (chunk files under <output>.parts/).
# Uses the HF token from the environment or ~/.bashrc.
set -u
cd "$(dirname "$0")/.."
QUANT="${QUANT:-UD-Q4_K_XL}"
WORKERS="${WORKERS:-8}"
ONLY="${ONLY:-all}"          # all | gufo | llama | dflash2
REPO="${REPO:-unsloth/Inkling-2-Mini-GGUF}"
ROOT="models/Inkling-2-Mini-GGUF"
BASE="https://huggingface.co/$REPO/resolve/main"

case "$ONLY" in
  all|gufo|llama|dflash2) ;;
  *) echo "ONLY must be all, gufo, llama or dflash2" >&2; exit 2 ;;
esac

if [ -z "${HF_TOKEN:-}" ]; then
  eval "$(grep -m1 '^[[:space:]]*export HF_TOKEN=' "$HOME/.bashrc" 2>/dev/null || true)"
fi
export HF_TOKEN="${HF_TOKEN:-}"

fetch () {  # <remote path> <local path>
  fetch_url "$BASE/$1" "$2"
}

fetch_url () {  # <url> <local path>
  echo "==> $2"
  mkdir -p "$(dirname "$2")"
  python3 scripts/hf_parallel.py "$1" "$2" "$WORKERS" 32 \
    || { echo "DOWNLOAD FAILED: $1" >&2; exit 1; }
}

if [ "$ONLY" = "all" ] || [ "$ONLY" = "gufo" ]; then
  fetch "mmproj-BF16.gguf" "$ROOT/$QUANT/mmproj-BF16.gguf"
  fetch "Inkling-2-Mini-$QUANT.gguf" "$ROOT/$QUANT/Inkling-2-Mini-$QUANT.gguf"
fi

if [ "$ONLY" = "all" ] || [ "$ONLY" = "gufo" ] || [ "$ONLY" = "dflash2" ]; then
  fetch_url \
    "https://huggingface.co/gufo-org/Inkling-2-Mini-DFlash2-GGUF/resolve/main/Inkling-2-Mini-DFlash2-Q4_K_M.gguf" \
    "$ROOT/$QUANT/Inkling-2-Mini-DFlash2-Q4_K_M.gguf"
fi

if [ "$ONLY" = "all" ] || [ "$ONLY" = "llama" ]; then
  # Mainline_Support files are served as .gguf_file so repo listings do not mix
  # the two layouts; they are byte-identical tensors and only need renaming.
  fetch "Mainline_Support/Inkling-2-Mini-$QUANT.gguf_file" \
        "$ROOT/$QUANT/mainline/Inkling-2-Mini-$QUANT.gguf"
  fetch "Mainline_Support/dspark-Inkling-2-Mini-Q8_0.gguf_file" \
        "$ROOT/$QUANT/mainline/dspark-Inkling-2-Mini-Q8_0.gguf"
  fetch "mmproj-F16.gguf" "$ROOT/$QUANT/mmproj-F16.gguf"
fi

echo "ALL DOWNLOADS COMPLETE ($QUANT, ONLY=$ONLY)"
