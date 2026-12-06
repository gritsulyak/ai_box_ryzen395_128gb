#!/usr/bin/env bash
# Start the selected engine in a detached process group.
# Default: Gufo/ROCm. Fallback: ENGINE=llama ./scripts/start.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
ENGINE="${ENGINE:-gufo}"
PORT="${PORT:-8083}"
case "$ENGINE" in
  gufo) RUNNER="run_gufo.sh"; LOG="gufo-server.log" ;;
  llama) RUNNER="run.sh"; LOG="llama-server.log" ;;
  *) echo "ENGINE must be gufo or llama" >&2; exit 1 ;;
esac
if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
  echo "server already running on port $PORT"
  exit 0
fi
setsid nohup "./scripts/$RUNNER" >> logs/server.out 2>&1 < /dev/null &
echo "started $ENGINE pid $! (log: logs/server.out, model log: logs/$LOG)"
for _ in $(seq 1 600); do
  if curl -sf "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "healthy on port $PORT"
    exit 0
  fi
  sleep 1
done
echo "server did not become healthy within 10 min; see logs/server.out" >&2
exit 1
