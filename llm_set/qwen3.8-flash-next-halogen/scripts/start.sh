#!/usr/bin/env bash
# Start halogen-flash-server (Qwen3.8-Flash-Next on gfx1151) under podman/docker.
#
#   ./scripts/start.sh                 # default: reuse the existing UD-Q4_K_XL GGUF
#   MODE=hgn ./scripts/start.sh        # engine's own checkpoint (needs a ~118 GiB download)
#   STOP_OTHERS=1 ./scripts/start.sh   # stop the llama.cpp servers on 8080-8083 first
#
# Sizing on this 122 GB box (measured, not the upstream estimate):
#   262144 pool, 1 slot, MAX_TOK 8192 -> 97.1 GiB for halogen
#   (79.6 weights + 7.2 KV + 10.3 working), ~16 GiB left.
# MAX_TOK is the prefill arena. At 16384 this box stalls a 32k cold prefill in
# kernel compaction (219 s, 149 tok/s); at 8192 the same prompt prefills in
# 28 s (1152 tok/s). The Quickstart's 32768 is refused outright with the
# K-quant (upstream issue #80). See README "Measured on this box".
#
# Requires podman or docker and a memlock hard limit that can hold the weights:
# check `ulimit -Hl` (must say unlimited). See README.md.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
MODE="${MODE:-gguf}"
TAG="${HALOGEN_TAG:-0.21.0}"
NAME="${NAME:-qwen3.8-flash-next-halogen}"
PORT="${PORT:-8731}"
GGUF_DIR="${GGUF_DIR:-$ROOT/../qwen3.8-flash-next/models/Qwen3.8-Flash-Next-GGUF}"
GGUF_SHARD="${GGUF_SHARD:-UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf}"
IMAGE="ghcr.io/peonist-ai/halogen-flash-server:$TAG"

ENGINE="${ENGINE:-}"
if [ -z "$ENGINE" ]; then
  if command -v podman >/dev/null 2>&1; then ENGINE=podman
  elif command -v docker >/dev/null 2>&1; then ENGINE=docker
  else
    echo "podman/docker not found. Install one first, e.g.:" >&2
    echo "  sudo apt install podman passt" >&2
    exit 1
  fi
fi

mkdir -p "$ROOT/models" "$ROOT/logs"
if [ "$MODE" = "gguf" ] && [ ! -f "$GGUF_DIR/$GGUF_SHARD" ]; then
  echo "GGUF not found: $GGUF_DIR/$GGUF_SHARD (set GGUF_DIR/GGUF_SHARD or MODE=hgn)" >&2
  exit 1
fi

# Rootless podman clamps --ulimit to the user's hard limit; the engine then runs
# with the weights unpinned (much slower). Fail loudly instead of silently.
if [ "$(ulimit -Hl)" != "unlimited" ]; then
  echo "WARNING: memlock hard limit is $(ulimit -Hl), not unlimited." >&2
  echo "         Add to /etc/security/limits.d/99-halogen-memlock.conf:" >&2
  echo "           $(id -un) soft memlock unlimited" >&2
  echo "           $(id -un) hard memlock unlimited" >&2
  echo "         then log in again (see README). Continuing, but the weights will not pin." >&2
fi

# halogen holds most of the host; warn (or stop) the other stacks.
for p in 8080 8081 8082 8083; do
  if curl -sf --max-time 2 "http://127.0.0.1:$p/health" >/dev/null 2>&1; then
    echo "WARNING: a server is healthy on port $p. halogen needs ~92 GiB of the 122 GB pool."
    if [ "${STOP_OTHERS:-0}" = "1" ]; then
      for d in qwen3.8-flash-next ornith-1.5-122b qwen3.8-27b qwen4-35b-a3b; do
        if [ -x "$ROOT/../$d/scripts/stop.sh" ]; then "$ROOT/../$d/scripts/stop.sh" || true; fi
      done
      break
    else
      echo "         re-run with STOP_OTHERS=1, or stop it by hand." >&2
    fi
  fi
done

if [ "$ENGINE" = "podman" ]; then
  GROUP_ARGS=(--group-add keep-groups)
else
  GROUP_ARGS=(--group-add video --group-add render)
fi

