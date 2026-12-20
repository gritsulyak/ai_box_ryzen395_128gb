# Muse Glimmer 1.5 30B — local llama.cpp/Vulkan, 256K daily (1M capable)

Meta's **Muse Glimmer 1.5 30B** on this machine (AMD Strix Halo / Ryzen AI
MAX+ 395, Radeon 8060S / gfx1151, 128 GB unified memory): a **~29.6B dense
multimodal model** (text + image + video in, text out), 52-layer causal
transformer with `[Local, Local, Local, Global]` attention, native **1M+**
context, and controllable reasoning effort. Apache-2.0.

**Default profile: UD-Q4_K_XL weights + f16 KV + 262,144 context + DFlash-2
speculative decoding + xhigh reasoning effort, text-only (vision optional).**
The SWA-aware KV cache is small (39 local layers only cache a 2048-token
window), so f16 KV at 256K is only ~3.3 GiB. DFlash-2 drafts a whole block per
forward pass; the 1.88 GB drafter is loaded next to the 15.69 GB trunk. Native
1M context is available with `CTX=1048576` (f16 KV then costs ~13 GiB, so
`KV_TYPE=q8_0` halves that if you want headroom).

> **Runtime caveat.** The `muse-glimmer` text architecture, DFlash-2
> (`draft-dflash2`) and `--reasoning-effort` are already in the b13004/b13467
> payloads used by the sibling stacks, but those lack the Glimmer 1.5
> vision/video projector type (`muse-glimmer-1.5`, PR #35153, merged
> 2026-12-18). This folder ships upstream **b13548** Vulkan in
> `runtime/vulkan/` for full 1.5 support; `scripts/get_runtime.sh` re-downloads
> it and reuses the bundled Mesa RADV driver from a sibling stack.

---

## The model

* Repo: `unsloth/Muse-Glimmer-1.5-30B-GGUF` (dynamic UD quants; official
  `meta-models/Muse-Glimmer-1.5-30B-GGUF` is region-gated, and
  `ggml-org/Muse-Glimmer-1.5-30B-GGUF` is the non-UD fallback)
* Base model: `meta-models/Muse-Glimmer-1.5-30B` (Meta Superintelligence Labs,
  released December 2026, knowledge cutoff 2026-02-28)
* License: **Apache 2.0**
* Architecture (`muse-glimmer`): dense causal transformer, ~29.6B parameters
  including the ~1.8B perception encoder; hidden 6656; FFN intermediate
  19,968 (SwiGLU); 52 layers
* Attention: gated GQA, 32 query heads / 2 KV heads (16:1), head dim 128;
  pattern `[Local, Local, Local, Global]` × 13 = **39 sliding-window layers
  (window 2048) + 13 full-attention layers**; RoPE θ = 500,000 on local layers
  only
* Perception encoder: ViT-G/14, 50 layers, width 1536, patch 14, up to 4,096
  visual tokens per image; text, image and video input; text output
* Tokenizer: 202,048 tokens (200,000 BPE + 2,048 special)
* Context: 1,048,576+ native; served at **262,144 by default**
* Reasoning effort: `low` / `medium` / `high` / `xhigh` (default **xhigh**)
* Sampling per the model card: `temperature=1.0`, `top_p=0.95`, `top_k=64`
  (the GGUF also stores these defaults, plus a final logit softcap of 20.0)

Meta's model card reports strong agentic coding (Terminal-Bench 4.1 34.9,
DeepSWE v1.1 74.1 at xhigh) and multimodal scores; those are vendor numbers
for the unquantized model, not reproduced here.

## Weights on disk

| File | Bytes | Notes |
|---|---:|---|
| `UD-Q4_K_XL/Muse-Glimmer-1.5-30B-UD-Q4_K_XL.gguf` | 15,686,273,120 | default trunk (~14.61 GiB) |
| `dflash/dflash-Muse-Glimmer-1.5-30B-Q4_K_M.gguf` | 1,883,987,232 | DFlash-2 drafter (~2.8B params, 5 layers) |
| `mmproj/mmproj-Muse-Glimmer-1.5-30B-Q4_K_M.gguf` | 1,664,293,824 | perception encoder / vision projector |
| **Total** | **19,234,554,176** | 19.23 GB (~17.91 GiB) |

