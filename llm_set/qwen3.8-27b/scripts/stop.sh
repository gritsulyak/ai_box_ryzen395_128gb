#!/usr/bin/env bash
# Stop the Gufo server container and its detached wrapper.
set -euo pipefail
cd "$(dirname "$0")/.."
CONTAINER_NAME="${CONTAINER_NAME:-gufo-qwen27}"
# Removing the container makes the foreground `podman run` in run_server.sh exit.
podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
PIDFILE="logs/gufo-server.pid"
if [ -f "$PIDFILE" ]; then
  pid="$(cat "$PIDFILE" 2>/dev/null || true)"
  if [ -n "${pid:-}" ] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
  fi
  rm -f "$PIDFILE"
fi
echo "stopped $CONTAINER_NAME"
