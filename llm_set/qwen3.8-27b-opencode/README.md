# Qwen3.8-27B + OpenCode LoRA — local Gufo/ROCm + Vulkan/llama.cpp

Fastest practical local setup for **Qwen3.8-27B with the OpenCode LoRA merged
in** on this machine (AMD Strix Halo / Ryzen AI MAX+ 395, gfx1151, 128 GB
unified memory). **Default engine: Gufo v0.40.0 (ROCm)** with its DFlash2
drafter; the bundled Vulkan/llama.cpp server remains as `ENGINE=llama`.
Defaults to **Q6_K** (22.43 GB) because dense 27B decode here is memory-bandwidth
bound; `Q8_0` (29.05 GB), `Q5_K_M` (19.54 GB) and `Q4_K_M` (16.81 GB) are one
`QUANT=` away.

Measured on this host, Gufo/DFlash2 is **1.4–1.7× faster than the tuned
llama.cpp MTP setup** (52.4 / 27.1 / 52.5 t/s vs 32.2 / 19.4 / 31.4 t/s).

---

## Hardware / constraints found

| Item | Value |
|---|---|
| OS | Ubuntu 26.04, kernel 7.0.0-43 |
| RAM | ~122 GiB usable unified memory |
| GPU memory | ~120 GiB GTT |
| GPU API | ROCm 10.1 in the Gufo image; Vulkan/RADV for the fallback |
| Container | rootless podman 5.7; `/dev/kfd` + `/dev/dri` passed through |
| cmake / git | not installed |
| Disk free | ~3.1 TB |

The Gufo image (`ghcr.io/gufo-org/toolboxes/gufo-runtime:0.40.0`) bundles the
ROCm runtime, gfx1151 kernels and the Qwen extension, so no host ROCm install
is needed. The Vulkan fallback reuses the prebuilt **strix-halo-llamacpp v0.8.0
Vulkan portable** bundle.

---

## The model

* Repo: `netprojects/Qwen3.8-27B-opencode-adapted-GGUF`
  (OpenCode LoRA already **merged** — no runtime adapter to load)
* Files: `Qwen3.8-27B-opencode-Q6_K.gguf` (~22.43 GB, default) or any other quant
  in the repo (`Q8_0` 29.05 GB, `Q5_K_M` 19.54 GB, `Q4_K_M` 16.81 GB, …).
  There is **no** Q6_K_XL / Q5_K_XL for this adapter; Q6_K is the closest.
* Optional vision projector: `mmproj-Qwen3.8-27B-opencode-F16.gguf` (~0.93 GB)
* Architecture: `qwen35` dense hybrid, 65 blocks, hidden 5120, 24 heads /
  4 KV heads, native context 262144.
* An **MTP head is embedded in every quant file**, so llama.cpp speculative
  decoding needs no extra draft file. Gufo v0.40.0 does not consume this head;
  it uses the separate **DFlash2** drafter instead.
* The adapter was trained with **thinking disabled** and tuned for OpenCode
  agentic coding; both engines start with thinking off.

Author sample results (from the adapter card, not measured here):

| Benchmark | Score |
|---|---|
| Verified | 86.0 % |
| Pro | 61.7 % |
| TB 2.1 | 73.0 % |
| Score (Verified / Pro) | 159.0 / 134.7 |

### Gufo-specific files

Gufo v0.40.0 accepts only Qwen3.8 chat templates whose SHA-256 is a pinned
revision. The adapter GGUF embeds an **older revision** of the same Qwen3.8
template (`af16f6…`), so Gufo refuses to load it:

```
Qwen3.8 GGUF chat template SHA-256 is not a recognized pinned version: af16f6…
```

`scripts/prepare_gufo_gguf.py` rewrites only the `tokenizer.chat_template`
metadata value to the current pinned Qwen3.8 template
(`config/chat_template.qwen38-pinned.jinja`, `12827f…`) and copies the tensor
data unchanged. The result is `Qwen3.8-27B-opencode-Q6_K.gufo.gguf`; **weights
are byte-identical** to the original, which stays untouched for the llama.cpp
fallback. Generate it once per quant:

```bash
./scripts/prepare_gufo_gguf.py Q6_K
```

The DFlash2 drafter is `Qwen3.8-27B-DFlash2-Q4_K_M.gguf` (1.14 GB, SHA-256
`1a25c5…`), from `z-lab/Qwen3.8-27B-DFlash2-GGUF`. It is shared by every target
quant and is now fetched by `download_model.sh`.

