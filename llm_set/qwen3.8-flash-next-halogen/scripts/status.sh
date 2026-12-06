#!/usr/bin/env bash
# Health, model id, prompt-cache counters and container state for halogen.
set -u
cd "$(dirname "$0")/.."
PORT="${PORT:-8731}"
NAME="${NAME:-qwen3.8-flash-next-halogen}"
ENGINE="${ENGINE:-}"
if [ -z "$ENGINE" ]; then
  if command -v podman >/dev/null 2>&1; then ENGINE=podman
  elif command -v docker >/dev/null 2>&1; then ENGINE=docker
  else ENGINE=""; fi
fi

echo "== container =="
if [ -n "$ENGINE" ]; then "$ENGINE" ps -a --filter "name=$NAME" --format '{{.Names}} {{.Status}} {{.Image}}'; else echo "podman/docker not found"; fi
echo "== health =="
curl -s "http://127.0.0.1:$PORT/health" 2>/dev/null | head -c 2000 || echo "unreachable"
echo
echo "== models (use this id in opencode.json) =="
curl -s "http://127.0.0.1:$PORT/v1/models" 2>/dev/null | head -c 800
echo
echo "== prompt cache =="
curl -s "http://127.0.0.1:$PORT/cache" 2>/dev/null | head -c 800
echo
echo "== host memory =="
free -g | head -2
