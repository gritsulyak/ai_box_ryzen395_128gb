#!/usr/bin/env bash
# Serialized download queue: waits for the in-flight Flash-Next download to
# finish, then fetches the two new models one at a time (single link ~10 MB/s).
set -u
BASE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MARKER="ALL DOWNLOADS COMPLETE"
FLASH_LOG="$BASE/qwen3.8-flash-next/logs/download.log"

mkdir -p "$BASE/logs"

echo "[$(date -Is)] queue started; waiting for Flash-Next download to finish"
for i in $(seq 1 2880); do   # up to 24 h
  if [ -f "$FLASH_LOG" ] && grep -q "$MARKER" "$FLASH_LOG" 2>/dev/null; then
    echo "[$(date -Is)] Flash-Next download complete; starting queue"
    break
  fi
  if [ "$i" = 2880 ]; then
    echo "[$(date -Is)] gave up waiting after 24 h" >&2
    exit 1
  fi
  sleep 30
done

run_one () {
  local name="$1" dir="$2"
  echo "[$(date -Is)] === $name: start ==="
  if ( cd "$BASE/$dir" && ./scripts/download_model.sh ); then
    echo "[$(date -Is)] === $name: OK ==="
  else
    echo "[$(date -Is)] === $name: FAILED ===" >&2
    return 1
  fi
}

run_one "Qwen3.8-27B+OpenCode-LoRA" "qwen3.8-27b-opencode" || true
run_one "Ornith-1.5-122B" "ornith-1.5-122b" || true

echo "[$(date -Is)] QUEUE COMPLETE"