Unsloth's `UD-Q4_K_XL` is a near-lossless dynamic conversion of Meta's INT4
QAT model and is the default. Other quants wired into the scripts:

| `QUANT` | Source repo | Trunk size | DFlash / mmproj default |
|---|---|---:|---|
| **`UD-Q4_K_XL`** | `unsloth/…` | **15.69 GB** | `Q4_K_M` / `Q4_K_M` |
| `UD-Q5_K_M` | `unsloth/…` | 19.19 GB | `Q4_K_M` / `Q4_K_M` |
| `UD-Q5_K_XL` | `unsloth/…` | 21.78 GB | `Q4_K_M` / `Q4_K_M` |
| `UD-Q6_K_XL` | `unsloth/…` | 26.25 GB | `Q4_K_M` / `Q4_K_M` |
| `Q4_K_M` | `ggml-org/…` | 19.25 GB | `Q8_0` / `Q8_0` |
| `Q8_0` | `ggml-org/…` | 29.61 GB | `Q8_0` / `Q8_0` |
| `BF16` | `ggml-org/…` | 55.73 GB | `Q8_0` / `Q8_0` |

Unsloth also publishes smaller IQ2/IQ3/IQ4 and UD-Q2/Q3 quants; they are not
wired into `download_model.sh` or `run.sh`.

## Memory budget

KV cache per token per layer for f16 (2 KV heads × 128 dim × K+V × 2 bytes) is
1 KiB:

| Component | At 262,144 | At 1,048,576 |
|---|---:|---:|
| UD-Q4_K_XL weights | ~14.6 GiB | ~14.6 GiB |
| 13 global layers KV (f16) | ~3.25 GiB | ~13.0 GiB |
| 39 local SWA-2048 layers KV (f16, window capped) | ~0.08 GiB | ~0.08 GiB |
| DFlash-2 drafter Q4_K_M | ~1.75 GiB | ~1.75 GiB |
| mmproj Q4_K_M (`VISION=1` only) | ~1.55 GiB | ~1.55 GiB |
| **Weights + KV + drafter** | **~19.7 GiB** (+ ~1.6 with vision) | **~29.4 GiB** (+ ~1.6 with vision) |

Compute buffers and libggml overhead are additional; **measured GTT is
21.5 GiB** for the default text-only profile and **23.3 GiB with `VISION=1`**
at 256K. `KV_TYPE=q8_0` cuts the KV numbers to ~1.8 GiB at 256K and ~7.0 GiB at 1M;
`KV_TYPE=f16` is the default because the cache is already small at 256K and
f16 avoids q8 dequantization on prefill.

## Layout

```
muse-glimmer-1.5-30b/
├── runtime/vulkan/              upstream llama.cpp b13548 + Mesa RADV driver
│   ├── README.md                how the payload is assembled
│   └── MANIFEST.txt             provenance (git-ignored payload)
├── models/Muse-Glimmer-1.5-30B-GGUF/
│   ├── UD-Q4_K_XL/              trunk GGUF
│   ├── dflash/                  DFlash-2 drafter
│   └── mmproj/                  perception encoder (vision, optional)
├── scripts/
│   ├── get_runtime.sh           fetch/verify llama.cpp b13548 Vulkan payload
│   ├── download_model.sh        resumable parallel chunk downloader
│   ├── hf_parallel.py           chunked-HTTP helper
│   ├── run.sh                   llama.cpp server, foreground (port 8089)
│   ├── start.sh / stop.sh       detached start with health wait / stop
│   ├── status.sh                /health, model, /props, process, GTT
│   ├── test_api.sh              chat + reasoning split + tool call
│   ├── decode_speed.sh          API decode t/s + DFlash-2 acceptance
│   └── bench.sh                 llama-bench prompt/decode at selected depths
├── logs/
└── opencode.jsonc               OpenCode provider "muse-glimmer-local"
```

`models/`, `runtime/vulkan/` binaries, `logs/` and `.ctx` are git-ignored.

## Setup

