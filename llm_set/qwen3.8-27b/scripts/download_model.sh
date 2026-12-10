#!/usr/bin/env bash
# Download the Qwen3.8-27B target, image projector and DFlash2 draft into
# ./models with Gufo's model manager (resumable, parallel connections).
#
#   ./scripts/download_model.sh              # qwen27-q4 (fast default)
#   MODEL_ID=qwen27-q8 ./scripts/download_model.sh
set -euo pipefail
cd "$(dirname "$0")/.."
exec ./scripts/gufo.sh model install "${MODEL_ID:-qwen27-q4}"
