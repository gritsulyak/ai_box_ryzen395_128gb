#!/usr/bin/env bash
# Launch llama.cpp with the Qwen3.8-Flash-Next vision projector enabled.
# Thin wrapper around run.sh: forces VISION=1 (override with VISION=0).
# Note: vision adds ~0.85 GiB and disables KV-shift reuse; see README "Tuning".
set -euo pipefail
cd "$(dirname "$0")/.."

export VISION="${VISION:-1}"
exec ./scripts/run.sh "$@"
