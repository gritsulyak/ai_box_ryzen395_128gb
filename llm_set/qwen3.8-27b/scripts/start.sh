#!/usr/bin/env bash
# Start Gufo + DFlash2 detached and wait until /health answers.
#
#   ./scripts/start.sh                 # Q4 + DFlash2, 256K minimum context, one session
#   SESSIONS=2 ./scripts/start.sh      # allow overlapping requests
#   DFLASH=0 ./scripts/start.sh        # plain auto-regressive baseline
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8082}"
MODEL="${MODEL:-qwen27-q4}"
mkdir -p logs models

if curl -sf "http://127.0.0.1:$PORT/ready" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi

case "$MODEL" in
  qwen27-q4) TARGET="Qwen3.8-27B-UD-Q4_K_XL.gguf" ;;
  qwen27-q8) TARGET="Qwen3.8-27B-UD-Q8_K_XL.gguf" ;;
  *)         TARGET="" ;;
esac
if [ -n "$TARGET" ] && [ ! -f "models/$MODEL/$TARGET" ]; then
  echo "weights missing; downloading $MODEL ..."
  ./scripts/download_model.sh
fi

setsid nohup ./scripts/run_server.sh >> logs/server.out 2>&1 < /dev/null &
echo "started gufo pid $! (log: logs/server.out, model log: logs/gufo-server.log)"
for _ in $(seq 1 600); do
  if curl -sf "http://127.0.0.1:$PORT/ready" >/dev/null 2>&1; then
    echo "ready on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "server did not become ready within 10 min; see logs/server.out" >&2
exit 1
