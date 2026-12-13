# Ornith-1.5-122B — local Vulkan/llama.cpp solution

Fastest practical local setup for **Ornith-1.5-122B (Q4_K_M)** on this machine
(AMD Strix Halo / Ryzen AI MAX+ 395, gfx1151, 128 GB unified memory).

Everything is self-contained in this folder: runtime, model files, scripts,
OpenCode provider config. No root, no ROCm, no Docker.

---

## Hardware / constraints found

| Item | Value |
|---|---|
| OS | Ubuntu 26.04, kernel 7.0.0-43 |
| RAM | ~122 GiB usable unified memory |
| GPU memory | ~120 GiB GTT (shared with CPU) |
| GPU API | Vulkan / Mesa RADV (gfx1151) |
| ROCm runtime | not installed, no sudo |
| cmake / git | not installed |
| Disk free | ~3.4 TB |

Because ROCm and build tools are absent, the solution uses a **prebuilt
portable llama.cpp Vulkan bundle** (`strix-halo-llamacpp` v0.8.0) with its own
bundled Mesa RADV, so no system packages are touched.

---

## The model

* Repo: `ornith-ai/Ornith-1.5-122B-GGUF`
* File: `Ornith-1.5-122B-Q4_K_M.gguf` (~75.8 GB)
* Optional vision projector: `mmproj-Ornith-1.5-122B-BF16.gguf` (~0.9 GB)
* Architecture: `qwen35moe`, 49 blocks, 256 experts / 8 active, hidden 3072,
  32 heads / 2 KV heads, native context 262144.
* Linear-attention layers every 4th layer keep the KV cache small, so the full
  262144 context is cheap.

It is a **reasoning model** (emits `<think>…</think>` before the answer). The
server is started with a reasoning parser so the chain of thought comes back in
`reasoning_content` instead of polluting the answer text.

Recommended sampling (from the model card): `temperature=1.0`, `top_p=0.95`,
`top_k=20`, `min_p=0.0`; general chat uses `presence_penalty=1.5`, coding uses
`0.0` (server default here is `0.0`).

---

## Layout

```
ornith-1.5-122b/
├── runtime/vulkan/          llama.cpp bundle (llama-server, llama-bench, libs)
├── models/Ornith-1.5-122B-GGUF/
│   ├── Ornith-1.5-122B-Q4_K_M.gguf
│   └── mmproj-Ornith-1.5-122B-BF16.gguf
├── scripts/
│   ├── download_model.sh    resumable wget, token from ~/.bashrc
│   ├── run.sh               foreground server (port 8081)
│   ├── start.sh / stop.sh   background daemon + health wait
│   ├── status.sh            PID, health, memory, GPU
│   ├── test_api.sh          chat + reasoning + tool-call smoke test
│   ├── decode_speed.sh      API decode t/s + MTP acceptance (server stays up)
│   └── bench.sh             llama-bench prompt/decode at several depths
├── logs/                    server + download logs
├── config/                  spare templates
└── opencode.jsonc           OpenCode provider "ornith-local"
```

---

## Setup

```bash
cd llm_set/ornith-1.5-122b

# 1. model (~76.7 GB, resumable; token read from ~/.bashrc, never in `ps`)
./scripts/download_model.sh

# 2. launch
./scripts/start.sh          # background, waits for /health
# or foreground:
./scripts/run.sh

# 3. verify
./scripts/test_api.sh
./scripts/status.sh
```

`start.sh` waits for `http://127.0.0.1:8081/health`; `stop.sh` shuts it down
cleanly.

---

## Server flags (why)

| Flag | Reason |
|---|---|
| `-ngl 999` | offload every layer to the iGPU |
| `--n-cpu-moe 0` | keep all MoE experts on the GPU (default split would be slower) |
| `-fa on` | flash attention |
| `--load-mode mmap` | stream tensors from the GGUF instead of a second full copy |
| `--no-repack` | repacking is pointless when weights live in VRAM |
| `--fit off` | keep the requested 262144 context instead of auto-shrinking it |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache; tiny here because of linear attention |
| `--parallel 1` | required by this runtime for correct long-context behaviour |
| `-b 2048 -ub 1024` | prompt-processing batch / micro-batch |
| `-t 16 -tb 32 --cpu-strict 1` | CPU threads for any host-side work |
| `--jinja --reasoning-format deepseek` | template tools + split `<think>` into `reasoning_content` |
| `--metrics` | expose `/metrics` for monitoring |

