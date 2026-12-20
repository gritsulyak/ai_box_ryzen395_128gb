# ai_box_ryzen395_128gb

Notes and working setups for an **AMD Ryzen AI MAX+ 395 / Radeon 8060S (gfx1151)** box with
128 GB unified memory. Two tracks:

## `llm_set/` — local LLM stacks

One folder per model, each with a README, an `opencode.jsonc` provider definition, and
start/stop/status/bench scripts:

| Folder | Model / engine | Weights |
|---|---|---|
| `qwen3.8-flash-next/` | Qwen3.8-Flash-Next UD-Q4_K_XL, Vulkan llama.cpp (port 8080) | `scripts/download_model.sh` |
| `ornith-1.5-122b/` | Ornith-1.5-122B Q4_K_M (8081) | `scripts/download_model.sh` |
| `qwen3.8-27b/` | Qwen3.8-27B UD-Q4_K_XL, Gufo/ROCm + DFlash2 (8082) | `scripts/download_model.sh` |
| `qwen4-35b-a3b/` | Qwen4-35B-A3B, Gufo/ROCm (8083) | `scripts/download_model.sh` |
| `qwen3.8-flash-next-halogen/` | Flash-Next on Gufo/Halogen (8731) | reuses Flash-Next GGUF, or `MODE=hgn` downloads its own |
| `inkling-2-mini/` | Inkling-2-Mini, Gufo/ROCm (8084) | `scripts/download_model.sh` |
| `qwen3-coder-next/` | Qwen3-Coder-Next 80B-A3B UD-Q4_K_XL, Vulkan llama.cpp (8085) | `scripts/download_model.sh` |
| `gigachat4-37b-a4b/` | GigaChat4-37B-A4B Q4_K_M + q8 KV, 256K ctx, Vulkan llama.cpp (8086) | `scripts/download_model.sh` + `scripts/get_runtime.sh` |
| `qwen4-35b-a3b-fable-5/` | Qwen4-35B-A3B Fable-5 Coding Distill Q4_K_M + MTP/ngram-mod, Vulkan llama.cpp (8087) | `scripts/download_model.sh` |
| `nemochonk-nano-95b-a7b/` | NemoChonk Nano 95B-A7B (Mistral 5 Nano Preview) UD-Q4_K_XL + MTP, Vulkan llama.cpp b13467 (8088) | `scripts/download_model.sh` |
| `muse-glimmer-1.5-30b/` | Muse Glimmer 1.5 30B (Meta) UD-Q4_K_XL + DFlash-2, 256K ctx, Vulkan llama.cpp b13548 (8089) | `scripts/download_model.sh` + `scripts/get_runtime.sh` |

* `control.py` — terminal panel to monitor, start and stop all models.
* `op_ctx.py` — set each model's `.ctx` start-up context and sync OpenCode/Pi
  model context windows (`op_ctx` wrapper in `~/bin`, also on `PATH` via `.bashrc`).
* `COMPARISON.md` — measured throughput, quant sizes, MTP notes and ports.
* `download_queue.sh` — serialized downloader for Qwen3.8-27B and Ornith-1.5-122B.

Quick start:

```bash
cd llm_set
./control.py status     # one-shot table
./control.py            # interactive panel
op_ctx list             # saved/running/OpenCode/Pi contexts
op_ctx set muse 512K    # write .ctx + fix OpenCode/Pi (restart to serve)
op_ctx set muse 1M --restart
op_ctx sync             # create missing .ctx and fix all client settings
```

Weights, runtime binaries and logs are excluded from git. Ten stacks fetch their weights
with `scripts/download_model.sh` (Qwen3.8-27B's script wraps `gufo model install`);
the halogen stack reuses the Flash-Next GGUF (or downloads its native checkpoint on
first `MODE=hgn` start), and the Fable-5 stack hard-links the base Qwen4 engram table.
Each folder's README has the exact flags.
GigaChat4's runtime is built from an open llama.cpp PR by its `scripts/get_runtime.sh`;
NemoChonk uses upstream llama.cpp b13467 and Muse Glimmer 1.5 uses upstream b13548
(see their `runtime/README.md`).

## `mcp/ddg/` — local web-search MCP for OpenCode

The built-in OpenCode `websearch` (Exa) returns HTTP 403 on this host, and local
models were passing DuckDuckGo search URLs to `fetch_content` (bot challenge).
`mcp/ddg/` vendors the fixed ddg MCP server: it adds a clear `grep_search` tool,
server instructions steering models away from built-in `websearch`, and a guard
that rejects search-engine URLs in `fetch_content`. Root `opencode.jsonc`
disables built-in `websearch` and attaches this server.

```bash
bash mcp/ddg/install.sh                                  # pinned venv
~/.local/share/ddg-mcp/venv/bin/python mcp/ddg/test_search.py
bash mcp/ddg/test_local_model.sh                         # Muse end-to-end
python3 mcp/ddg/audit_usage.py                           # tool-usage audit
```

See `mcp/ddg/README.md` for the failed-call evidence and fix details.

## `games_check/` — model capability tests

Same prompt, same machine, one model at a time. Models build a self-contained browser game;
their output, test harness results, screenshots and reports are kept for comparison.

**Play them online:** <https://gritsulyak.github.io/ai_box_ryzen395_128gb/> — the index page
(`games_check/index.html`) is deployed to GitHub Pages by `.github/workflows/pages.yml` on
every push that touches `games_check/`.

* `mario/` — Mario-style platformer
* `mines_check/` — minesweeper, with static/DOM checks and `report.md`
* `nu_pogodi/` — «Ну, погоди!» egg-catching arcade
* `monopoly/` — classic Monopoly in Russian + English, touch-friendly
* `soko/` — Sokoban with solver-verified levels
* `karoshi/` — Karoshi: puzzle platformer where the goal is to die on purpose;
  `qwen4b35a3/` is a mobile-first 2026 remake (15 levels, character
  customization, touch controls)

Small scripts, configs, game sources and test evidence are tracked; browser profiles, caches
and logs are not (see `.gitignore`).