---

## Layout

```
qwen3.8-27b-opencode/
├── runtime/vulkan/          llama.cpp fallback bundle (llama-server, libs)
├── models/Qwen3.8-27B-opencode-adapted-GGUF/
│   ├── Qwen3.8-27B-opencode-Q6_K.gguf        # original; llama.cpp fallback
│   ├── Qwen3.8-27B-opencode-Q6_K.gufo.gguf   # pinned-template copy; Gufo target
│   ├── Qwen3.8-27B-DFlash2-Q4_K_M.gguf       # Gufo DFlash2 drafter
│   └── mmproj-Qwen3.8-27B-opencode-F16.gguf
├── scripts/
│   ├── download_model.sh    target + projector + DFlash2 drafter
│   ├── prepare_gufo_gguf.py pinned-template copy for Gufo
│   ├── run_gufo.sh          default Gufo server, foreground (port 8082)
│   ├── run.sh               fallback llama.cpp server, foreground
│   ├── start.sh / stop.sh   background daemon + health wait; ENGINE=gufo|llama
│   ├── status.sh            health, model, container/process, memory, GPU
│   ├── test_api.sh          chat + tool-call smoke test
│   ├── decode_speed.sh      API decode t/s + draft acceptance (server stays up)
│   ├── cache_bench.sh       cold vs warm prefill: proves the prompt cache works
│   └── bench.sh             llama-bench prompt/decode (fallback engine)
├── logs/                    server + download logs
├── config/chat_template.qwen38-pinned.jinja  pinned template used by Gufo
├── config/chat_template.jinja                optional llama.cpp template
└── opencode.jsonc           OpenCode provider "qwen27-local"
```

---

## Setup

```bash
cd llm_set/qwen3.8-27b-opencode

# 1. target, projector and DFlash2 drafter (~24 GB, resumable)
./scripts/download_model.sh

# 2. Gufo-compatible metadata copy (one-time per quant, ~22 GB rewrite)
./scripts/prepare_gufo_gguf.py Q6_K

# 3. launch (Gufo + DFlash2, thinking off)
./scripts/start.sh          # background, waits for /health
# or foreground:
./scripts/run_gufo.sh

# 4. verify
./scripts/test_api.sh
./scripts/status.sh
```

Fallback engine, same port and model alias:

```bash
ENGINE=llama ./scripts/start.sh
```

---

## Default engine: Gufo v0.40.0 / ROCm 10.1

`scripts/run_gufo.sh` runs the pinned image, mounts the model directory
read-only and exposes the same OpenAI-compatible API on port 8082. The GPU
devices are passed into the container; no NPU is used.

### Flags (why)

| Flag | Reason |
|---|---|
| `--model /models/…Q6_K.gufo.gguf` | target weights (pinned-template copy) |
| `--dflash-model …DFlash2-Q4_K_M.gguf` | 1.14 GB draft model for speculative decoding |
| `--speculative dflash2` | target verifies several drafted tokens per pass |
| `--context 65536` | agent working context; `CTX=262144` is the model native |
| `--sessions 1` | one agent at a time; raise only if memory allows |
| `--think off` | the adapter is trained without thinking |
| `--preserve-thinking on` | keep any prior reasoning in the transcript |
| `--reasoning-budget 4096` | cap thinking tokens when `THINKING=on` |
| `--temperature 0.8 --top-p 1.0` | training sampling of the adapter |
| `--cache-ram-bytes` (default auto) | prompt/continuation cache in host RAM; Gufo uses half of free RAM, max 32 GiB |
| read-only `/models` mount | the GGUF is never converted or modified |

Tunables: `QUANT`, `CTX`, `SESSIONS`, `PORT`, `ALIAS`, `DFLASH=0`,
`THINKING=on`, `REASONING_BUDGET`, `PRESERVE_THINKING`, `CACHE_RAM_BYTES`,
`CACHE_DISK`, `CACHE_DISK_BYTES`, `VISION=1`, `IMAGE`, `CONTAINER_NAME`.

### Measured (2026-12-06, this host)

Q6_K target, DFlash2, `-c 65536`, one session, greedy, same three prompt
classes as `decode_speed.sh` (250 tokens; 119 for the agentic edit):

