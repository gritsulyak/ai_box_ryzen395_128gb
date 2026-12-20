# Ornith-1.5-122B — local Vulkan/llama.cpp

Self-contained setup for **Ornith-1.5-122B** on AMD Strix Halo / Ryzen AI
MAX+ 395 (gfx1151, 128 GB unified memory): runtime, weights, scripts and
OpenCode provider in one folder. No root, ROCm or Docker.

## Hardware / approach

Ubuntu 26.04, kernel 7.0, ~122 GiB unified RAM, ~120 GiB GTT, Vulkan/Mesa RADV
(gfx1151), no ROCm userspace and no build tools. Prebuilt portable
**`strix-halo-llamacpp` v0.8.0** (Vulkan, bundled Mesa RADV) runs without
touching system packages.

## Model

* Repo: `unsloth/Ornith-1.5-122B-GGUF` (base `ornith-ai/Ornith-1.5-122B-GGUF`)
* Default quant: **UD-Q4_K_XL**, 3 shards, 79.71 GB (Unsloth migration
  complete; `QUANT=UD-Q3_K_XL` is 59.76 GB, ~21% smaller/faster)
* Vision projector: `mmproj-BF16.gguf` (~0.9 GB, optional)
* Architecture: `qwen35moe`, 49 blocks, 256 experts / 8 active, hidden 3072,
  32 heads / 2 KV heads, native context 262144. Linear-attention layers every
  4th layer keep the KV cache small.
* Reasoning model: `<think>…</think>` is parsed into `reasoning_content`.
* Sampling per card: temp 1.0, top-p 0.95, top-k 20, min-p 0.0; general chat
  uses presence-penalty 1.5, coding 0.0 (server default 0.0).

## Layout

```
ornith-1.5-122b/
├── runtime/vulkan/          strix-halo llama.cpp bundle (Vulkan)
├── models/Ornith-1.5-122B-GGUF/UD-Q4_K_XL/   # 3 shards + mmproj
├── scripts/
│   ├── download_model.sh    resumable wget, token from ~/.bashrc
│   ├── run.sh               foreground server (8081)
│   ├── start.sh / stop.sh   daemon + health wait
│   ├── status.sh            PID, health, memory, GPU
│   ├── test_api.sh          chat + reasoning + tool call
│   ├── decode_speed.sh      decode + MTP acceptance
│   └── bench.sh             llama-bench at selected depths
├── logs/ · config/
└── opencode.jsonc           provider "ornith-local"
```

## Setup

```bash
cd llm_set/ornith-1.5-122b
./scripts/download_model.sh   # ~79.7 GB (or QUANT=UD-Q3_K_XL), resumable
./scripts/start.sh            # background, waits for /health on 8081
./scripts/test_api.sh
./scripts/status.sh
```

Use `./scripts/stop.sh` to stop; `./scripts/run.sh` runs foreground.

## Server flags

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `-fa on` | flash attention |
| `--load-mode mmap --no-host --no-repack --fit off` | stream GGUF; keep requested context |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV; tiny here because of linear attention |
| `--parallel 1` | required by this runtime for long-context correctness |
| `-b 2048 -ub 1024` | prefill batch / micro-batch |
| `-t 16 -tb 32 --cpu-strict 1` | host worker threads |
| `--jinja --reasoning-format deepseek` | tools + split `<think>` into `reasoning_content` |
| `--metrics` | expose `/metrics` |

Tunables: `CTX`, `KV_TYPE`, `PORT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `VISION=1`, `MTP=0`, `MTP_NMAX`, `MTP_PMIN`,
`MTP_VOCAB`, `MTP_NGRAM=0`. `.ctx` is read via `op_ctx.py`; keep q8_0 KV unless
you explicitly set `KV_TYPE=q4_0`. Memory ~76 GB weights + ~3.2 GB KV at 262144
+ buffers ≈ 82–88 GB GTT.

## MTP

The GGUF embeds an MTP/nextn draft head (`blk.48.nextn.*`), so `MTP=1`
(default) needs no sidecar. Without it the loader ignores `blk.48.nextn.*` and
decodes one token/step. Measured greedy (`-c 32768`, single request):

| Config | code | prose | agentic edit |
|---|---:|---:|---:|
| `MTP=0` | 31.6 | 31.4 | — |
| `draft-mtp`, n-max 3 (upstream) | 36.4 | 33.2 | — |
| **`draft-mtp,ngram-mod`, n-max 2, vocab 65536 (default)** | **40.6** | **36.9** | **42.5** |
| `draft-mtp`, n-max 8, p-min 0.8 | 36.8 | 34.4 | 39.5 |

Why: decode is bandwidth-bound (~8 GB active weights/token); Ornith accepts
~55–75% of drafts, so short drafts win (per-rejection checkpoint restore).
`--spec-draft-mtp-vocab 65536` cuts the 248320-row draft LM head (~2 t/s, same
acceptance); `ngram-mod` adds long context-copied drafts for repeated edits.

```bash
./scripts/start.sh                         # tuned defaults
MTP=0 ./scripts/start.sh                   # baseline
VISION=1 ./scripts/start.sh                # mmproj
./scripts/decode_speed.sh                  # t/s + acceptance
```

If the log lacks `creating MTP draft context against the target model`, MTP is
inactive; if acceptance stays below ~0.4, lower `MTP_NMAX` or set `MTP=0`.

## OpenCode / Pi

Provider `ornith-local`, model `ornith-1.5-122b` at
`http://127.0.0.1:8081/v1`; OpenCode and Pi contexts follow `.ctx` via
`op_ctx.py`.

```bash
opencode run -m ornith-local/ornith-1.5-122b "write a bash function that ..."
```

## Benchmarks / Troubleshooting

API decode is **31.5 t/s plain, 40–42 t/s with MTP** (greedy, short prompts,
`-c 32768`). Long-context llama-bench numbers are not measured here;
`scripts/bench.sh` runs them when the server is stopped.

* **Slow (~30 t/s)** — check `logs/llama-server.log` for the MTP context line;
  restart with `MTP=1` and inspect `draft acceptance`.
* **`model has unused tensor blk.48.nextn.*`** — informational when MTP off.
* **Model missing** — run `./scripts/download_model.sh`; it resumes with `-c`.
* **OOM / very slow first token** — lower `CTX` (e.g. 131072) or set
  `NCMOE=4..8` to spill experts to CPU.
* **Reasoning text in answer** — keep `--reasoning-format deepseek` and a
  template that emits `<think>` tags.
* **No tool calls** — keep `--jinja` and send a `tools` array.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
