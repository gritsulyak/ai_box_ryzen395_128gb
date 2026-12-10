#!/usr/bin/env bash
# Health, served model, container stats and runtime props for this stack.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8082}"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-qwen27}"
echo "health: $(curl -sf "http://127.0.0.1:$PORT/health" || echo down)"
echo "ready : $(curl -sf "http://127.0.0.1:$PORT/ready" || echo down)"
curl -sf "http://127.0.0.1:$PORT/v1/models" || true
echo
if podman ps --format '{{.Names}}' 2>/dev/null | grep -qx "$CONTAINER_NAME"; then
  podman stats --no-stream --format 'container {{.Name}}: cpu {{.CPUPerc}}, mem {{.MemUsage}}' "$CONTAINER_NAME"
fi
curl -s "http://127.0.0.1:$PORT/props" 2>/dev/null | head -c 400 || true
echo
