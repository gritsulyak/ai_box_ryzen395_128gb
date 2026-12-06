#!/usr/bin/env bash
# Start llama-server in the background (detached process group).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
PORT="${PORT:-8080}"
if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi
setsid nohup ./scripts/run.sh >> logs/server.out 2>&1 < /dev/null &
echo "started pid $! (log: logs/server.out, model log: logs/llama-server.log)"
WAIT="${START_WAIT:-600}"
for _ in $(seq 1 "$WAIT"); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "healthy on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "server did not become healthy within ${WAIT}s; see logs/server.out" >&2
exit 1
