#!/usr/bin/env bash
# End-to-end local-model test: verify a local OpenCode model uses ddg grep_search.
set -euo pipefail

MODEL="${MODEL:-muse-glimmer-local/muse-glimmer-1.5-30b}"
OUT="${OUT:-/tmp/opencode/ddg-local-model-test.json}"
ERR="${OUT%.json}.err"
PORT="${PORT:-8089}"

if ! curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1; then
  echo "SKIP: local model server is not healthy on port ${PORT}" >&2
  exit 0
fi

mkdir -p "$(dirname "$OUT")"
PROMPT='Search the web for the exact public release date of Meta Muse Glimmer 1.5. Reply with one sentence and the source URL.'

if ! timeout 300 opencode run --standalone --auto -m "$MODEL" --format json "$PROMPT" >"$OUT" 2>"$ERR"; then
  echo "FAIL: opencode run exited non-zero" >&2
  cat "$ERR" >&2
  exit 1
fi

python3 - "$OUT" <<'PY'
import json, sys
from urllib.parse import urlparse
path = sys.argv[1]
tools = []
texts = []

def collect_calls(obj):
    if isinstance(obj, dict):
        if isinstance(obj.get("tool"), str) and "input" in obj and "status" in obj:
            yield (obj["tool"], obj.get("status", ""), obj.get("input", {}))
        for v in obj.values():
            yield from collect_calls(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from collect_calls(v)

for line in open(path, encoding="utf-8"):
    try:
        ev = json.loads(line)
    except json.JSONDecodeError:
        continue
    part = ev.get("part") or {}
    if part.get("type") == "tool":
        state = part.get("state") or {}
        name = part.get("tool", "")
        if name not in ("execute",):
            tools.append((name, state.get("status", ""), state.get("input", {})))
        tools.extend(collect_calls(state.get("metadata") or {}))
    elif part.get("type") == "text":
        texts.append(part.get("text", ""))

def is_search_url(url):
    host = (urlparse(str(url)).hostname or "").lower()
    return any(
        x in host
        for x in ("duckduckgo.com", "google.com", "bing.com", "search.yahoo.com",
                  "search.brave.com", "startpage.com", "yandex.com")
    )

used = [t for t in tools if "grep_search" in str(t[0])]
bad = []
for name, status, inp in tools:
    if name in ("websearch", "web_search"):
        bad.append((name, inp))
    if "fetch_content" in name and is_search_url(inp.get("url", "")):
        bad.append((name, inp))
final = " ".join(texts[-1:])
print("grep_search calls:", len(used))
print("forbidden search/fetch calls:", len(bad))
print("final:", final[:500])
if not used:
    print("FAIL: local model did not call ddg grep_search")
    raise SystemExit(1)
if bad:
    print("FAIL: local model called built-in websearch or fetched a search-engine URL")
    raise SystemExit(1)
if "http" not in final:
    print("FAIL: final answer has no source URL")
    raise SystemExit(1)
print("PASS: local model used ddg grep_search")
PY