| Workload | llama.cpp + MTP | Gufo + DFlash2 | Change |
|---|---:|---:|---:|
| code | 32.2 t/s | **52.4 t/s** | +63 % |
| prose | 19.4 t/s | **27.1 t/s** | +40 % |
| agentic edit | 31.4 t/s | **52.5 t/s** | +67 % |
| draft acceptance (code / prose / agentic) | 95.5 / 74.9 / 58.7 % | 81.1 / 44.6 / 73.2 % | — |

DFlash2 proposes up to seven tokens and adapts the count to acceptance; Gufo
also copies earlier text out of the conversation when a request decodes alone,
which is why the agentic-edit column improves despite lower acceptance than
llama's embedded MTP.

Prompt cache, measured with `scripts/cache_bench.sh` (3,598-token code prompt):

| Request | Prefill tokens | Prefill speed | Decode |
|---|---:|---:|---:|
| cold | 3,598 | 551.5 t/s | 33.9 t/s |
| warm repeat | **0** | — | 34.4 t/s |
| after unrelated request | **0** | — | 34.5 t/s |

The whole prefix is restored from the RAM cache, so an OpenCode turn only
prefills the new suffix. GPU memory at 64k context: about **33 GiB GTT**
(22.4 GB target + 1.1 GB draft + KV/states), leaving most of the 120 GiB pool
free.

### Prompt cache (OpenCode)

An OpenCode session re-sends the system prompt, tool schemas and every file it
has read. Gufo keeps those prefixes as component checkpoints in host RAM; the
warm runs above evaluate zero tokens. `CACHE_RAM_BYTES=off` disables the
host-side cache (live session state is still reused); `CACHE_DISK` adds a
restart-safe cache.

### Template

Gufo always uses its pinned Qwen3.8 template. The adapter's original embedded
template is an older revision of the same template and stays in the original
GGUF for llama.cpp. If a future adapter revision ships a different template,
`prepare_gufo_gguf.py --template` can point at another pinned file; Gufo will
reject anything outside its pinned set.

### Vision

```bash
VISION=1 ./scripts/start.sh
```

Gufo auto-discovers `mmproj-BF16.gguf` next to a target, but this folder uses
the adapter's F16 projector and passes it explicitly.

---

## Fallback engine: llama.cpp / Vulkan

`scripts/run.sh` remains the tuned reference implementation. It uses the
original `Qwen3.8-27B-opencode-Q6_K.gguf`, the embedded MTP head and the
Vulkan bundle.

### Flags (why)

| Flag | Reason |
|---|---|
| `-ngl 999` | offload every layer to the iGPU (Vulkan/RADV) |
| `-fa on` | flash attention |
| `--no-mmap` | dense model: read the weights once |
| `--no-repack` / `--fit off` | no repacking; keep the requested context |
| `-c 65536` | agent working context; `CTX=262144` also fits |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache |
| `--kv-unified --cache-ram 16384` | one shared KV buffer + 16 GiB host prompt cache |
| `--parallel 1` | required by this runtime at long context |
| `--jinja` | tool-calling template |
| `--chat-template-kwargs '{"enable_thinking": false, "preserve_thinking": true}'` | adapter is tuned for no-thinking (`THINKING=on` flips it) |
| `--reasoning-budget 4096` | cap thinking tokens when thinking is enabled |
| `--spec-type draft-mtp,ngram-mod` | embedded MTP head + context-copied drafts |
| `--spec-draft-n-max 4 --spec-draft-p-min 0.7` | best measured for coding |
| `--spec-draft-mtp-vocab 65536` | draft logits over 64k ids; verification unchanged |
| `--temp 0.8 --top-p 1.0` | training sampling of the adapter |
| `--metrics` | expose `/metrics` |

Tunables: `QUANT`, `CTX`, `PORT`, `BATCH`, `UBATCH`, `THREADS`, `THREADS_BATCH`,
`ALIAS`, `TEMPLATE`, `VISION=1`, `THINKING=on`, `REASONING_BUDGET`, `CACHE_RAM`,
`MTP=0`, `MTP_NMAX`, `MTP_PMIN`, `MTP_VOCAB`, `MTP_NGRAM=0`.

### MTP (fallback engine)

The MTP/nextn head is embedded in the GGUF (`blk.64.nextn.*`). Measured on this
machine (greedy, Vulkan, `-c 32768`, Q8_0 unless noted):