```bash
cd llm_set/muse-glimmer-1.5-30b
./scripts/get_runtime.sh                 # b13548 Vulkan payload (already present locally)
./scripts/download_model.sh              # 19.23 GB total, resumable
./scripts/start.sh                       # detached, waits for /health on 8089
./scripts/test_api.sh                    # chat, reasoning split, tool call
./scripts/decode_speed.sh                # 250 tok x code/prose/agentic + acceptance
```

`./scripts/start.sh` downloads missing weights automatically unless
`AUTO_DOWNLOAD=0`. Interrupted downloads resume from `*.gguf.parts/` chunks.
Common download options:

```bash
SKIP_VISION=1 ./scripts/download_model.sh      # skip the 1.66 GB mmproj
WORKERS=12 ./scripts/download_model.sh         # more connections if HF is slow
QUANT=UD-Q5_K_M ./scripts/download_model.sh    # 19.19 GB, higher quality
QUANT=Q4_K_M ./scripts/download_model.sh       # ggml-org 19.25 GB fallback
```

The downloader reads `HF_TOKEN` from the environment or `~/.bashrc` when a
repo asks for it. The official `meta-models` repo is gated in some regions,
which is why the defaults above use Unsloth/ggml-org mirrors.

Native 1M context (same weights, larger KV allocation; restart):

```bash
./scripts/stop.sh
CTX=1048576 ./scripts/start.sh
# or for a smaller 1M cache:
CTX=1048576 KV_TYPE=q8_0 ./scripts/start.sh
```

Vision (loads the mmproj; video input uses the same projector):

```bash
VISION=1 ./scripts/start.sh
```

All flags can also be set per invocation, e.g.
`CTX=524288 UBATCH=1024 KV_TYPE=q8_0 ./scripts/start.sh`. A context saved by
`op_ctx.py` (or `op_ctx set muse 512K`) in `.ctx` is read on the next start;
an explicit `CTX=...` still overrides it for that run.

## Server flags (why)

| Flag | Reason |
|---|---|
| `-m <trunk> --alias muse-glimmer-1.5-30b` | single-file GGUF, OpenAI-compatible alias |
| `-ngl 999 -fa on` | every layer on the Radeon 8060S iGPU, flash attention |
| `--load-mode mmap --no-host --no-repack --fit off` | stream tensors from the GGUF, keep the requested context |
| `-c 262144 -b 8192 -ub 1024` | 256K daily window; ubatch 1024 is the measured-safe choice on gfx1151 (2048 trips the amdgpu ring watchdog at depth on other stacks) |
| `-ctk f16 -ctv f16` | f16 KV is only ~3.3 GiB at 256K thanks to SWA-2048 on 39/52 layers |
| `-t 8 -tb 32 --cpu-strict 1` | 8 decode / 32 batch threads, the same split as the other Vulkan stacks on this SoC |
| `--parallel 1` | one agent owns the whole context window |
| `--jinja --reasoning-format deepseek` | Muse Glimmer chat template; thoughts split into `reasoning_content` |
| `--temp 1.0 --top-p 0.95 --top-k 64 --min-p 0.0` | model-card sampling |
| `--reasoning-effort xhigh` | default effort per the model card; override with `REASONING_EFFORT=low|medium|high|xhigh` |
| `--reasoning-budget -1` | unrestricted thinking unless you set a cap |
| `--spec-type draft-dflash2` | DFlash-2 block-diffusion speculative decoding |
| `--spec-draft-model <dflash>` `--spec-draft-ngl 999` | DFlash-2 drafter fully on the iGPU |
| `--spec-draft-n-max 7` `--spec-draft-p-min 0.0` `--spec-draft-sampling greedy` | docs-recommended draft length 7 (max is 15 on this 16-token block; measured best, 8+ falls off a cliff); no probability floor; greedy drafting |
| `--metrics` | Prometheus endpoint |
| `--mmproj <mmproj>` | only when `VISION=1` (default `VISION=0`, text-only) |

