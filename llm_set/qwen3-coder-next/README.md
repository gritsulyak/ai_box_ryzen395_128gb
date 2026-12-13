# Qwen3-Coder-Next — local llama.cpp/Vulkan

Coding-agent model on this machine (AMD Strix Halo / Ryzen AI MAX+ 395, gfx1151,
128 GB unified memory): **80B total / 3B active MoE** (Qwen3-Next architecture),
a hybrid Gated-DeltaNet + gated-attention stack, 262144 native context, and
**non-thinking output only** (no `<think>` blocks).

This is the "alternative" 80B-A3B coder next to the Qwen4/Flash-Next stacks.
The ~44 GB figure in the catalog is a 4-bit estimate; on disk the quants land
between ~38 GB and ~50 GB (see below).

**Engine: upstream llama.cpp `b13004` Vulkan** (`runtime/vulkan/`, shared with
the Qwen4 stack). Gufo v0.41.0 has no `qwen3_next` extension yet, so this stack
does not use Gufo.

---

## The model

* Repo: `unsloth/Qwen3-Coder-Next-GGUF` (base: `Qwen/Qwen3-Coder-Next`, Apache 2.0)
* Architecture: `qwen3_next`, 48 layers (12 × (3 × Gated DeltaNet → MoE →
  1 × Gated Attention → MoE)), hidden 2048, 512 experts / 10 routed + 1 shared,
  3B active parameters, 256K context.
* No MTP/nextn head, no vision projector — a plain text coder.
* Sampling per the model card: `temperature=1.0`, `top_p=0.95`, `top_k=40`.

| Quant | Size on disk | Notes |
|---|---:|---|
| `UD-IQ4_XS` | 38.4 GB | smallest 4-bit |
| `IQ4_XS` | 42.7 GB | closest to the ~44 GB estimate |
| `Q4_0` | 45.3 GB | plain 4-bit |
| **`UD-Q4_K_XL`** | **49.6 GB** | default; best 4-bit quality |
| `UD-Q6_K_XL` | 76.2 GB | split into 3 files, not handled by the downloader |

All quants in the downloader are single files at the repo root. The default
`UD-Q4_K_XL` plus a 256K q8_0 KV cache fits the 120 GiB GTT pool.

## Layout

```
qwen3-coder-next/
├── runtime/vulkan/          llama.cpp bundle (upstream b13004)
├── models/Qwen3-Coder-Next-GGUF/
│   └── Qwen3-Coder-Next-UD-Q4_K_XL.gguf
├── scripts/
│   ├── download_model.sh    resumable parallel wget
│   ├── run.sh               llama.cpp server, foreground (port 8085)
│   ├── start.sh / stop.sh   background daemon + health wait
│   ├── status.sh            health, model, process, GTT
│   ├── test_api.sh          chat + tool-call smoke test
│   └── decode_speed.sh      API decode t/s, server stays up
├── logs/
└── opencode.jsonc           OpenCode provider "qwen3coder-local"
```

## Setup

```bash
cd llm_set/qwen3-coder-next
./scripts/download_model.sh              # ~49.6 GB, resumable
./scripts/start.sh                       # detached, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
./scripts/stop.sh
```

For the ~44 GB footprint: `QUANT=IQ4_XS ./scripts/download_model.sh` then
`QUANT=IQ4_XS ./scripts/start.sh`.

## Server flags (why)

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `--load-mode mmap --no-host` | stream tensors from the GGUF |
| `-fa on --no-repack --fit off` | flash attention; keep the requested context |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache |
| `-b 8192 -ub 2048` | large prefill batch |
| `--parallel 1` | required for long-context correctness on this runtime |
| `--jinja` | chat template and tool-call parsing from the GGUF |
| `--cache-reuse 256` | reuse cached prefixes across agent turns (`CACHE_REUSE=0` disables) |
| `--spec-type ngram-mod` | opt-in (`NGRAM=1`) prompt-lookup drafts for repetitive agentic edits |

Tunables in `run.sh`: `CTX`, `PORT`, `QUANT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `NGRAM`, `NGRAM_NMAX`, `CACHE_REUSE`.

## OpenCode

`opencode.jsonc` registers provider `qwen3coder-local`, model
`qwen3-coder-next`, at `http://127.0.0.1:8085/v1`. The same block is merged
into `~/.config/opencode/opencode.json`, so it is selectable from any folder:

```bash
opencode run -m qwen3coder-local/qwen3-coder-next "write a bash function that ..."
```

`control.py` lists it as model 7 on port 8085. One server at a time: the GPU
memory pool is shared with the other stacks.

## Benchmarks

Measured on this host on 2026-12-11, one session, 262144 ctx, q8_0 KV.

| Workload | Decode |
|---|---:|
| code (250 tok) | **51.81 t/s** |
| prose (250 tok) | **51.49 t/s** |
| agentic edit (112 tok, length-limited) | **51.35 t/s** |

Warm-up reply (16-token prompt, 5 tok) decoded at 38.5 t/s, so expect ~50 t/s
once the prompt cache is warm. At 262144 ctx the server sits at **52.3 GiB GPU
memory** (57.6 GiB host RSS+GTT). `test_api.sh` passes plain chat and tool
calling, and the OpenCode round-trip (`opencode run -m
qwen3coder-local/qwen3-coder-next`) works.

`NGRAM=1` is untested here; it is a no-op on novel text but may help repetitive
agentic edits (same trade-off as the other stacks).

## Troubleshooting

* **`unknown model architecture: 'qwen3_next'`** — the runtime predates the
  model. Use the upstream `b13004` bundle in `runtime/vulkan/` (the Qwen4 stack
  keeps the old fork in `bin.v0.8.0-fork/` for reference).
* **Looping / poor output** — update the GGUF and the runtime: Unsloth's
  Feb 4 update and the matching llama.cpp fixes address Qwen looping.
* **OOM / very slow first token** — lower `CTX` (`CTX=131072`) or `UBATCH`.
* **Tool calls not emitted** — `--jinja` is required and the client must send a
  `tools` array; `test_api.sh` verifies both.
* **Port already used** — `PORT=8086 ./scripts/start.sh`.
