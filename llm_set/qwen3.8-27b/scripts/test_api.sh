#!/usr/bin/env bash
# Chat + tool-call smoke test against the running server.
set -euo pipefail
PORT="${PORT:-8082}"
BASE="http://127.0.0.1:$PORT/v1"
MODEL="${ALIAS:-qwen3.8-27b}"

echo "== chat =="
curl -sS "$BASE/chat/completions" -H 'Content-Type: application/json' -d "{
  \"model\": \"$MODEL\",
  \"messages\": [{\"role\": \"user\", \"content\": \"Write a Python one-liner that reverses a string.\"}],
  \"max_tokens\": 128,
  \"temperature\": 0
}"
echo
echo "== tool call =="
curl -sS "$BASE/chat/completions" -H 'Content-Type: application/json' -d "{
  \"model\": \"$MODEL\",
  \"messages\": [{\"role\": \"user\", \"content\": \"Create hi.txt containing hi using the write tool.\"}],
  \"tools\": [{\"type\": \"function\", \"function\": {
    \"name\": \"write\",
    \"description\": \"Write a file\",
    \"parameters\": {\"type\": \"object\", \"properties\": {\"path\": {\"type\": \"string\"}, \"content\": {\"type\": \"string\"}}, \"required\": [\"path\", \"content\"]}
  }}],
  \"tool_choice\": \"auto\",
  \"max_tokens\": 256,
  \"temperature\": 0
}"
echo
