#!/usr/bin/env bash
# Stop Gufo and/or the fallback llama-server.
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-inkling}"
if [ -f logs/gufo-server.pid ]; then
  pid=$(cat logs/gufo-server.pid)
  kill "$pid" 2>/dev/null || true
fi
if command -v podman >/dev/null 2>&1 && podman container exists "$CONTAINER_NAME" 2>/dev/null; then
  podman stop -t 10 "$CONTAINER_NAME" >/dev/null 2>&1 || true
fi
rm -f logs/gufo-server.pid
if [ -f logs/llama-server.pid ]; then
  pid=$(cat logs/llama-server.pid)
  kill "$pid" 2>/dev/null || true
fi
pkill -TERM -f "$ROOT/runtime/vulkan/bin/llama-server" 2>/dev/null || true
for _ in 1 2 3 4 5; do
  pgrep -f "$ROOT/runtime/vulkan/bin/llama-server" >/dev/null || break
  sleep 1
done
pkill -KILL -f "$ROOT/runtime/vulkan/bin/llama-server" 2>/dev/null || true
rm -f logs/llama-server.pid
echo "stopped"
