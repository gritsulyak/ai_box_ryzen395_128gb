#!/usr/bin/env bash
# Show server health, model info and memory usage.
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
PORT="${PORT:-8084}"

echo "== health =="
curl -s "http://127.0.0.1:$PORT/health" || echo "unreachable"
echo
echo "== model =="
curl -s "http://127.0.0.1:$PORT/v1/models" | head -c 600
echo
echo "== process =="
CONTAINER_NAME="${CONTAINER_NAME:-gufo-inkling}"
if command -v podman >/dev/null 2>&1 && podman container exists "$CONTAINER_NAME" 2>/dev/null; then
  podman ps --filter "name=^/${CONTAINER_NAME}$" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
  podman stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' "$CONTAINER_NAME" 2>/dev/null || true
else
  pid=$(pgrep -f "$ROOT/runtime/vulkan/bin/llama-server" | head -1)
  if [ -n "${pid:-}" ]; then
    ps -o pid,etime,pcpu,pmem,rss,cmd -p "$pid"
    grep -E 'VmRSS|RssFile|RssAnon' "/proc/$pid/status" 2>/dev/null
  else
    echo "not running"
  fi
fi
echo "== GTT =="
for f in /sys/class/drm/card*/device/mem_info_gtt_used; do
  [ -r "$f" ] && awk -v f="$f" '{printf "%s %.1f GiB\n", f, $1/1073741824}' "$f"
done
