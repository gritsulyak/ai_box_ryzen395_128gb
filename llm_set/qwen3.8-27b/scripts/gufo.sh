#!/usr/bin/env bash
# Run the Gufo CLI in the pinned runtime container, using ./models as the
# persistent model store. Every script goes through this so the container
# flags and GPU/NPU devices stay in one place.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
IMAGE="${IMAGE:-ghcr.io/gufo-org/toolboxes/gufo-runtime:0.41.0}"
mkdir -p "$ROOT/models"
exec podman run --rm -i --network host \
  --userns="keep-id:uid=$(id -u),gid=$(id -g)" --group-add keep-groups \
  --device /dev/kfd --device /dev/dri --device /dev/accel/accel0 \
  --ulimit memlock=-1 \
  -e GUFO_MODELS_DIR=/models \
  -v "$ROOT/models:/models" \
  -v gufo-extensions:/home/gufo/.local/share/gufo/extensions \
  "$IMAGE" gufo "$@"
