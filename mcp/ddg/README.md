# Local ddg MCP search for OpenCode (fixed)

Project-local, reproducible copy of the attached OpenCode `ddg` MCP server, with
the local-model search failure fixed.

## Root cause found by auditing tool usage

The MCP connection itself was healthy (`mcp connected server=ddg tools=3`), and
direct `ddg.search_text` calls worked. The failures were in **which tool local
models called and how they called it**:

- Built-in OpenCode `websearch` uses Exa and returned `Web search request failed
  (HTTP 403)` on this host. The SQLite history had 57 such failures.
- In local Muse Glimmer session `ses_d6b89468affeEtgk6I2x3F34TO` (2026-12-20),
  the model tried `websearch` three times (HTTP 403) and then called
  `ddg.fetch_content` with `https://duckduckgo.com/html/?q=...` and
  `https://lite.duckduckgo.com/lite/?q=...`; DuckDuckGo returned a bot challenge
  (`error-lite`) rather than search results.
- Older local sessions showed the same pattern, while explicit
  `tools.ddg.search_text(...)` calls in those sessions succeeded.

So the bug was **tool selection and misuse of `fetch_content` as a search
engine**, not broken search connectivity.

Re-run the audit at any time:

```bash
python3 mcp/ddg/audit_usage.py
```

## Fix

`mcp/ddg/server.py` now:

- Exposes `grep_search` as the clearly named, primary web-search tool (keeps
  `search_text` as a backwards-compatible alias; still exposes `search_news` and
  `fetch_content`).
- Returns MCP server instructions telling local models to use `grep_search`,
  never built-in `websearch`, and never fetch search-engine URLs.
- Rejects DuckDuckGo HTML/lite, Bing, Google, Yahoo, Brave, Startpage and Yandex
  search URLs in `fetch_content` with an error that redirects the model to
  `grep_search(query=...)`.
- Honors an explicit `backend` argument instead of silently ignoring it, clamps
  result counts, deduplicates results, and adds browser-like `Accept` headers
  for page fetches.
- Uses the pinned environment (`mcp==1.30.0`, `ddgs==9.16.1`,
  `httpx==0.29.0`, `trafilatura==2.4.0`) in
  `~/.local/share/ddg-mcp/venv`.

`opencode.jsonc` in this folder (also mirrored at the repository root) disables
the broken built-in `websearch` and attaches the project-local server. The
global `~/.config/opencode/opencode.json` was pointed at this same server and
had `websearch: false` added.

## Install / attach

```bash
bash mcp/ddg/install.sh       # creates/reuses ~/.local/share/ddg-mcp/venv
opencode mcp list             # expect: ddg connected
```

Config snippet (`opencode.jsonc`):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "websearch": false,
  "mcp": {
    "servers": {
      "ddg": {
        "type": "local",
        "protocol": "legacy",
        "command": [
          "/home/rtg/.local/share/ddg-mcp/venv/bin/python",
          "/home/rtg/github/ai_box_ryzen395_128gb/mcp/ddg/server.py"
        ]
      }
    }
  }
}
```

Adjust the absolute paths if the repo or venv lives elsewhere.

## Tests

```bash
# 1. Direct MCP protocol test (catalog, instructions, search, fetch guard)
~/.local/share/ddg-mcp/venv/bin/python mcp/ddg/test_search.py

# 2. End-to-end local-model test (Muse; skips if port 8089 is not running)
bash mcp/ddg/test_local_model.sh
```

`test_local_model.sh` starts an isolated `opencode run --standalone` session and
asserts that the local model calls `ddg.grep_search`, does not call built-in
`websearch` or `ddg.fetch_content`, and returns a source URL.

## Verified results

- `test_search.py`: PASS — server advertises 4 tools, instructions mention
  `grep_search`, search returns Muse Glimmer 1.5 results with URLs, and
  `fetch_content("https://html.duckduckgo.com/html/?q=...")` is redirected to
  `grep_search`.
- `test_local_model.sh` on Muse Glimmer 1.5 30B: PASS — called
  `tools.ddg.grep_search` and answered with the December 18, 2026 release date
  and source URL.
- `opencode mcp list`: `ddg` connected; root/global JSON validated.
