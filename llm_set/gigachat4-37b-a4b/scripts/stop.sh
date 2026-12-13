#!/usr/bin/env bash
# Stop the llama-server started from this folder.
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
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
