# GigaChat4-37B-A4B — local llama.cpp/Vulkan, 1M capable

GigaChat 4 37B-A4B on AMD Strix Halo / Ryzen AI MAX+ 395 (gfx1151, 128 GB
unified memory): **37B total / 4B active MoE**, 24 × GatedDeltaNet + 8 ×
DeepSeek Sparse Attention (DSA/MLA) layers, native **1,048,576-token** context,
built-in recurrent **MTP** drafter, instant/reasoning modes, Russian + English.
License: **Noncommercial 1.0**.

**Default profile:** Q4_K_M + q8_0 KV + MTP-3; the served context comes from
`.ctx` (launcher fallback 262144; `op_ctx set gigachat4 256K` / `1M`). At
`CTX >= 524288` the launcher switches to f16 KV (+27% prefill at depth, see
below). Q4_K_M (23.25 GB) is the measured-fastest quant (~56 t/s zero-depth vs
~42 t/s Q8_0) and sits at ~29 GiB GTT at 256K. Q6_K (31.48 GB) is the middle
ground; Q8_0 (40.74 GB) is quality/rollback.

> **Runtime caveat.** `gigachat4` architecture and pre-tokenizer are in
> llama.cpp **PR #32767** (not in b13004/b13171 bundles). `scripts/get_runtime.sh`
> builds it with Vulkan into `runtime/vulkan/`; without it the loader fails with
> `unknown model architecture: 'gigachat4'` or `unknown pre-tokenizer type`.

## The model

* Repo: `ai-sage/GigaChat4-37B-A4B-GGUF` (base `...-bf16`)
* Architecture: 32 decoder layers + 1 MTP layer, hidden 2560, 192 routed
  experts / 8 active + 1 shared, one leading dense-FFN layer.
* Attention: MLA with `kv_lora_rank` 512; DSA selects top 2,048 tokens per
  query via a lightning indexer (64 query heads); only the 8 DSA layers keep
  token KV state, the 24 GDN layers keep fixed recurrent state.
* MTP: one built-in recurrent drafter (`draft-mtp`, EAGLE-3 style).
* Sampling per model card: `temperature=1.0`, `top_p=0.95`;
  `chat_template_kwargs.reasoning` selects instant (`false`) or reasoning
  (`true`).

| Quant | Size | Notes |
|---|---:|---|
| **Q4_K_M** | **23.25 GB** | default; fastest, some quality loss |
| Q6_K | 31.48 GB | middle ground, near-lossless |
| Q8_0 | 40.74 GB | quality/rollback, ~30% slower at depth 0 |
| bf16 | 76.58 GB | two shards, not handled by downloader |

## Memory at 256K and 1M

| Component (q8_0 KV) | 262,144 | 1,048,576 |
|---|---:|---:|
| Q4_K_M weights | 21.7 GiB | 21.7 GiB |
| MLA K cache (8 DSA layers × 576 values/token) | ~1.2 GiB | ~4.8 GiB |
| DSA indexer cache (8 × 128 values/token) | ~0.3 GiB | ~1.1 GiB |
| GDN recurrent state | <0.1 GiB | <0.1 GiB |
| **Before compute buffers** | **~23.2 GiB** | **~27.6 GiB** |

Measured GTT with server, buffers and MTP drafter at 262,144: **28.8 GiB**.
The 1M override adds ~4.4 GiB (q8_0) or ~11.7 GiB (f16, ~39 GiB total), still
inside the ~120 GiB pool. Q8_0 weights add ~16 GiB; Q6_K ~8 GiB.

## Layout

```
gigachat4-37b-a4b/
├── runtime/vulkan/          built by scripts/get_runtime.sh (PR #32767)
├── models/GigaChat4-37B-A4B-GGUF/GigaChat4-37B-A4B-Q4_K_M/
├── scripts/
│   ├── get_runtime.sh       clone/build Vulkan runtime
│   ├── download_model.sh    resumable parallel chunk download (Q4_K_M default)
│   ├── hf_parallel.py       chunk helper
│   ├── run.sh               foreground server (8086)
│   ├── start.sh / stop.sh   daemon + health wait
│   ├── status.sh            health, model, process, GTT
│   ├── test_api.sh          chat + reasoning + tool call
│   ├── decode_speed.sh      decode t/s + MTP acceptance
│   ├── test_1m.sh           long-context needle test
│   └── bench.sh             llama-bench at selected depths
├── logs/
└── opencode.jsonc           OpenCode provider "gigachat4-local"
```

## Setup

```bash
cd llm_set/gigachat4-37b-a4b
# prerequisites once: sudo apt install git cmake build-essential libvulkan-dev glslc
./scripts/get_runtime.sh                 # build PR #32767 + Vulkan
./scripts/download_model.sh              # Q4_K_M, ~23.25 GB, resumable
./scripts/start.sh                       # detached, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
PROMPT_TOKENS=250000 ./scripts/test_1m.sh
```

`models/`, `runtime/vulkan/`, `logs/` and `.scratch/` are git-ignored. Downloads
resume from `*.gguf.parts/`. Quality/rollback profile:
`QUANT=Q8_0 ./scripts/download_model.sh && QUANT=Q8_0 ./scripts/start.sh`.