# KV_SLOTS=1: issue #172 - overlapping requests on K-quant GGUFs can return
# empty replies. Raise to 2+ only with an IQ4_XS/hgn checkpoint.
HALOGEN_KV_POOL_POSITIONS="${HALOGEN_KV_POOL_POSITIONS:-$CTX}"
HALOGEN_CTX="${HALOGEN_CTX:-$CTX}"
ENV=(
  -e "HALOGEN_KV_POOL_POSITIONS=${HALOGEN_KV_POOL_POSITIONS}"
  -e "HALOGEN_KV_SLOTS=${HALOGEN_KV_SLOTS:-1}"
  -e "HALOGEN_MAX_TOK=${HALOGEN_MAX_TOK:-8192}"
  -e "HALOGEN_CACHE_DIR=${HALOGEN_CACHE_DIR:-/models/cache}"
)
# Optional pass-throughs (unset = vendor default).
for v in HALOGEN_CTX HALOGEN_KV8 HALOGEN_GGUF_CACHE HALOGEN_HOST_RESERVE_GIB \
         HALOGEN_REASONING_EFFORT HALOGEN_ENABLE_THINKING HALOGEN_MAX_THINKING_TOKENS \
         HALOGEN_WEIGHTS_LOCK HALOGEN_MODEL_ID HALOGEN_API_KEY HALOGEN_VISION_TOWER \
         HALOGEN_PREFILL_CHUNK HALOGEN_CACHE_DISK_GIB; do
  [ -n "${!v:-}" ] && ENV+=(-e "$v=${!v}")
done

if [ "$MODE" = "gguf" ]; then
  # Reuse the local GGUF. The engine needs its own draft head beside the
  # checkpoint plus a tokenizer; both were fetched into ./models, so /gguf can
  # stay read-only. If they are missing, fall back to HALOGEN_DOWNLOAD with the
  # GGUF volume writable (the container then writes them beside the shards).
  ENV+=(-e "HALOGEN_CHECKPOINT=/gguf/$GGUF_SHARD")
  MTP_HEAD="${MTP_HEAD:-$ROOT/models/qwen38-flash-next-mtp.hgn}"
  TOKENIZER_DIR="${TOKENIZER_DIR:-$ROOT/models/tokenizer}"
  if [ -f "$MTP_HEAD" ] && [ -f "$TOKENIZER_DIR/tokenizer.json" ]; then
    ENV+=(-e "HALOGEN_MTP_HEAD=/models/$(basename "$MTP_HEAD")")
    ENV+=(-e "HALOGEN_TOKENIZER=/models/$(basename "$TOKENIZER_DIR")")
    VOLUMES=(-v "$ROOT/models:/models" -v "$GGUF_DIR:/gguf:ro")
  else
    echo "draft head or tokenizer missing under $ROOT/models; letting the container fetch them"
    ENV+=(-e HALOGEN_DOWNLOAD=peonist-ai/halogen-qwen3.8-flash-next)
    VOLUMES=(-v "$ROOT/models:/models" -v "$GGUF_DIR:/gguf")
  fi
else
  ENV+=(-e HALOGEN_DOWNLOAD=peonist-ai/halogen-qwen3.8-flash-next)
  VOLUMES=(-v "$ROOT/models:/models")
fi

"$ENGINE" rm -f "$NAME" >/dev/null 2>&1 || true
echo "starting $NAME ($ENGINE $TAG, mode=$MODE) on 127.0.0.1:$PORT"
"$ENGINE" run -d --name "$NAME" --restart unless-stopped \
  -p "127.0.0.1:$PORT:8731" \
  --device /dev/kfd --device /dev/dri "${GROUP_ARGS[@]}" \
  --ipc=host --ulimit memlock=-1:-1 \
  "${ENV[@]}" "${VOLUMES[@]}" \
  "$IMAGE" > "$ROOT/logs/container.id"

echo "container: $(cat "$ROOT/logs/container.id")"
echo "logs: $ENGINE logs -f $NAME"
# First start reads ~68 GB off disk and repacks it; minutes, not seconds.
for _ in $(seq 1 $(( ${START_WAIT:-900} / 5 ))); do
  if curl -sf --max-time 5 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "healthy on http://127.0.0.1:$PORT"
    exit 0
  fi
  sleep 5
done
echo "not healthy after ${START_WAIT:-900}s; last log lines:" >&2
"$ENGINE" logs --tail 40 "$NAME" >&2 || true
exit 1
