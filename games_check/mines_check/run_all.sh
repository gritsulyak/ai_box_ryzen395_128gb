#!/usr/bin/env bash
# Wait for every model to finish downloading, then have each model build a
# browser Minesweeper in its own folder, recording wall-clock time + artifacts.
set -u
BASE="/home/rtg/llm_set"
OUT="$HOME/mines_check"
P="$OUT/prompt.txt"
mkdir -p "$OUT"

log() { echo "[$(date -Is)] $*"; }

log "orchestrator started; waiting for all downloads"
for i in $(seq 1 1440); do
  if grep -q 'ALL DOWNLOADS COMPLETE' "$BASE/qwen3_8_flash_next/logs/download.log" 2>/dev/null \
     && grep -q 'QUEUE COMPLETE' "$BASE/logs/queue.log" 2>/dev/null; then
    break
  fi
  if [ "$i" = 1440 ]; then
    log "timeout: downloads not complete after 12h"; exit 1
  fi
  sleep 30
done
log "downloads complete; starting generation"

run_model() {
  local name="$1" dir="$2" port="$3" prov="$4" model="$5" mfile="$6" ctx="$7" minb="$8"
  local wd="$OUT/$name"
  mkdir -p "$wd"
  cp "$OUT/opencode.jsonc" "$wd/"

  if [ ! -f "$BASE/$dir/$mfile" ]; then
    log "$name: model file missing ($mfile); skipping"
    echo "missing_model" > "$wd/status.txt"
    return
  fi
  local got
  got=$(stat -c %s "$BASE/$dir/$mfile" 2>/dev/null || echo 0)
  if [ "$got" -lt "$minb" ]; then
    log "$name: model file too small ($got < $minb); skipping"
    echo "incomplete_model" > "$wd/status.txt"
    return
  fi

  log "=== $name: starting server on $port ==="
  ( cd "$BASE/$dir" && ./scripts/stop.sh >/dev/null 2>&1 || true )
  : > "$BASE/$dir/logs/llama-server.log" 2>/dev/null || true
  ( cd "$BASE/$dir" && CTX="$ctx" setsid nohup ./scripts/run.sh >> logs/server.out 2>&1 < /dev/null & )

  local ok=0
  for i in $(seq 1 3600); do
    if curl -sf "http://127.0.0.1:$port/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2
  done
  if [ "$ok" != 1 ] && [ "$ctx" -gt 131072 ]; then
    log "$name: load failed at ctx=$ctx; retrying at 131072"
    ( cd "$BASE/$dir" && ./scripts/stop.sh >/dev/null 2>&1 || true )
    ( cd "$BASE/$dir" && CTX=131072 setsid nohup ./scripts/run.sh >> logs/server.out 2>&1 < /dev/null & )
    for i in $(seq 1 3600); do
      if curl -sf "http://127.0.0.1:$port/health" >/dev/null 2>&1; then ok=1; ctx=131072; break; fi
      sleep 2
    done
  fi
  if [ "$ok" != 1 ]; then
    log "$name: server failed to become healthy"
    echo "server_failed" > "$wd/status.txt"
    ( cd "$BASE/$dir" && ./scripts/stop.sh >/dev/null 2>&1 || true )
    return
  fi

  log "$name: healthy; generating (45 min cap)"
  local t0 t1 rc
  t0=$(date +%s)
  ( cd "$wd" && timeout 2700 opencode run --auto -m "$prov/$model" "$(cat "$P")" \
      > opencode_output.txt 2>&1 )
  rc=$?
  t1=$(date +%s)
  echo $((t1 - t0)) > "$wd/time_seconds.txt"
  echo "$rc" > "$wd/exit_code.txt"
  [ "$rc" = 124 ] && log "$name: TIMEOUT after 45 min"

  cp "$BASE/$dir/logs/llama-server.log" "$wd/server.log" 2>/dev/null || true
  log "$name: done rc=$rc in $((t1 - t0))s; running checks"
  python3 "$OUT/check_game.py" "$wd" > "$wd/check.txt" 2>&1
  echo "ok" > "$wd/status.txt"

  log "=== $name: stopping server ==="
  ( cd "$BASE/$dir" && ./scripts/stop.sh >/dev/null 2>&1 || true )
  for i in $(seq 1 180); do
    curl -sf "http://127.0.0.1:$port/health" >/dev/null 2>&1 || break
    sleep 1
  done
  sync
  sleep 20
}

run_model qwen27_opencode qwen3_8_27b_opencode 8082 qwen27-local qwen3.8-27b-opencode \
  models/Qwen3.8-27B-opencode-adapted-GGUF/Qwen3.8-27B-opencode-Q8_0.gguf 262144 29047084480
run_model ornith_122b ornith15_122b 8081 ornith-local ornith-1.5-122b \
  models/Ornith-1.5-122B-GGUF/Ornith-1.5-122B-Q4_K_M.gguf 262144 75843911648
run_model flash_next qwen3_8_flash_next 8080 qwen-local qwen3.8-flash-next \
  models/Qwen3.8-Flash-Next-GGUF/UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00004-of-00004.gguf 262144 28800138432

log "ALL GENERATION COMPLETE"