Tunables in `run.sh`: `CTX` (262144), `PORT` (8089), `QUANT` (UD-Q4_K_XL),
`MODEL`, `DFLASH_ON` (1), `DFLASH_QUANT` (Q4_K_M), `DFLASH_MODEL`,
`DFLASH_NMAX` (7), `DFLASH_PMIN` (0.0), `DFLASH_SAMPLING` (greedy),
`MMPROJ_QUANT` (Q4_K_M), `MMPROJ_PATH`, `VISION` (0), `KV_TYPE` (f16),
`BATCH` (8192), `UBATCH` (1024), `THREADS` (8), `THREADS_BATCH` (32), `HOST`,
`ALIAS`, `CACHE_REUSE` (0; rejected by this hybrid SWA context),
`REASONING_EFFORT` (xhigh), `REASONING_BUDGET` (-1), `BUNDLE`, `LOG`.
`scripts/start.sh` honors `QUANT`, `MODEL`, `DFLASH_MODEL`, `MMPROJ_PATH`,
`VISION`, `DFLASH_ON`, `PORT`, `AUTO_DOWNLOAD` (plus any env read by `run.sh`
that it does not set itself).

## Measured speed (this host, 2026-12-20)

All API runs: 262,144 ctx, f16 KV, UD-Q4_K_XL, one slot, 8 threads, ubatch
1024, `reasoning_effort=low`, 250 generated tokens per prompt class.
`scripts/decode_speed.sh` sends `temperature=0` by default (greedy, reproducible);
the model-card sampling rows use `TEMP=1.0 TOPP=0.95 TOPK=64`.

Raw `llama-bench` (`scripts/bench.sh`, `-p 512 -n 128 -r 2`, no speculation):

| Test | depth 0 | depth 32K | depth 128K |
|---|---:|---:|---:|
| pp512 | 412.06 ± 2.47 t/s | 324.73 ± 4.92 t/s | 230.22 ± 3.66 t/s |
| tg128 | 15.19 ± 0.00 t/s | 14.59 ± 0.01 t/s | 13.47 ± 0.00 t/s |

The 14.6 GiB dense trunk is bandwidth-bound at ~15 t/s without speculation.
DFlash-2 verifies a whole drafted block per weight pass, so throughput is
dominated by draft acceptance. API decode with greedy sampling (`RUNS=3`,
averages; single-run rows marked):

| DFlash-2 config | code t/s | prose t/s | agentic t/s | acceptance code / prose / agentic |
|---|---:|---:|---:|---|
| off | 15.03 | 15.03 | 15.01 | — |
| n-max 5 | 50.59 | 27.47 | 45.19 | 0.74 / 0.32 / 0.65 |
| n-max 6 | 51.70 | 27.49 | 49.80 | 0.70 / 0.28 / 0.64 |
| **n-max 7 (default)** | **54.55** | **27.09** | **51.02** | 0.65 / 0.25 / 0.59 |
| n-max 8 (single run) | 31.57 | 14.21 | 30.09 | 0.66 / 0.22 / 0.59 |
| n-max 9 (single run) | 29.85 | 14.31 | 31.38 | 0.59 / 0.20 / 0.55 |

Model-card sampling (`temperature=1.0`, `top_p=0.95`, `top_k=64`, `RUNS=3`;
output randomness makes these noisier):

| n-max | draft sampling | code t/s | prose t/s | agentic t/s |
|---:|---|---:|---:|---:|
| 6 | greedy | 50.91 | 27.48 | 49.69 |
| 6 | probabilistic | 48.86 | 30.73 | 47.63 |
| 7 | greedy | 54.90 | 26.51 | 45.01 |
| 7 | probabilistic | 48.18 | 27.23 | 46.62 |

Takeaways:

* **DFlash-2 is the difference between unusable and interactive on this dense
  model**: ~15 t/s raw becomes ~52 t/s on code and ~54 t/s on agentic edits,
  and ~27 t/s on prose (where acceptance is only ~25 %). The default
  `DFLASH_ON=1`, n-max 7 is the measured best overall setting.
* **Do not raise n-max past 7.** n-max 8–9 falls off a cliff (~30 t/s code,
  ~14 t/s prose) despite similar acceptance, and 11/15 is no better; the
  drafter's 16-token block and the verifier cost make 7 the sweet spot.
