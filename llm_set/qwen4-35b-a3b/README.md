# Qwen4-35B-A3B — Gufo/ROCm with Vulkan/llama.cpp fallback

Fast coding model on AMD Strix Halo / Ryzen AI MAX+ 395 (gfx1151, 128 GB
unified memory): **35B MoE with 3B active**, hybrid linear/sparse attention,
**embedded MTP draft head**. Apache 2.0.

**Default engine:** Gufo v0.40.0 (ROCm) in rootless Podman, reading the
UD-Q4_K_XL shards read-only. It is faster than the Vulkan fallback and has a
coding-agent prefix cache. `ENGINE=llama` selects upstream llama.cpp b13004.

## Model

* Repo: `unsloth/Qwen4-35B-A3B-GGUF` (base `Qwen/Qwen4-35B-A3B`)
* Default quant: **UD-Q4_K_XL**, 2 shards (~36.2 GB): shard 1 MoE weights
  (24.72 GB), shard 2 **engram n-gram table** (IQ4_NL, 11.52 GB, required)
* Optional vision projector: `mmproj-F16.gguf` (~0.9 GB)
* Architecture: `qwen4exp`, 40 layers + 1 MTP layer, hidden 2048, 256 experts
  / 8 routed + 1 shared, 20.5B-value n-gram table; attention is 10 ×
  (3 × Gated-DeltaNet → Qwen Sparse Attention), native context 1M
* Reasoning model (`<think>` → `reasoning_content`); sampling: temp 1.0,
  top-p 0.95, top-k 20, min-p 0.0, presence-penalty 0.0

Only ~3B params are read per token (vs ~10B Ornith, 27B Qwen27); the n-gram
table is gathered 16 random rows/token from host RAM.

## Engines

**Gufo v0.40.0 / ROCm 10.1** (default): image `gufo-runtime:0.40.0`, reads both
GGUF shards directly, converts the embedded Q5_K MTP block to Q8_0 in memory,
exposes tools and `reasoning_content`, and reuses exact prompt prefixes with an
optional disk cache (`CACHE_DISK`). Host has `/dev/kfd`, `/dev/dri`, 120 GiB
GTT, unlimited memlock; `gufo diagnose` passes. NPU is unused.

**Vulkan fallback (llama.cpp b13004, `a105b1924`)**: supports the `qwen4`
pre-tokenizer, `qwen4exp` layout, engraph shard and embedded MTP. The old
v0.8.0 fork payload is kept at `runtime/vulkan/bin.v0.8.0-fork/` for reference;
`run.sh` passes `--spec-draft-mtp-vocab` only if the binary supports it.

## Layout

```
qwen4-35b-a3b/
├── runtime/vulkan/          upstream b13004 (old fork under bin.v0.8.0-fork/)
├── models/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL/
│   ├── …-00001-of-00002.gguf   # MoE weights
│   ├── …-00002-of-00002.gguf   # engram table (mandatory)
│   └── mmproj-F16.gguf
├── scripts/
│   ├── download_model.sh    resumable wget
│   ├── run_gufo.sh          default server (8083)
│   ├── run.sh               fallback server
│   ├── start.sh / stop.sh   ENGINE=gufo|llama
│   ├── status.sh / test_api.sh / decode_speed.sh / bench.sh
│   └── test_longctx.py      700k-token repo bug-fix test
├── logs/
└── opencode.jsonc           provider "qwen4-local"
```

## Setup

```bash
cd llm_set/qwen4-35b-a3b
./scripts/download_model.sh     # ~37 GB, resumable
./scripts/start.sh              # Gufo, waits for /health on 8083
./scripts/test_api.sh
./scripts/decode_speed.sh
./scripts/stop.sh && ENGINE=llama ./scripts/start.sh   # fallback
./scripts/stop.sh && ./scripts/start.sh                 # back to Gufo
```

## Flags

Gufo defaults: `--speculative mtp`, `--sessions 1 --context <ctx>`,
`--reasoning-effort high --preserve-thinking on`, automatic prompt cache,
read-only `/models`. Tunables in `run_gufo.sh`: `IMAGE`, `CTX`, `SESSIONS`,
`PORT`, `QUANT`, `ALIAS`, `MTP=0`, `REASONING_EFFORT`, `REASONING_BUDGET`,
`PRESERVE_THINKING`, `CACHE_RAM_BYTES`, `CACHE_DISK`, `CACHE_DISK_BYTES`,
`VISION=1`, `CONTAINER_NAME`.

