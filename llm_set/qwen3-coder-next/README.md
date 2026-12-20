# Qwen3-Coder-Next — local llama.cpp/Vulkan

Coding-agent model on AMD Strix Halo / Ryzen AI MAX+ 395 (gfx1151, 128 GB
unified memory): **80B total / 3B active MoE** (`qwen3_next` architecture),
hybrid Gated-DeltaNet + gated attention, 262144 native context, **non-thinking
only** (no `<think>` blocks). Apache 2.0.

Engine: upstream llama.cpp **b13004** Vulkan (`runtime/vulkan/`, shared with
Qwen4); Gufo v0.41.0 has no `qwen3_next` extension yet.

## Model

* Repo: `unsloth/Qwen3-Coder-Next-GGUF` (base `Qwen/Qwen3-Coder-Next`)
* Architecture: 48 layers (12 × (3 × Gated DeltaNet → MoE → 1 × Gated
  Attention → MoE)), hidden 2048, 512 experts / 10 routed + 1 shared, 3B
  active, 256K context; no MTP/nextn, no vision projector
* Sampling per card: temp 1.0, top-p 0.95, top-k 40

| Quant | Size | Notes |
|---|---:|---|
| `UD-IQ4_XS` | 38.4 GB | smallest 4-bit |
| `IQ4_XS` | 42.7 GB | closest to ~44 GB estimate |
| `Q4_0` | 45.3 GB | plain 4-bit |
| **`UD-Q4_K_XL`** | **49.6 GB** | default; best 4-bit quality |
| `UD-Q6_K_XL` | 76.2 GB | 3 files, not handled by downloader |

All downloader quants are single files at repo root. UD-Q4_K_XL + 256K q8_0 KV
fits the 120 GiB GTT pool.

## Layout / Setup

```
qwen3-coder-next/
├── runtime/vulkan/          llama.cpp b13004
├── models/Qwen3-Coder-Next-GGUF/Qwen3-Coder-Next-UD-Q4_K_XL.gguf
├── scripts/                 download/run/start/stop/status/test_api/decode_speed
├── logs/
└── opencode.jsonc           provider "qwen3coder-local"
```

```bash
cd llm_set/qwen3-coder-next
./scripts/download_model.sh              # ~49.6 GB, resumable
./scripts/start.sh                       # detached, waits for /health on 8085
./scripts/test_api.sh
./scripts/decode_speed.sh
./scripts/stop.sh
```

Smaller ~44 GB profile: `QUANT=IQ4_XS ./scripts/download_model.sh` then
`QUANT=IQ4_XS ./scripts/start.sh`.

## Server flags

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers/experts on iGPU |
| `--load-mode mmap --no-host` | stream tensors from GGUF |
| `-fa on --no-repack --fit off` | flash attention; keep requested context |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache |
| `-b 8192 -ub 2048` | large prefill batch |
| `--parallel 1` | required for long-context correctness |
| `--jinja` | chat template + tool-call parsing from GGUF |
| `--cache-reuse 256` | prefix reuse across turns (`CACHE_REUSE=0` disables) |
| `--spec-type ngram-mod` | opt-in (`NGRAM=1`) prompt-lookup drafts |

Tunables: `CTX`, `PORT`, `QUANT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `NGRAM`, `NGRAM_NMAX`, `CACHE_REUSE`. `.ctx`
is managed by `op_ctx.py`; explicit `CTX=...` overrides one run.

## OpenCode / Pi

Provider `qwen3coder-local`, model `qwen3-coder-next` at
`http://127.0.0.1:8085/v1`; `.ctx` is synced to OpenCode and Pi by `op_ctx.py`.

```bash
opencode run -m qwen3coder-local/qwen3-coder-next "write a bash function that ..."
```

`control.py` lists it as model 7 on port 8085. One server at a time on the
shared GPU pool.

## Benchmarks

Measured 2026-12-11, one session, 262144 ctx, q8_0 KV:

| Workload | Decode |
|---|---:|
| code (250 tok) | **51.81 t/s** |
| prose (250 tok) | **51.49 t/s** |
| agentic edit (112 tok, length-limited) | **51.35 t/s** |

Warm-up reply (16-token prompt, 5 tok) 38.5 t/s, so expect ~50 t/s warm. At
262144 ctx server uses **52.3 GiB GPU memory** (57.6 GiB host RSS+GTT).
`test_api.sh` and OpenCode round-trip pass. `NGRAM=1` is untested here; no-op on
novel text, possibly useful for repetitive agentic edits.

## Troubleshooting

* **`unknown model architecture: 'qwen3_next'`** — runtime predates model; use
  b13004 bundle in `runtime/vulkan/`.
* **Looping / poor output** — update GGUF and runtime (Unsloth's Feb 4 update +
  matching llama.cpp fixes address Qwen looping).
* **OOM / slow first token** — lower `CTX` (e.g. 131072) or `UBATCH`.
* **No tool calls** — keep `--jinja` and send a `tools` array.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