* **`--spec-draft-p-min` does not help here.** p-min 0.5 / 0.8 raised
  acceptance to 0.71–0.95 but shortened drafts enough to drop decode to
  ~44 / ~42 t/s code and ~27 / ~24 t/s prose, so the default stays 0.0.
* **Greedy drafting is fine with the model-card sampler.** Probabilistic
  drafting helped prose slightly at n-max 6 but lost on code/agentic; the
  default stays `DFLASH_SAMPLING=greedy`.
* **Vision smoke test passes** (`VISION=1`): a red/blue checkerboard PNG was
  described correctly in 5.6 s. The mmproj adds ~1.8 GiB GTT (23.3 vs
  21.5 GiB); the runtime caps image tokens at 1024 by default (the model
  supports 4096 via `--image-max-tokens`).
* **Prefill is usable at depth**: 412 t/s shallow, 325 t/s at 32K and 230 t/s
  at 128K in `llama-bench`; 256K was not benchmarked, but the server loads the
  full 262,144-token slot in ~5 s from page cache. `scripts/bench.sh` takes
  ~10 minutes because it fills each depth.

## OpenCode

`opencode.jsonc` registers provider `muse-glimmer-local`, model
`muse-glimmer-1.5-30b`, at `http://127.0.0.1:8089/v1`, advertising 262,144
context / 32,768 output, text+image input, tool calls, and reasoning-effort
variants `fast` (`low`), `deep` (`high`) and `max` (`xhigh`). A second entry
`muse-glimmer-1.5-30b-1m` advertises the full 1,048,576 window for when the
server was started with `CTX=1048576`; both entries share the same weights and
alias.

```bash
opencode run -m muse-glimmer-local/muse-glimmer-1.5-30b "write a bash function that ..."
```

Requests can override effort per call with
`"chat_template_kwargs": {"reasoning_effort": "low"|"medium"|"high"|"xhigh"}`.
`control.py` lists the stack on port 8089 (number 11 / `muse`,
`glimmer`, `muse-glimmer` aliases all resolve to `muse-glimmer-1.5-30b`).

## Benchmarks

* `scripts/decode_speed.sh` — API decode t/s for three prompt classes on the
  running server plus DFlash-2 acceptance from `logs/llama-server.log`.
* `scripts/test_api.sh` — plain chat, reasoning-content split (low + high
  effort), and a tool call.
* `scripts/bench.sh` — `llama-bench` raw prompt/decode throughput; requires
  the server to be stopped (it needs the memory), defaults to
  `DEPTHS=0,32768,131072`, `-p 512 -n 128 -r 2`, f16 KV, `-ub 1024`.
* `scripts/status.sh` — health, model/props, process RSS and GTT usage.

## Troubleshooting

* **`unknown model architecture: 'muse-glimmer'`** — runtime predates PR
  #26841 (older than the sibling b13004/b13467 payloads). Run
  `./scripts/get_runtime.sh` (b13548 or newer).
* **Vision/mmproj load error (`muse-glimmer-1.5` projector type unknown)** —
  runtime predates PR #35153; b13004/b13467 only know the Glimmer 1.0
  projector. Run `./scripts/get_runtime.sh` or start with `VISION=0`.
* **`DFlash-2 drafter missing`** — run `./scripts/download_model.sh` or start
  with `DFLASH_ON=0` to disable speculation.
* **`mmproj missing`** — you started with `VISION=1` after a
  `SKIP_VISION=1` download; rerun the downloader without `SKIP_VISION=1` or
  start with `VISION=0`.
* **`vk::DeviceLostError` / ring timeout at depth** — keep `UBATCH=1024`; do
  not raise it to 2048 for long prompts.
* **Slow prefill or allocation failure at 1M** — stop other stacks first (the
  GTT pool is shared) and consider `KV_TYPE=q8_0` (halves the ~13 GiB f16 KV).
* **Empty/unparsed reasoning** — `--jinja --reasoning-format deepseek` are
  required; they are set in `run.sh`. If a client overrides the template,
  thoughts may stay inline in `content`.
* **No tool calls** — the request must include a `tools` array; `test_api.sh`
  checks this path.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