Tunables (env vars): `CTX`, `KV_TYPE`, `PORT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `VISION=1`, `MTP=0`, `MTP_NMAX`,
`MTP_PMIN`, `MTP_VOCAB`, `MTP_NGRAM=0`.

The launcher keeps q8_0 KV at every depth, including 512K+; there is no
measured KV-type data for this stack, so it does not auto-downgrade. Set
`KV_TYPE=q4_0` explicitly if cache size/bandwidth matters more than quality.

`./scripts/decode_speed.sh` times the running server on three prompt classes
(code / prose / agentic edit) and prints the draft acceptance for each request,
so MTP changes can be A/B-tested without touching the benchmark scripts.

Memory rule of thumb with this model: ~76 GB weights + ~3.2 GB KV at 262144 +
compute buffers ≈ 82–88 GB of GTT, leaving headroom on a 120 GB pool.

### Vision

```bash
VISION=1 ./scripts/start.sh
```

### MTP (speculative decoding)

The GGUF **embeds an MTP/nextn draft head** (`blk.48.nextn.eh_proj/enorm/hnorm/
shared_head_norm`, checkpoint name `Qwen3.5-122B-A10B-ck2100-v1014-MTP1740`), so no
sidecar file is needed: `--spec-type draft-mtp` builds the draft from the target
itself. **`MTP=1` is the default.** Without it the loader just prints
`model has unused tensor blk.48.nextn.* -- ignoring` and decodes one token at a time.

Measured on this machine (greedy, Vulkan, `-c 32768`, single request at a time):

| Config | code (t/s) | prose (t/s) | agentic edit (t/s) |
|---|---|---|---|
| `MTP=0` | 31.6 | 31.4 | — |
| `draft-mtp`, n-max 3 (upstream default) | 36.4 | 33.2 | — |
| **`draft-mtp,ngram-mod`, n-max 2, vocab 65536 (default)** | **40.6** | **36.9** | **42.5** |
| `draft-mtp`, n-max 8, p-min 0.8 | 36.8 | 34.4 | 39.5 |

Why these settings, on this hardware:

* Decode is **memory-bandwidth bound** (~8 GB of active expert weights per token on
  the 256-bit LPDDR5X bus), so verifying 2–3 drafted tokens costs barely more than
  decoding one. MTP is therefore the main decode lever, not a nicety.
* Ornith's head accepts only **~55–75 %** of drafts (Qwen27's accepts ~90 %), so short
  drafts win. Long drafts pay for a bigger verify batch **plus** this fork's
  per-rejection context-checkpoint restore, which is why n-max 4/8 measure slower even
  at 90 % acceptance.
* `--spec-draft-mtp-vocab 65536` cuts the 248320-row LM head the draft reads at every
  step down to a quarter. Worth ~2 t/s here, with identical acceptance; verification
  still runs over the full vocabulary, so output is unchanged.
* `ngram-mod` adds long drafts copied out of the context (file contents, repeated
  code). It is free when nothing matches and is the big win on edit-heavy agent
  sessions; disable with `MTP_NGRAM=0`.

```bash
./scripts/start.sh                                  # MTP on, tuned defaults
MTP=0 ./scripts/start.sh                            # A/B: no speculation
MTP_NMAX=4 MTP_PMIN=0.6 ./scripts/start.sh          # experiment
./scripts/decode_speed.sh                           # measure + acceptance
```

If the log shows no `creating MTP draft context against the target model` line, MTP
is not active; if `draft acceptance` stays under ~0.4, lower `MTP_NMAX` or set `MTP=0`.

---

## OpenCode

`opencode.jsonc` registers the provider `ornith-local` with model
`ornith-1.5-122b` at `http://127.0.0.1:8081/v1`, 262144 context, and
`reasoning_content` mapped as the reasoning field.

Use it from this folder:

```bash
cd llm_set/ornith-1.5-122b
opencode                 # picks up ./opencode.jsonc
# or one-shot:
opencode run -m ornith-local/ornith-1.5-122b "write a bash function that ..."
```

Alternatively merge the `providers` block into `~/.config/opencode/opencode.json`
to use it from any directory.

---

## Benchmarks

**API decode is measured** — see the table in §MTP: **31.5 t/s without speculation,
40–42 t/s with the default MTP settings** (greedy, short prompts, `-c 32768`).
Long-context `llama-bench` numbers have not been run; `scripts/bench.sh` fills in the
table below (stop the server first, it needs the whole memory pool):

```bash
./scripts/download_model.sh && ./scripts/start.sh
./scripts/bench.sh
```

| Test | pp512 (t/s) | tg128 (t/s) |
|---|---|---|
| depth 0 | — | — |
| depth 16384 | — | — |
| depth 65536 | — | — |

Reference expectation for a 122B Q4_K_M MoE with ~10–15B active parameters on
unified-memory Vulkan hardware is roughly **25–35 tok/s decode**; measured here it is
**31.5 t/s plain and 40–42 t/s with MTP**, i.e. above that range once the embedded
draft head is used.

---

## Troubleshooting

* **Decode feels slow (~30 t/s)** — check `logs/llama-server.log` for
  `creating MTP draft context against the target model`. Without that line the server
  is decoding one token per step; restart with `MTP=1` (the default) and confirm
  `draft acceptance` lines appear after each request.
* **`model has unused tensor blk.48.nextn.*`** — informational when MTP is off; it
  means the draft head is present but unused.

* **`model missing`** — run `./scripts/download_model.sh`; it resumes with `-c`.
* **OOM / very slow first token** — lower `CTX` (e.g. `CTX=131072`) or raise
  `--n-cpu-moe` slightly via `NCMOE=4..8` to spill a few experts to CPU.
* **Reasoning text appears in the answer** — ensure the launch line contains
  `--reasoning-format deepseek` and the template emits `<think>` tags.
* **Tool calls not emitted** — `--jinja` must be on and the client must send a
  `tools` array; `test_api.sh` verifies both.
* **Port already used** — `PORT=8083 ./scripts/start.sh`.