## Server flags

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `--load-mode mmap --no-host --no-repack --fit off` | stream GGUF; keep requested context |
| `-fa on` | flash attention |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV including DSA indexer keys |
| `-c <ctx> -b 8192 -ub 1024` | served window from `.ctx`; ubatch 2048 trips watchdog at depth |
| `-t 8` | slightly faster than 16 threads, leaves CPU headroom |
| `--parallel 1` | one agent owns the window |
| `--jinja --reasoning-format deepseek` | template + `reasoning_content` |
| `--chat-template-kwargs '{"reasoning":false}'` | instant mode default (`REASONING=true` for thinking) |
| `--spec-type draft-mtp --spec-draft-n-max 3` | built-in recurrent MTP |
| `--cache-ram 0` | avoids hybrid GDN+DSA save abort |
| `--temp 1.0 --top-p 0.95` | model-card sampling |

Tunables: `CTX`, `PORT`, `QUANT`, `MODEL`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `MTP`, `MTP_NMAX`, `MTP_PMIN`, `CACHE_REUSE`,
`CACHE_RAM`, `REASONING`; `.ctx` is handled by `op_ctx.py`.

## Measured speed (Q4_K_M, q8_0 KV, gfx1151)

Server decode, 300 tokens, instant mode, 3 runs (2026-12-12):

| Test | Q4_K_M MTP-3 |
|---|---:|
| code | **80.3 t/s** |
| prose | **59.3 t/s** |
| agentic edit | **95.8 t/s** |

llama-bench `tg128` (no MTP): depth 0 / 4K / 16K / 32K / 64K =
55.9 / 47.5 / 30.2 / 25.5 / 16.3 t/s (Q8_0: 42.1 / 36.6 / 25.2 / 22.4 / 15.0;
Q4_K_M gain +33%/+30%/+20%/+14%/+9%). Prefill is quant-independent: ~1,160 t/s
at depth 0, ~630 (4K), ~250 (16K), ~141 (32K), ~78 (64K).

KV type A/B (`llama-bench -p 512 -n 128 -d 65536`, 2026-12-13):

| KV | pp512 @ 64K | tg128 @ 64K | vs q8_0 |
|---|---:|---:|---|
| q8_0 | 79.2 | 16.2 | — |
| **f16** | **100.4** | 15.7 | **+27% prefill** |
| q4_0 | 80.1 | 14.2 | +1% prefill, −12% decode |

At `-d 131072` llama-bench trips the compute-ring watchdog even with ubatch
1024; server-path 128K prefill completed at 72.9 t/s (29 min, needle PASS).

Parameter sweeps at 256K (code / prose / agentic): n-max 2, 16t =
77.4/63.4/86.4; n-max 3, 16t = 79.7/57.4/95.5; n-max 4, 16t =
78.4/50.3/103.7; **n-max 3, 8t = 80.3/59.3/95.8**. Deeper drafting helps
repeated edits but hurts prose; `REASONING=false` avoids thinking tokens.

## Long-context test

`scripts/test_1m.sh` builds a `/tokenize`-counted prompt, places a passphrase
near the middle, and reports prefill/TTFT/decode and whether it survived.

```bash
PROMPT_TOKENS=250000 ./scripts/test_1m.sh
CTX=1048576 ./scripts/start.sh && ./scripts/test_1m.sh
PORT=8086 PROMPT_TOKENS=250000 MAXTOK=64 ./scripts/test_1m.sh
```

Cold prefill takes many minutes at depth; stop other stacks if allocation fails
and keep `QUANT=Q8_0` headroom in mind at 1M.

## OpenCode / Pi

Provider `gigachat4-local`, model `gigachat4-37b-a4b`, at
`http://127.0.0.1:8086/v1`; OpenCode/Pi context is synced from `.ctx` by
`op_ctx sync`.

```bash
opencode run -m gigachat4-local/gigachat4-37b-a4b "write a bash function that ..."
```

Force instant mode per request with
`{"chat_template_kwargs":{"reasoning":false}}`. `control.py` lists it as model
8 on port 8086.

## Troubleshooting

* **Unknown architecture/pre-tokenizer** — runtime predates the model; run
  `./scripts/get_runtime.sh`.
* **Missing cmake/glslc/Vulkan headers** — install prerequisites from Setup.
* **`vk::DeviceLostError`/ring timeout at depth** — keep `UBATCH=1024`.
* **OOM/slow first token at 1M** — stop other stacks; 1M adds ~4.4 GiB KV,
  Q8_0 at 1M is tightest (~44 GiB + buffers).
* **No tool calls** — `--jinja` required and client must send `tools`.
* **Missing reasoning content** — request must allow reasoning; instant mode
  returns an empty think block by design.
* **Port in use** — `PORT=8090 ./scripts/start.sh` (or another free port).
* **Abort in `prompt_save`/`state_seq_get_data`** — hybrid GDN+DSA RAM cache
  abort; keep `--cache-ram 0`.
* **Slow agent sessions (~7 t/s at 128K)** — depth alone explains it: solo
  decode 75.5 shallow → 31.6 at 16K → 7.46 at 128K (cold prefill 29 min, needle
  PASS). A co-resident Inkling halved shallow decode (75→35 t/s) on the shared
  bus. Compact/restart long transcripts before ~100K, run one generating stack,
  keep instant mode and the warm slot.