| Config | code (t/s) | prose (t/s) | agentic edit (t/s) |
|---|---|---|---|
| `MTP=0` | 8.1 | 8.1 | — |
| `draft-mtp`, n-max 3 | 19.9 | 14.4 | — |
| `draft-mtp`, n-max 2 | 17.6 | 14.5 | — |
| `draft-mtp`, n-max 5 | 18.0 | 11.2 | — |
| `draft-mtp`, n-max 6, p-min 0.75 | 18.8 | 13.3 | 20.2 |
| **`draft-mtp,ngram-mod`, n-max 3, vocab 65536** | **20.6** | **14.8** | **24.5** |

With the unified KV buffer and prompt cache (`-c 65536`), the two best Q8_0
configurations are:

| Config | code (t/s) | prose (t/s) | agentic edit (t/s) |
|---|---|---|---|
| n-max 3, p-min 0.0 | 20.8 | 14.8 | 24.7 |
| **n-max 4, p-min 0.7 (default)** | **21.4** | 14.3 | **25.2** |

#### Q6_K (default quant)

Measured on the same Vulkan stack (greedy, `-c 65536`, MTP n-max 4 / p-min 0.7 /
vocab 65536): **code 32.2 t/s, prose 19.4 t/s, agentic 31.4 t/s**, draft
acceptance 95.5 % / 74.9 % / 58.7 %. That beats Q8_0 in every column with a
22.43 GB file instead of 29.05 GB. Cold `prompt_n=3598` prefill stays 366 t/s,
warm 4 tokens.

---

## OpenCode

`opencode.jsonc` registers provider `qwen27-local`, model
`qwen3.8-27b-opencode`, at `http://127.0.0.1:8082/v1`, 65536 context.

```bash
cd llm_set/qwen3.8-27b-opencode
opencode
opencode run -m qwen27-local/qwen3.8-27b-opencode "refactor this function"
```

Merge the `providers` block into `~/.config/opencode/opencode.json` to use it
from anywhere. Both engines expose the same model alias, so switching engines
does not require a config change.

---

## Benchmarks

**Current default (Gufo + DFlash2, Q6_K, 2026-12-06):**

| Test | Result |
|---|---|
| API decode, code | 52.4 t/s |
| API decode, prose | 27.1 t/s |
| API decode, agentic edit | 52.5 t/s |
| Prompt cache, cold ~3.6k prefix | 3,598 tokens @ 551.5 t/s |
| Prompt cache, warm repeat | **0 tokens evaluated** |
| GPU memory at 64k context | ~33 GiB GTT |

`scripts/decode_speed.sh` reproduces the three decode rows and prints draft
acceptance from `logs/gufo-server.log`; `scripts/cache_bench.sh` reproduces
the cache rows. For the fallback engine, use `ENGINE=llama` with the same
scripts and `scripts/bench.sh` for raw `llama-bench` numbers.

---

## Troubleshooting

* **`Gufo-compatible model missing`** — run
  `./scripts/prepare_gufo_gguf.py Q6_K` once (or point `MODEL=` at an existing
  `.gufo.gguf`).
* **`chat template SHA-256 is not a recognized pinned version`** — the target
  is the original adapter GGUF; Gufo needs the `.gufo.gguf` copy made by
  `prepare_gufo_gguf.py`.
* **`MTP HTTP decoding requires a Qwen Flash-Next model`** — do not pass
  `--speculative mtp` for this model; use `--speculative dflash2` with the
  DFlash2 drafter (the scripts do this).
* **Decode near 10 t/s on Gufo** — DFlash2 is not active. Check `logs/gufo-server.log`
  for `speculative=dflash2` and `draft_accepted=` lines; ensure the drafter file
  is present.
* **Thinking still appears** — Gufo: keep `THINKING=off` (default) and check
  `logs/gufo-server.log` for `thinking=off`. llama.cpp: confirm
  `--chat-template-kwargs '{"enable_thinking": false}'` and `--jinja`.
* **Decode stuck near 8 t/s on llama.cpp** — MTP is not active; check
  `logs/llama-server.log` for `creating MTP draft context against the target model`.
* **Tool calls not parsed** — `test_api.sh` exercises them. On llama.cpp,
  fall back to `TEMPLATE=config/chat_template.jinja`.
* **Port conflict** — `PORT=8084 ./scripts/start.sh`.