Fallback key flags: `-ngl 999 --n-cpu-moe 0`; `--load-mode mmap --no-host
--no-repack --fit off` plus `-ot per_layer_token_embd.weight=CPU` (keep the
11.5 GB n-gram table in RAM); `-fa on -ctk q8_0 -ctv q8_0`; `-b 8192 -ub 2048`
(auto 1024 at `CTX >= 524288` for the watchdog); `--cache-reuse 256`
(unsupported on this hybrid context, runtime disables it); `--parallel 1`;
`--jinja --reasoning-format deepseek`; `--spec-type draft-mtp,ngram-mod`.
Fallback tunables: `CTX`, `PORT`, `QUANT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `TEMPLATE`, `VISION=1`, `CACHE_REUSE`,
`MTP=0`, `MTP_NMAX`, `MTP_PMIN`, `MTP_VOCAB`, `MTP_NGRAM=0`,
`REASONING_EFFORT`, `REASONING_BUDGET`. `.ctx` is managed by `op_ctx.py`.

MTP is built into every quant; `MTP=1` default. The fork-only
`--spec-draft-mtp-vocab 65536` limits draft logits to 64k ids (verification
stays full-vocab; quality unchanged), passed only when supported. Use
`REASONING_EFFORT=low` or `REASONING_BUDGET=8192` for faster turns.
`QUANT=UD-Q6_K_XL` (52.2 GB) is available for higher quality with
`ENGINE=llama`.

## OpenCode / Pi

Provider `qwen4-local`, model `qwen4-35b-a3b` at
`http://127.0.0.1:8083/v1`; OpenCode and Pi contexts follow `.ctx` via
`op_ctx.py`.

```bash
opencode run -m qwen4-local/qwen4-35b-a3b "write a bash function that ..."
```

`control.py` lists it as model 4 on port 8083.

## Benchmarks

Measured 2026-12-05 on the same UD-Q4_K_XL shards, embedded MTP, 250 tokens:

| Workload | llama.cpp/Vulkan | Gufo/ROCm | Change |
|---|---:|---:|---:|
| code | 70.15 t/s | 98.72 t/s | +41% |
| prose | 55.15 t/s | 87.04 t/s | +58% |
| repetitive agentic edit | 78.15 t/s | 125.58 t/s | +61% |
| 2,054-token prompt | 1,171.4 t/s | 3,038.1 t/s | 2.59× |
| decode after prompt | 60.57 t/s | 91.99 t/s | +52% |

Follow-up prompt reused 2,070 cached tokens on Gufo (93.43 t/s). `test_api.sh`
passes chat, reasoning split and tool calls; Gufo v0.40.0 is new, so keep the
fallback available for regressions.

### Long context: 700k-token repo test (Vulkan b13004, 2026-12-13)

`ENGINE=llama CTX=1048576 UBATCH=1024`, q8_0 KV, MTP + ngram-mod, one slot.
`test_longctx.py` builds a 694,385-token corpus from 135 repo files, plants a
bug in `games_check/mines_check/qwen27_opencode/game.js` line 100 at ~125k
depth, and asks for the fix.

| Prompt range | Prefill | Decode (MTP) |
|---|---:|---:|
| 0 → 130k cold | 775.7 t/s | 40–43 t/s |
| 130k → 350k | 468.9 t/s | 31.5–33.6 t/s |
| 354k → 695k | 302.8 t/s | 30.3 t/s |

LCP prefix reuse restored 353,902 tokens for free; `--cache-reuse` hole-skipping
disables itself. Full task at ~695k: TTFT 18.7 min (340,490 new tokens), 7,741
generated tokens at 30.3 t/s (23 min total), MTP acceptance 47.6%, exact
file/line/fix answer (**PASS**). Memory at 1M ~53 GB GTT; engram table stays in
host RAM. Reasoning defaults to high (~4 min); use `#fast` for short turns.
Keep `UBATCH=1024` at 512K+.

## Troubleshooting

* **`engram table shard missing`** — rerun `scripts/download_model.sh`.
* **Slow decode / Gufo regression** — check MTP acceptance in
  `logs/gufo-server.log`; `MTP=0` disables speculation; fallback with
  `./scripts/stop.sh && ENGINE=llama ./scripts/start.sh`.
* **OOM / slow first token** — lower `CTX` (e.g. 131072) or use `UBATCH=1024`.
* **No tool calls** — keep `--jinja` and send `tools`.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
* **`unknown pre-tokenizer 'qwen4'` / `blk.40.hc_attn_down.weight not found`**
  — old v0.8.0 fork payload; restore `runtime/vulkan/bin/` (b13004).
