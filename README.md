# ai_box_ryzen395_128gb

Working setups for an **AMD Ryzen AI MAX+ 395 / Radeon 8060S (gfx1151)** box
with 128 GB unified memory.

## `llm_set/` — local LLM stacks

Each model folder has a README, `opencode.jsonc`, and start/stop/status/bench
scripts. OpenCode and Pi share the same local providers; `.ctx` is the
per-model start-up context read by every launcher and synced to both clients.

| Folder | Model / engine | Weights |
|---|---|---|
| `qwen3.8-flash-next/` | Qwen3.8-Flash-Next UD-Q4_K_XL, Vulkan llama.cpp fork (8080) | `scripts/download_model.sh` |
| `ornith-1.5-122b/` | Ornith-1.5-122B UD-Q4_K_XL, Vulkan llama.cpp fork (8081) | `scripts/download_model.sh` |
| `qwen3.8-27b/` | Qwen3.8-27B UD-Q4_K_XL, Gufo/ROCm + DFlash2 (8082) | `scripts/download_model.sh` |
| `qwen4-35b-a3b/` | Qwen4-35B-A3B UD-Q4_K_XL, Gufo/ROCm; Vulkan fallback (8083) | `scripts/download_model.sh` |
| `qwen3.8-flash-next-halogen/` | Flash-Next on halogen/ROCm (8731) | reuses Flash-Next GGUF, or `MODE=hgn` |
| `inkling-2-mini/` | Inkling-2-Mini UD-Q4_K_XL, Gufo/ROCm; Vulkan fallback (8084) | `scripts/download_model.sh` |
| `qwen3-coder-next/` | Qwen3-Coder-Next 80B-A3B UD-Q4_K_XL, Vulkan llama.cpp b13004 (8085) | `scripts/download_model.sh` |
| `gigachat4-37b-a4b/` | GigaChat4-37B-A4B Q4_K_M + MTP, Vulkan llama.cpp PR #32767 (8086) | `scripts/download_model.sh` + `scripts/get_runtime.sh` |
| `qwen4-35b-a3b-fable-5/` | Qwen4-35B-A3B Fable-5 Q4_K_M + MTP/ngram-mod, Vulkan b13004 (8087) | `scripts/download_model.sh` |
| `nemochonk-nano-95b-a7b/` | NemoChonk Nano 95B-A7B UD-Q4_K_XL + MTP, Vulkan b13467 (8088) | `scripts/download_model.sh` |
| `muse-glimmer-1.5-30b/` | Muse Glimmer 1.5 30B UD-Q4_K_XL + DFlash-2, Vulkan b13548 (8089) | `scripts/download_model.sh` + `scripts/get_runtime.sh` |

* `control.py` — terminal panel to monitor, start and stop all 11 models.
* `op_ctx.py` — set per-model `.ctx` and sync OpenCode/Pi context windows
  (`op_ctx` wrapper in `~/bin`; `llm_set` is on `PATH` via `~/.bashrc`).
* `COMPARISON.md` — measured throughput, quant sizes, ports and runtime notes.
* `UNSLOTH_MIGRATION.md` — Unsloth quant status and Ornith migration.
* `download_queue.sh` — serialized downloader for Qwen3.8-27B and Ornith.

```bash
cd llm_set
./control.py status       # one-shot status table
./control.py              # interactive panel
op_ctx list               # saved/running/OpenCode/Pi contexts
op_ctx set muse 512K      # write .ctx + sync clients; restart to serve
op_ctx set muse 1M --restart
op_ctx sync               # create missing .ctx and fix client settings
```

Weights, runtime binaries and logs are excluded from git. Ten of the eleven
stacks fetch weights via `scripts/download_model.sh` (Qwen3.8-27B wraps
`gufo model install`); halogen reuses the Flash-Next GGUF, and Fable-5
hard-links the base Qwen4 engram table. GigaChat4 builds llama.cpp PR #32767
with `scripts/get_runtime.sh`; NemoChonk uses upstream b13467 and Muse
Glimmer 1.5 uses upstream b13548. Each folder README has the exact flags.

## `mcp/ddg/` — local web-search MCP for OpenCode

OpenCode's built-in `websearch` (Exa) returns HTTP 403 on this host, and local
models were passing DuckDuckGo search URLs to `fetch_content` (bot challenge).
`mcp/ddg/` contains the fixed ddg MCP server: it adds `grep_search`, server
instructions steering models away from built-in `websearch`, and a guard that
rejects search-engine URLs in `fetch_content`. Root `opencode.jsonc` disables
built-in `websearch` and attaches this server.

```bash
bash mcp/ddg/install.sh
~/.local/share/ddg-mcp/venv/bin/python mcp/ddg/test_search.py
bash mcp/ddg/test_local_model.sh        # Muse end-to-end
python3 mcp/ddg/audit_usage.py
```

See `mcp/ddg/README.md` for evidence, config and verification.

## `games_check/` — model capability tests

Same prompt, same machine, one model at a time. Play them online at
<https://gritsulyak.github.io/ai_box_ryzen395_128gb/>; `games_check/index.html`
is deployed by `.github/workflows/pages.yml`.

* `mario/` — Mario-style platformer
* `mines_check/` — minesweeper, with static/DOM checks and `report.md`
* `nu_pogodi/` — «Ну, погоди!» egg-catching arcade
* `monopoly/` — classic Monopoly in Russian + English, touch-friendly
* `soko/` — Sokoban with solver-verified levels
* `karoshi/` — Karoshi puzzle platformer; `qwen4b35a3/` is the mobile-first
  15-level remake with character customization
* `taina/` — «Осьминог-22» single-button pendulum games
* `ocean_platform/` — «Тайна океанов» NES-style ocean platformer

Small scripts, configs, game sources and test evidence are tracked; browser
profiles, caches and logs are not (see `.gitignore`).
