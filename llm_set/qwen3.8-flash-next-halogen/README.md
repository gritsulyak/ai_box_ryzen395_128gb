# Qwen3.8-Flash-Next on halogen (ROCm) — deployment for this machine

[halogen-flash-server](https://github.com/peonist-ai/halogen-flash-server) is a
single-purpose inference engine for **Qwen3.8-Flash-Next on gfx1151** (this exact
GPU), shipped as a container image. It is the fastest published way to serve that
model on Strix Halo: the vendor reports ~100 tok/s writing code, ~1,980 tok/s
prefill at 8k and a ~1.2 s first token on agent turns at 30–96k context
(image 0.20.7 defaults, 128 GB box). The engine itself is **closed source** and
covered by Peonist's license; this folder only holds deployment config.

## What runs here

| | |
|---|---|
| Model | **Qwen3.8-Flash-Next** — MoE `qwen4exp`, 6B active + n-gram table |
| Checkpoint | `MODE=gguf` (default): the shared `../qwen3.8-flash-next/models/Qwen3.8-Flash-Next-GGUF/UD-Q4_K_XL` GGUF<br>`MODE=hgn`: halogen's own checkpoint in `./models` |
| Served model id | `halogen-qwen3.8-flash-next` |
| Engine / container | `halogen-flash-server` (ROCm, gfx1151), container `qwen3.8-flash-next-halogen` |
| OpenCode | `halogen-local/halogen-qwen3.8-flash-next` → `http://127.0.0.1:8731/v1` |
| Same model elsewhere | `../qwen3.8-flash-next/` serves it with llama.cpp/Vulkan on port 8080 |

This is **not a different model** from the `qwen3.8-flash-next` folder: it is the
same Qwen3.8-Flash-Next weights on a different engine.


## Status on this box

| Requirement | Here |
|---|---|
| GPU / driver | ✅ gfx1151, `/dev/kfd` + `/dev/dri/renderD128`, user in `render` |
| Kernel SVM | ✅ `CONFIG_HSA_AMD_SVM=y` (kernel 7.0.0-44) |
| UMA frame buffer (BIOS) | ✅ 512 MB VRAM total — already the minimum halogen wants |
| Rootless podman | ✅ podman 5.7.0 + passt installed, cgroup v2, subuid/subgid set |
| memlock hard limit | ✅ raised (see below); `ulimit -Hl` now says `unlimited` |
| Weights | ✅ reuses the local UD-Q4_K_XL GGUF; draft head + tokenizer are in `./models` |
| Memory | ⚠️ halogen holds ~97 GiB; `STOP_OTHERS=1` stops the llama.cpp stacks first |

### memlock and swappiness

`HALOGEN_WEIGHTS_LOCK` is **off by default**: the engine's startup line says
"weights locked", but `smaps_rollup` reports `Locked: 0 kB` and the cgroup
`unevictable 0` — the 79.6 GiB of weights stay reclaimable. On this box that
mattered: under a 32k cold prefill the kernel swapped 3.9 GB of them and spent
219 s in direct reclaim/compaction. Two host settings fix that behaviour:

* `/etc/security/limits.d/99-halogen-memlock.conf` sets `rtg soft/hard memlock
  unlimited` — needed for `HALOGEN_WEIGHTS_LOCK=1` (a rootless container cannot
  raise memlock above your hard limit; Ubuntu's 8 MiB default silently clamps
  `--ulimit memlock=-1:-1`). Takes effect at your next login; the current tree
  was raised with `prlimit` so it works now, and `start.sh` warns if it is not
  `unlimited`.
* `/etc/sysctl.d/99-llm-memory.conf` sets `vm.swappiness=1`, so the kernel drops
  page cache instead of swapping model weights. Applied for this session too.

We leave `HALOGEN_WEIGHTS_LOCK` unset: pinning 80 GiB on a 122 GB box leaves
almost no page cache for the 26.8 GiB lookup table. Trim `HALOGEN_MAX_TOK`
first (done: 8192 is the default) before considering the lock.

## Run

```bash
cd llm_set/qwen3.8-flash-next-halogen
STOP_OTHERS=1 ./scripts/start.sh   # stops llama.cpp on 8080-8083, waits for health
./scripts/status.sh                # health, model id, cache counters, memory
./scripts/test_api.sh              # chat + tool call
./scripts/bench.sh                 # 8k/32k cold+warm prefill, decode, MTP acceptance
./scripts/stop.sh
```

First start reads ~68 GB off disk and repacks the GGUF into the engine's layout
(minutes, not seconds); later starts are ~16 s. Health is on
**http://127.0.0.1:8731**, bound to loopback only.

### Two checkpoint modes

| Mode | What it uses | Cost | Decode (vendor, agent turns) |
|---|---|---|---|
| `MODE=gguf` (default) | your `UD-Q4_K_XL` GGUF, repacked losslessly in RAM | 1.5 GiB draft head + tokenizer (already in `./models`) | 42–45 tok/s |
| `MODE=hgn` | the engine's own checkpoint | **≈118 GiB** download into `./models` | 55–57 tok/s |

A GGUF carries no draft head the engine can run, so it needs the separate
`qwen38-flash-next-mtp.hgn` (1.5 GiB) **beside the checkpoint** plus a flat
tokenizer directory. Both live in `./models` here, so the shared Flash-Next
GGUF folder stays read-only and no download happens at start; if they go
missing, `start.sh` falls back to `HALOGEN_DOWNLOAD` with the GGUF volume
writable. The GGUF path keeps unsloth's file; the native checkpoint is ~22 %
faster on agent turns and ~28 % on serial decode. Switch with
`MODE=hgn ./scripts/start.sh`.

## Sizing on a 122 GB box

Upstream's fit math: the default checkpoint's weights are ~62 GiB, w4b 68, and
the K-quant `UD-Q4_K_XL` **78–80 GiB**; the 47.7 GiB lookup table is streamed
through the page cache and never held in RAM. The Quickstart's `MAX_TOK=32768`
is refused on a 122 GB box with the K-quant (lands 2 GiB under the 16 GiB floor,
upstream issue #80). This stack uses the smallest full-context recipe:

| Setting | Value | Why |
|---|---|---|
| `HALOGEN_KV_POOL_POSITIONS` | `262144` | one full-context conversation resident (~7.2 GiB host side) |
| `HALOGEN_KV_SLOTS` | `1` | **issue #172**: overlapping requests on K-quant GGUFs can return empty replies |
| `HALOGEN_MAX_TOK` | `8192` | measured best here: the 16384 arena stalled 32k cold prefill in kernel compaction |
| `HALOGEN_CACHE_DIR` | `/models/cache` | prompt cache survives restarts (~27 KiB/token, 64 GiB bound) |
| `HALOGEN_CTX` | *(default 262144)* | model's native context; raise only with `HALOGEN_ROPE_YARN` |

That lands at **97.1 GiB measured** (79.6 weights + 7.2 KV pool + 10.3 working
memory), ~16 GiB left for the desktop and page cache. Raise `HALOGEN_KV_SLOTS` to
2 only with an `UD-IQ4_XS`/`hgn` checkpoint, where #172 does not apply.

### Measured on this box (2026-12-05)

All figures from the engine's own counters (`scripts/bench.sh`), GGUF mode,
`MAX_TOK=8192`, 262144 pool, swappiness 1. Client clock for TTFT/wall.

| Workload | Prefill | TTFT | Decode | MTP accepted |
|---|---|---|---|---|
| 8,148-tok code prompt, cold | **1153 tok/s** | 7.1 s | 50.7 tok/s | 90.8 % |
| 8,148-tok prompt, repeated | 0 (100 % cache) | **0.01 s** | 51.3 tok/s | 90.8 % |
| 32,718-tok code prompt, cold | **1152 tok/s** | 28.4 s | 53.4 tok/s | 95.5 % |
| 32,718-tok prompt, repeated | 0 (100 % cache) | **0.01 s** | 51.8 tok/s | 95.5 % |
| 1,029-tok prompt, 600-tok answer | 501 tok/s | 2.1 s | 47.6 tok/s | 79.8 % |

**The prefill arena is the whole story on 122 GB.** With `HALOGEN_MAX_TOK=16384`
the same 32k cold prompt took **219 s (149 tok/s)**: the engine had 18.5 GiB
left, the kernel went into direct reclaim and compaction (`compact_stall +183`,
GPU queue evicted 190 s) because the trunk is *not* mlocked by default — the
process reports `Locked: 0 kB` unless `HALOGEN_WEIGHTS_LOCK=1`. Dropping the
arena to 8192 (10.3 GiB working) removed the stall: **32k in 28.4 s**.

Prompt caching is exact and cheap: a repeated prefix costs one 0.01 s TTFT and
no prefill tokens, so agentic turns after the first are fast even at 32k.

If long-context *cold* prefill still feels slow, the bigger lever is the native
checkpoint (`MODE=hgn`, 62 GiB of weights instead of 78–80), which frees ~16 GiB
for the 26.8 GiB lookup table; it needs a ~118 GiB download. Keeping
`vm.swappiness=1` (below) stops the kernel trading resident weights for swap.

### Speed / quality knobs (env for `start.sh`)

* `HALOGEN_REASONING_EFFORT=minimal|low|medium|high|xhigh` — vendor default is
  the template's `xhigh`; lower it for faster agent turns (OpenCode only sends an
  effort when a variant is picked). `HALOGEN_ENABLE_THINKING=0` turns thinking
  off for requests that do not ask.
* `HALOGEN_MAX_THINKING_TOKENS=4096` — bound the think block; the answer room is
  reserved automatically either way.
* `HALOGEN_KV8=1` — int8 KV cache, ~4 GiB instead of ~8 GiB at this pool;
  decode cost <2 %, but answers stop being byte-identical. Not needed here.
* `HALOGEN_GGUF_CACHE=/models/gguf-cache` — write the ~70 GiB repack once so a
  restart is 1.4 s instead of 16 s (needs room on the models volume).
* `HALOGEN_WEIGHTS_LOCK=1` — `mlock` the weights so a memory-hungry neighbour
  cannot make the kernel reclaim them (opt-in; requires the memlock fix above).
* `HALOGEN_API_KEY=...` — the API is unauthenticated by default; the port is
  loopback-only, so leave it unset for local OpenCode.

## OpenCode

Provider **`halogen-local`** is registered both here (`opencode.jsonc`) and in
`~/.config/opencode/opencode.json`, pointing at `http://127.0.0.1:8731/v1`:

```bash
opencode run -m halogen-local/halogen-qwen3.8-flash-next "fix the tests in this repo"
# or in the TUI: /models → Qwen3.8-Flash-Next · halogen ROCm
```

Use it as a **provider**, not `opencode attach` (that expects an OpenCode server,
which this is not). `/v1/models` reports the id; the other local providers stay
on their own ports (`qwen-local` 8080, `ornith-local` 8081, `qwen27-local` 8082,
`qwen4-local` 8083).

## Files

```
qwen3.8-flash-next-halogen/
├── docker-compose.yml      same topology for podman/docker compose
├── opencode.jsonc          provider "halogen-local" (also merged globally)
├── models/                 qwen38-flash-next-mtp.hgn + tokenizer/ + prompt cache
│                           (≈118 GiB if MODE=hgn)
├── logs/
└── scripts/
    ├── start.sh            podman/docker run, GGUF or hgn mode, health wait, sizing
    ├── stop.sh
    ├── status.sh           /health, /v1/models, /cache, memory
    ├── bench.sh            engine-counter bench: 8k/32k prefill, decode, MTP
    └── test_api.sh         chat + tool call + client-side tok/s
```

Numbers quoted above are the vendor's published measurements on the same SoC.
Run `scripts/test_api.sh` after the first start for this machine's figures and
compare them with the llama.cpp Vulkan stack in `../COMPARISON.md`
(47.8 t/s code decode with MTP, 750–775 t/s prefill).
