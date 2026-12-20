# Local ddg MCP search for OpenCode

Project-local, reproducible copy of the attached OpenCode `ddg` MCP server with
the local-model search failure fixed.

## Root cause

The MCP connection was healthy (`mcp connected server=ddg tools=3`) and direct
`ddg.search_text` calls worked. Tool-usage history showed the failures were in
**which tool local models called and how**:

* Built-in OpenCode `websearch` (Exa) failed with `Web search request failed
  (HTTP 403)` — 57 recorded failures on this host.
* In Muse session `ses_d6b89468affeEtgk6I2x3F34TO` (2026-12-20), the model
  called `websearch` three times, then passed `duckduckgo.com/html/?q=...` and
  `lite.duckduckgo.com/lite/?q=...` to `ddg.fetch_content`; DuckDuckGo answered
  with a bot challenge (`error-lite`) instead of results.
* Older local sessions showed the same pattern, while explicit
  `tools.ddg.search_text(...)` calls succeeded.

Re-run the audit with `python3 mcp/ddg/audit_usage.py`.

## Fix

`mcp/ddg/server.py` now:

* Exposes `grep_search` as the primary search tool, keeps `search_text` as a
  compatibility alias, and still exposes `search_news` and `fetch_content`.
* Returns MCP server instructions telling local models to use `grep_search`,
  not built-in `websearch`, and never fetch search-engine URLs.
* Rejects DuckDuckGo HTML/lite, Bing, Google, Yahoo, Brave, Startpage and Yandex
  search URLs in `fetch_content`, redirecting the model to `grep_search`.
* Honors explicit `backend`, clamps result counts, deduplicates results, and
  sends browser-like `Accept` headers when fetching pages.
* Uses the pinned environment (`mcp==1.30.0`, `ddgs==9.16.1`, `httpx==0.29.0`,
  `trafilatura==2.4.0`) in `~/.local/share/ddg-mcp/venv`.

Root/project `opencode.jsonc` disables built-in `websearch` and attaches this
server; global `~/.config/opencode/opencode.json` points to the same server and
also sets `websearch: false`.

## Install / attach

```bash
bash mcp/ddg/install.sh       # creates/reuses ~/.local/share/ddg-mcp/venv
opencode mcp list             # expect: ddg connected
```

Config (`opencode.jsonc`; adjust absolute paths if the repo/venv moves):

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

## Tests

```bash
# Direct MCP protocol test: catalog, instructions, search, fetch guard
~/.local/share/ddg-mcp/venv/bin/python mcp/ddg/test_search.py

# End-to-end local model test (Muse; skips if port 8089 is down)
bash mcp/ddg/test_local_model.sh
```

`test_local_model.sh` runs an isolated `opencode run --standalone` session and
asserts the model calls `ddg.grep_search`, avoids built-in `websearch`, never
fetches a search-engine URL, and returns a source URL.

Verified: `test_search.py` PASS (4 tools, guard redirects to `grep_search`);
Muse test PASS (called `tools.ddg.grep_search`, answered December 18, 2026 with
source URL); `opencode mcp list` shows `ddg connected`.
