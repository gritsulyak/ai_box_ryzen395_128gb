# Qwen3.8-Flash-Next on halogen (ROCm)

[halogen-flash-server](https://github.com/peonist-ai/halogen-flash-server) is
a closed-source container engine for **Qwen3.8-Flash-Next on gfx1151**.
Vendor claims: ~100 tok/s code, ~1,980 tok/s 8k prefill, ~1.2 s first token on
30–96k agent turns (image 0.20.7 defaults, 128 GB box). This folder holds only
deployment config; it serves the **same weights** as
`../qwen3.8-flash-next/` on a different engine.

## What runs here

| | |
|---|---|
| Model | Qwen3.8-Flash-Next, MoE `qwen4exp`, 6B active + n-gram table |
| Checkpoint | `MODE=gguf` (default): shared `../qwen3.8-flash-next/models/.../UD-Q4_K_XL`; `MODE=hgn`: halogen's own checkpoint in `./models` |
| Served id | `halogen-qwen3.8-flash-next` |
| Engine / container | `halogen-flash-server` ROCm / `qwen3.8-flash-next-halogen` |
| Client | `halogen-local/halogen-qwen3.8-flash-next` → `http://127.0.0.1:8731/v1` |

Host status: gfx1151 with `/dev/kfd` + `/dev/dri/renderD128`, kernel SVM,
rootless podman 5.7 + passt, memlock hard limit `unlimited`, shared weights
available, draft head + tokenizer in `./models`. Memory use is ~97 GiB so
`STOP_OTHERS=1` stops the llama.cpp stacks on 8080–8083 first.

### Memlock and swappiness

`HALOGEN_WEIGHTS_LOCK` is off by default: the engine's startup line claims
weights are locked, but `Locked: 0 kB` shows they are reclaimable. Under a 32k
cold prefill the kernel swapped 3.9 GB and spent 219 s in reclaim/compaction.
Two host settings help:

* `/etc/security/limits.d/99-halogen-memlock.conf`: `rtg soft/hard memlock
  unlimited` (needed for `HALOGEN_WEIGHTS_LOCK=1`; takes effect next login;
  `start.sh` warns if not unlimited).
* `/etc/sysctl.d/99-llm-memory.conf`: `vm.swappiness=1` so cache is dropped
  instead of swapping weights.

Keep `HALOGEN_WEIGHTS_LOCK` unset: pinning 80 GiB on a 122 GB box leaves little
page cache for the 26.8 GiB lookup table.

## Run

```bash
cd llm_set/qwen3.8-flash-next-halogen
STOP_OTHERS=1 ./scripts/start.sh   # stops 8080-8083, waits for health
./scripts/status.sh                # health, model id, cache keys, memory
./scripts/test_api.sh              # chat + tool call
./scripts/bench.sh                 # 8k/32k cold+warm prefill, decode, MTP
./scripts/stop.sh
```

First start reads ~68 GB and repacks the GGUF (minutes); later starts ~16 s.
Health is loopback-only on **http://127.0.0.1:8731**.

### Checkpoint modes

| Mode | Uses | Cost | Vendor agent-turn decode |
|---|---|---|---|
| `MODE=gguf` (default) | shared `UD-Q4_K_XL` repacked in RAM | 1.5 GiB draft head + tokenizer (in `./models`) | 42–45 tok/s |
| `MODE=hgn` | engine's own checkpoint | **≈118 GiB** download into `./models` | 55–57 tok/s |

GGUF mode needs `qwen38-flash-next-mtp.hgn` (1.5 GiB) beside the checkpoint plus
a flat tokenizer directory; both live in `./models`, keeping the shared GGUF
folder read-only. `MODE=hgn` is ~22% faster on agent turns, ~28% on serial
decode. Switch with `MODE=hgn ./scripts/start.sh`.

## Sizing on a 122 GB box

Upstream fit math: default checkpoint weights ~62 GiB, w4b 68, K-quant
UD-Q4_K_XL **78–80 GiB**; the 47.7 GiB lookup table streams through page cache
and is never held in RAM. The Quickstart's `MAX_TOK=32768` is refused on a
122 GB box with the K-quant (upstream issue #80). Smallest full-context recipe:

| Setting | Value | Why |
|---|---|---|
| `HALOGEN_KV_POOL_POSITIONS` | `.ctx` / `262144` | one full-context conversation (~7.2 GiB host side) |
| `HALOGEN_KV_SLOTS` | `1` | issue #172: overlapping requests on K-quant GGUF can return empty replies |
| `HALOGEN_MAX_TOK` | `8192` | 16384 stalled 32k cold prefill in compaction |
| `HALOGEN_CACHE_DIR` | `/models/cache` | prompt cache survives restarts (~27 KiB/tok, 64 GiB bound) |
| `HALOGEN_CTX` | `.ctx` / `262144` | model context; raise only with `HALOGEN_ROPE_YARN` |

Total: **97.1 GiB measured** (79.6 weights + 7.2 KV + 10.3 working), ~16 GiB
left. Raise `HALOGEN_KV_SLOTS` to 2 only with `UD-IQ4_XS`/`hgn`, where #172
does not apply. `op_ctx set halogen 128K` changes `.ctx`; `start.sh` uses it
for both `HALOGEN_KV_POOL_POSITIONS` and `HALOGEN_CTX`.

### Measured (2026-12-05, GGUF, MAX_TOK=8192, 262144 pool)

| Workload | Prefill | TTFT | Decode | MTP accepted |
|---|---:|---:|---:|---:|
| 8,148-tok code, cold | **1153 tok/s** | 7.1 s | 50.7 tok/s | 90.8% |
| 8,148-tok, repeated | 0 (100% cache) | **0.01 s** | 51.3 tok/s | 90.8% |
| 32,718-tok code, cold | **1152 tok/s** | 28.4 s | 53.4 tok/s | 95.5% |
| 32,718-tok, repeated | 0 (100% cache) | **0.01 s** | 51.8 tok/s | 95.5% |
| 1,029-tok prompt, 600-tok answer | 501 tok/s | 2.1 s | 47.6 tok/s | 79.8% |

At `MAX_TOK=16384` the 32k cold prompt took 219 s (149 tok/s) from reclaim;
8192 takes 28.4 s. Prompt caching is exact: repeated prefixes cost 0.01 s and
zero prefill tokens. If cold prefill still feels slow, `MODE=hgn` frees ~16 GiB
of weights for the lookup table (needs ~118 GiB download).

### Knobs

* `HALOGEN_REASONING_EFFORT=minimal|low|medium|high|xhigh` — vendor default
  `xhigh`; lower for faster agent turns. `HALOGEN_ENABLE_THINKING=0` turns
  thinking off when the request does not ask.
* `HALOGEN_MAX_THINKING_TOKENS=4096` — cap the think block.
* `HALOGEN_KV8=1` — int8 KV (~4 GiB instead of ~8 GiB); <2% decode cost,
  answers stop being byte-identical.
* `HALOGEN_GGUF_CACHE=/models/gguf-cache` — reuse ~70 GiB repack (1.4 s restart
  vs 16 s; needs disk space).
* `HALOGEN_WEIGHTS_LOCK=1` — opt-in mlock (requires memlock fix).
* `HALOGEN_API_KEY=...` — API is loopback-only and unauthenticated by default.

## OpenCode / Pi

Provider **`halogen-local`**, model `halogen-qwen3.8-flash-next` at
`http://127.0.0.1:8731/v1`; OpenCode and Pi contexts follow `.ctx` via
`op_ctx.py`.

```bash
opencode run -m halogen-local/halogen-qwen3.8-flash-next "fix the tests in this repo"
```

Use it as a provider, not `opencode attach`. `/v1/models` reports the id.
Other local providers use their own ports (`qwen-local` 8080, `ornith-local`
8081, `qwen27-local` 8082, `qwen4-local` 8083, and so on).

## Files

```
qwen3.8-flash-next-halogen/
├── docker-compose.yml      same topology for compose
├── opencode.jsonc          provider "halogen-local"
├── models/                 draft head + tokenizer + cache (≈118 GiB if hgn)
├── logs/
└── scripts/                start/stop/status/bench/test_api
```

Vendor numbers are above; compare with the Vulkan stack in `../COMPARISON.md`
(47.8 t/s code with MTP, 750–775 t/s prefill).
