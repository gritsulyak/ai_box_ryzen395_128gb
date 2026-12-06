#!/usr/bin/env bash
# Flash-Next only: the full orchestrator skipped it because the size gate
# pointed at shard 1 (10.9 MB) instead of the whole 111 GB model.
set -u
BASE="/home/rtg/llm_set/qwen3_8_flash_next"
OUT="$HOME/mines_check"
WD="$OUT/flash_next"
mkdir -p "$WD"
cp "$OUT/opencode.jsonc" "$WD/"
cd "$BASE"
./scripts/stop.sh >/dev/null 2>&1 || true
: > logs/llama-server.log 2>/dev/null || true
(setsid nohup ./scripts/run.sh >> logs/server.out 2>&1 < /dev/null &)
for _ in $(seq 1 3600); do
  curl -sf http://127.0.0.1:8080/health >/dev/null 2>&1 && break
  sleep 2
done
if ! curl -sf http://127.0.0.1:8080/health >/dev/null 2>&1; then
  echo "server_failed" > "$WD/status.txt"
  exit 1
fi
cd "$WD"
t0=$(date +%s)
timeout 2700 opencode run --auto -m qwen-local/qwen3.8-flash-next "$(cat "$OUT/prompt.txt")" \
  > opencode_output.txt 2>&1
rc=$?
t1=$(date +%s)
echo $((t1 - t0)) > time_seconds.txt
echo "$rc" > exit_code.txt
cp "$BASE/logs/llama-server.log" server.log 2>/dev/null || true
python3 "$OUT/check_game.py" "$WD" > check.txt 2>&1
echo "ok" > status.txt
cd "$BASE"
./scripts/stop.sh >/dev/null 2>&1 || true
echo "FLASH_ONLY_DONE rc=$rc time=$((t1 - t0))s"
