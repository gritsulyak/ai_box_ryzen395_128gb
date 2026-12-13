#!/usr/bin/env bash
# Show server health, model info and memory usage.
set -u
cd "$(dirname "$0")/.."
ROOT="$PWD"
PORT="${PORT:-8086}"

echo "== health =="
curl -s "http://127.0.0.1:$PORT/health" || echo "unreachable"
echo
echo "== model =="
curl -s "http://127.0.0.1:$PORT/v1/models" | head -c 600
echo
echo "== props =="
curl -s "http://127.0.0.1:$PORT/props" | head -c 800
echo
echo "== process =="
pid=$(pgrep -f "$ROOT/runtime/vulkan/bin/llama-server" | head -1)
if [ -n "${pid:-}" ]; then
  ps -o pid,etime,pcpu,pmem,rss,cmd -p "$pid"
  grep -E 'VmRSS|RssFile|RssAnon' "/proc/$pid/status" 2>/dev/null
else
  echo "not running"
fi
echo "== GTT =="
for f in /sys/class/drm/card*/device/mem_info_gtt_used; do
  [ -r "$f" ] && awk -v f="$f" '{printf "%s %.1f GiB\n", f, $1/1073741824}' "$f"
done
