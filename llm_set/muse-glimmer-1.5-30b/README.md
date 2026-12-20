# Muse Glimmer 1.5 30B — local llama.cpp/Vulkan, 1M capable

Meta's **Muse Glimmer 1.5 30B** on AMD Strix Halo / Ryzen AI MAX+ 395
(gfx1151, 128 GB unified memory): a **~29.6B dense multimodal model**
(text/image/video in, text out), 52-layer causal transformer with
`[Local, Local, Local, Global]` attention, native **1M+** context and
controllable reasoning effort. **Apache 2.0**.

**Default profile:** UD-Q4_K_XL + f16 KV + DFlash-2 + `reasoning_effort=xhigh`;
vision auto-loads `mmproj` when present (`VISION=auto`, override with `0`/`1`).
The served window comes from `.ctx` (launcher fallback
262144; `op_ctx set muse 1M`). The SWA-aware KV cache is small (39 local layers
cache only 2048 tokens), so f16 KV is ~3.3 GiB at 256K and ~13 GiB at 1M;
`KV_TYPE=q8_0` halves that.

> **Runtime caveat.** b13004/b13467 already have the Glimmer 1.0
> `muse-glimmer` graph, DFlash-2 (`draft-dflash2`) and `--reasoning-effort`,
> but lack the Glimmer 1.5 projector type `muse-glimmer-1.5` (PR #35153).
> This folder ships upstream **b13548** Vulkan in `runtime/vulkan/`;
> `scripts/get_runtime.sh` re-downloads it and reuses the sibling RADV driver.

## The model

* Repo: `unsloth/Muse-Glimmer-1.5-30B-GGUF` (official
  `meta-models/Muse-Glimmer-1.5-30B-GGUF` is region-gated; `ggml-org/...` is
  the non-UD fallback)
* Base: `meta-models/Muse-Glimmer-1.5-30B` (Meta Superintelligence Labs,
  December 2026, knowledge cutoff 2026-02-28)
* Architecture: hidden 6656, FFN 19,968 (SwiGLU), 52 layers; ~29.6B params
  including ~1.8B perception encoder
* Attention: gated GQA, 32 query / 2 KV heads, head dim 128; 39 SWA-2048 +
  13 full-attention layers; RoPE θ 500,000 on local layers only
* Vision: ViT-G/14, 50 layers, width 1536, patch 14, up to 4,096 visual tokens
* Tokenizer: 202,048 tokens; sampling per card: temp 1.0, top-p 0.95, top-k 64
* Reasoning: `low` / `medium` / `high` / `xhigh` (default **xhigh**)
* Vendor claims (unquantized): DeepSWE v1.1 74.1 at xhigh, Terminal-Bench 4.1
  34.9.

## Weights on disk

| File | Bytes | Notes |
|---|---:|---|
| `UD-Q4_K_XL/...-UD-Q4_K_XL.gguf` | 15,686,273,120 | default trunk (~14.61 GiB) |
| `dflash/dflash-...-Q4_K_M.gguf` | 1,883,987,232 | DFlash-2 drafter (~2.8B, 5 layers) |
| `mmproj/mmproj-...-Q4_K_M.gguf` | 1,664,293,824 | vision projector (optional) |
| **Total** | **19,234,554,176** | 19.23 GB (~17.91 GiB) |

Other wired quants: `UD-Q5_K_M` 19.19 GB, `UD-Q5_K_XL` 21.78 GB,
`UD-Q6_K_XL` 26.25 GB (Unsloth), `Q4_K_M` 19.25 GB / `Q8_0` 29.61 GB / `BF16`
55.73 GB (ggml-org). DFlash/mmproj default to Q4_K_M for Unsloth, Q8_0 for
ggml-org.

## Memory budget (f16 KV, 1 KiB/token/layer)

| Component | 262,144 | 1,048,576 |
|---|---:|---:|
| UD-Q4_K_XL weights | ~14.6 GiB | ~14.6 GiB |
| 13 global layers KV | ~3.25 GiB | ~13.0 GiB |
| 39 local SWA-2048 layers KV | ~0.08 GiB | ~0.08 GiB |
| DFlash-2 drafter | ~1.75 GiB | ~1.75 GiB |
| mmproj (`VISION=1`) | ~1.55 GiB | ~1.55 GiB |
| **Weights + KV + drafter** | **~19.7 GiB** (+vision) | **~29.4 GiB** (+vision) |

Measured GTT: **21.5 GiB** text-only at 256K, **23.3 GiB with `VISION=1`**.
Compute buffers are additional. q8_0 KV cuts KV to ~1.8 GiB at 256K / ~7.0 GiB
at 1M; f16 stays default for prefill speed.

## Layout

```
muse-glimmer-1.5-30b/
├── runtime/vulkan/              upstream llama.cpp b13548 + Mesa RADV
├── models/Muse-Glimmer-1.5-30B-GGUF/{UD-Q4_K_XL,dflash,mmproj}/
├── scripts/
│   ├── get_runtime.sh           fetch/verify b13548 Vulkan payload
│   ├── download_model.sh        resumable parallel chunk downloader
│   ├── hf_parallel.py           chunk helper
│   ├── run.sh                   foreground server (8089)
│   ├── start.sh / stop.sh       daemon + health wait
│   ├── status.sh                health, model, /props, process, GTT
│   ├── test_api.sh              chat + reasoning split + tool call
│   ├── decode_speed.sh          API decode + DFlash-2 acceptance
│   └── bench.sh                 llama-bench prompt/decode at depths
├── logs/
└── opencode.jsonc               OpenCode provider "muse-glimmer-local"
```

`models/`, `runtime/vulkan/` binaries, `logs/` and `.ctx` are git-ignored.

## Setup

```bash
cd llm_set/muse-glimmer-1.5-30b
./scripts/get_runtime.sh                 # b13548 Vulkan payload
./scripts/download_model.sh              # 19.23 GB total, resumable
./scripts/start.sh                       # detached, waits for /health on 8089
./scripts/test_api.sh                    # chat, reasoning split, tool call
./scripts/decode_speed.sh                # 250 tok x code/prose/agentic + acceptance
```

`start.sh` auto-downloads missing weights unless `AUTO_DOWNLOAD=0`; interrupted
downloads resume from `*.gguf.parts/`. Options:
`SKIP_VISION=1`, `WORKERS=12`, `QUANT=UD-Q5_K_M`, `QUANT=Q4_K_M` (ggml-org
19.25 GB fallback). The downloader reads `HF_TOKEN` from env or `~/.bashrc`.

Context and vision examples:

```bash
op_ctx set muse 256K                     # write .ctx + sync OpenCode/Pi
op_ctx set muse 1M --restart             # native 1M profile
CTX=1048576 KV_TYPE=q8_0 ./scripts/start.sh
VISION=1 ./scripts/start.sh              # force vision on
VISION=0 ./scripts/start.sh              # force text-only
```

`.ctx` applies on next start; explicit `CTX=...` overrides for one run.

## Server flags

| Flag | Reason |
|---|---|
| `-m <trunk> --alias muse-glimmer-1.5-30b` | single-file GGUF, OpenAI alias |
| `-ngl 999 -fa on` | full iGPU offload + flash attention |
| `--load-mode mmap --no-host --no-repack --fit off` | stream GGUF; keep context |
| `-c <ctx> -b 8192 -ub 1024` | window from `.ctx`; ubatch 1024 avoids watchdog |
| `-ctk f16 -ctv f16` | small SWA-aware KV; ~3.3 GiB at 256K |
| `-t 8 -tb 32 --cpu-strict 1` | measured best thread split |
| `--parallel 1` | one agent owns the window |
| `--jinja --reasoning-format deepseek` | template + `reasoning_content` split |
| `--temp 1.0 --top-p 0.95 --top-k 64 --min-p 0.0` | model-card sampling |
| `--reasoning-effort xhigh` | card default; `REASONING_EFFORT=low\|medium\|high\|xhigh` |
| `--reasoning-budget -1` | unlimited thinking unless capped |
| `--spec-type draft-dflash2` | DFlash-2 block-diffusion speculation |
| `--spec-draft-model <dflash> --spec-draft-ngl 999` | drafter fully on iGPU |
| `--spec-draft-n-max 7 --spec-draft-p-min 0.0 --spec-draft-sampling greedy` | measured best; 8+ collapses |
| `--metrics`, `--mmproj <mmproj>` | metrics; mmproj auto-added when file exists (`VISION=auto`) |

Tunables: `CTX`, `PORT` (8089), `QUANT` (UD-Q4_K_XL), `MODEL`, `DFLASH_ON` (1),
`DFLASH_QUANT`, `DFLASH_MODEL`, `DFLASH_NMAX` (7), `DFLASH_PMIN` (0.0),
`DFLASH_SAMPLING` (greedy), `MMPROJ_QUANT`, `MMPROJ_PATH`, `VISION` (auto),
`KV_TYPE` (f16), `BATCH` (8192), `UBATCH` (1024), `THREADS` (8),
`THREADS_BATCH` (32), `HOST`, `ALIAS`, `CACHE_REUSE` (0; rejected by this
hybrid SWA context), `REASONING_EFFORT` (xhigh), `REASONING_BUDGET` (-1),
`BUNDLE`, `LOG`.

## Measured speed (2026-12-20)

All API runs: 262,144 ctx, f16 KV, UD-Q4_K_XL, one slot, 8 threads, ubatch
1024, `reasoning_effort=low`, 250 generated tokens/class; greedy unless noted.

llama-bench (`-p 512 -n 128 -r 2`, no speculation):

| Test | depth 0 | 32K | 128K |
|---|---:|---:|---:|
| pp512 | 412.06 ± 2.47 | 324.73 ± 4.92 | 230.22 ± 3.66 t/s |
| tg128 | 15.19 | 14.59 | 13.47 t/s |

API decode with greedy sampling (`RUNS=3`; n-max 8–9 single run):

| DFlash-2 | code | prose | agentic | acceptance (code/prose/agentic) |
|---|---:|---:|---:|---|
| off | 15.03 | 15.03 | 15.01 | — |
| n-max 5 | 50.59 | 27.47 | 45.19 | 0.74 / 0.32 / 0.65 |
| n-max 6 | 51.70 | 27.49 | 49.80 | 0.70 / 0.28 / 0.64 |
| **n-max 7 (default)** | **54.55** | **27.09** | **51.02** | 0.65 / 0.25 / 0.59 |
| n-max 8 | 31.57 | 14.21 | 30.09 | 0.66 / 0.22 / 0.59 |
| n-max 9 | 29.85 | 14.31 | 31.38 | 0.59 / 0.20 / 0.55 |

Model-card sampling (`temp 1.0`, top-p 0.95, top-k 64): n-max 6 greedy
50.91/27.48/49.69, probabilistic 48.86/30.73/47.63; n-max 7 greedy
54.90/26.51/45.01, probabilistic 48.18/27.23/46.62 (code/prose/agentic).

Takeaways:

* **DFlash-2 makes this dense model interactive**: ~15 → ~52 t/s code/agentic,
  ~27 t/s prose (acceptance ~25%). n-max 7 is best; 8–9 falls off a cliff.
* `--spec-draft-p-min` floors raised acceptance but lowered throughput; keep 0.
* Greedy drafting stays best with model-card sampling.
* Vision smoke test (red/blue checkerboard) passed in 5.6 s; mmproj adds ~1.8
  GiB; runtime caps image tokens at 1024 by default.
* Prefill 412 shallow / 325 at 32K / 230 t/s at 128K; server loads 256K slot in
  ~5 s from page cache.

## OpenCode / Pi

Provider `muse-glimmer-local`, model `muse-glimmer-1.5-30b`, at
`http://127.0.0.1:8089/v1`: text+image input, tools, variants `fast` (`low`),
`deep` (`high`), `max` (`xhigh`). `.ctx` syncs OpenCode/Pi via `op_ctx.py`;
`muse-glimmer-1.5-30b-1m` is an alias in `opencode.jsonc` (its context is kept in sync with `.ctx`).

```bash
opencode run -m muse-glimmer-local/muse-glimmer-1.5-30b "write a bash function that ..."
```

Per-request effort override:
`{"chat_template_kwargs":{"reasoning_effort":"low"}}`.
`control.py` lists it as model 11 on port 8089 (aliases `muse`, `glimmer`,
`muse-glimmer`).

## Benchmarks / Troubleshooting

Scripts: `decode_speed.sh` (API decode + acceptance), `test_api.sh` (chat,
reasoning split, tool call), `bench.sh` (llama-bench; stop server first,
`DEPTHS=0,32768,131072`, `-p 512 -n 128 -r 2`, f16 KV, ubatch 1024),
`status.sh` (health, model/props, RSS, GTT).

* **`unknown model architecture: 'muse-glimmer'`** — runtime predates PR
  #26841; run `./scripts/get_runtime.sh`.
* **Vision/mmproj load error (`muse-glimmer-1.5`)** — runtime predates PR
  #35153; update runtime or start with `VISION=0`.
* **DFlash-2/mmproj missing** — run `./scripts/download_model.sh`; or use
  `DFLASH_ON=0` / `VISION=0` (auto vision stays off when mmproj is absent).
* **`vk::DeviceLostError`/ring timeout** — keep `UBATCH=1024`.
* **Slow prefill / allocation failure at 1M** — stop other stacks; try
  `KV_TYPE=q8_0` (halves ~13 GiB f16 KV).
* **Empty/unparsed reasoning** — keep `--jinja --reasoning-format deepseek`.
* **No tool calls** — request must include `tools`.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
