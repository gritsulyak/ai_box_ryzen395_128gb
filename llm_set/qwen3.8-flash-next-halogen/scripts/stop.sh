#!/usr/bin/env bash
# Stop the halogen container.
set -u
cd "$(dirname "$0")/.."
NAME="${NAME:-qwen3.8-flash-next-halogen}"
ENGINE="${ENGINE:-}"
if [ -z "$ENGINE" ]; then
  if command -v podman >/dev/null 2>&1; then ENGINE=podman
  elif command -v docker >/dev/null 2>&1; then ENGINE=docker
  else echo "podman/docker not found" >&2; exit 1; fi
fi
"$ENGINE" stop "$NAME" 2>/dev/null || true
"$ENGINE" rm -f "$NAME" 2>/dev/null || true
rm -f logs/container.id
echo "stopped"
