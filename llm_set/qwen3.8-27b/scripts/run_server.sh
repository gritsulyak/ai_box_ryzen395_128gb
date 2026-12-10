#!/usr/bin/env bash
# Foreground Gufo server: Qwen3.8-27B UD-Q4_K_XL + DFlash2, tuned for fast
# coding-agent turns. start.sh launches this detached.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
IMAGE="${IMAGE:-ghcr.io/gufo-org/toolboxes/gufo-runtime:0.41.0}"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-qwen27}"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8082}"
MODEL="${MODEL:-qwen27-q4}"
DRAFT="${DRAFT:-/models/qwen27-q4/Qwen3.8-27B-DFlash2-Q4_K_M.gguf}"
ALIAS="${ALIAS:-qwen3.8-27b}"
CTX="${CTX:-262144}"       # 256K per session (model native); lower with CTX= to save KV
SESSIONS="${SESSIONS:-2}"  # lets OpenCode overlap a small side request
THINK="${THINK:-off}"      # fastest: no reasoning tokens
DFLASH="${DFLASH:-1}"      # 1 = DFlash2 speculative decoding
LOG="${LOG:-$ROOT/logs/gufo-server.log}"
PIDFILE="$ROOT/logs/gufo-server.pid"

mkdir -p "$ROOT/logs" "$ROOT/models"

args=( serve --host "$HOST" --port "$PORT" llm
       --model "$MODEL" --served-model-name "$ALIAS"
       --context "$CTX" --sessions "$SESSIONS" --think "$THINK" )
if [ "$DFLASH" = "1" ]; then
  args+=( --speculative dflash2 --dflash-model "$DRAFT" )
else
  args+=( --speculative off )
fi

podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT

echo "=== Qwen3.8-27B Q4 on Gufo + DFlash2 (fast) ==="
echo "image : $IMAGE"
echo "model : $MODEL"
if [ "$DFLASH" = "1" ]; then
  echo "draft : $DRAFT (DFlash2)"
else
  echo "draft : off (plain AR)"
fi
echo "ctx   : $CTX   sessions: $SESSIONS   think: $THINK"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo

podman run --rm --name "$CONTAINER_NAME" --network host \
  --userns="keep-id:uid=$(id -u),gid=$(id -g)" --group-add keep-groups \
  --device /dev/kfd --device /dev/dri --device /dev/accel/accel0 \
  --ulimit memlock=-1 \
  -e GUFO_MODELS_DIR=/models \
  -v "$ROOT/models:/models:ro" \
  -v gufo-extensions:/home/gufo/.local/share/gufo/extensions \
  "$IMAGE" gufo "${args[@]}" 2>&1 | tee -a "$LOG"
