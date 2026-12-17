# Inkling-2-Mini — local Gufo/ROCm + Vulkan/llama.cpp

Thinking Machines Lab's **26.2B MoE "mini"** on this machine (AMD Strix Halo /
Ryzen AI MAX+ 395, gfx1151, 128 GB unified memory). It is a **looped
transformer**: 24 layers of weights, the middle 12 applied three times, so 48
layer applications per token; 8 of 128 experts routed per layer. 3.4B active
parameters, ~5.4B effective per token because of the loop. Hybrid local/global
attention, natively multimodal (text + images), **1M-token native context**.

**Default engine: Gufo v0.40.0 (ROCm)**, whose built-in `inkling2` extension
reads Unsloth's root (looped) GGUF directly and pins this model as
`inkling-2-mini` (UD-Q4_K_XL + BF16 vision projector). The fallback is the
bundled mainline llama.cpp `b13004` Vulkan runtime, which understands
`inkling2_loop` but needs the `Mainline_Support` tensor layout instead.

Port **8084**. Provider `inkling-local`, model `inkling-2-mini`.

---

## The model

* Repos: `thinkingmachines/Inkling-2-Mini` (base, Apache 2.0),
  `unsloth/Inkling-2-Mini-GGUF` (quants)
* Default quant: **UD-Q4_K_XL**, 17.63 GB (single file), 98.0 % top-1 agreement
  with UD-Q8_K_XL at mean KLD 0.0107
* Optional vision projector: `mmproj-BF16.gguf` (0.64 GB, Gufo) /
  `mmproj-F16.gguf` (0.64 GB, llama.cpp)
* Gufo drafter: `Inkling-2-Mini-DFlash2-Q4_K_M.gguf` (0.30 GB), enabled by
  default; `SPEC=off` disables it. Mainline fallback uses the separate
  `dspark-Inkling-2-Mini-Q8_0.gguf` drafter.
* Sampling per the model card: `temperature=1.0`, **no truncation** —
  `top_p=1.0`, `top_k=0` (off), `min_p=0.0`
* Reasoning: on by default. The chat template accepts `reasoning_effort`
  `none|minimal|low|medium|high|xhigh|max` (0.0–0.99) and emits thinking as
  `reasoning_content`. Minimum effort does not fully disable reasoning.
* Native context is 1048576; this setup serves **262144** by default
  (`CTX` is tunable, `CTX=0` on Gufo means native).

> The model card warns about long reasoning loops and repeated self-checks when
> debugging, and recommends capping output tokens and agent turns. Keep
> `max_tokens` bounded in agent clients; `REASONING_BUDGET=8192` is a useful cap.

## Two layouts, two engines (2026-12-05)

Unsloth ships the same tensors twice because the layouts are not interchangeable:

| Folder | Layout | Used by |
|---|---|---|
| `UD-Q4_K_XL/Inkling-2-Mini-UD-Q4_K_XL.gguf` | Unsloth looped | Gufo (default), Unsloth Studio/prebuilts |
| `UD-Q4_K_XL/mainline/Inkling-2-Mini-UD-Q4_K_XL.gguf` | mainline `inkling2_loop` | `ENGINE=llama` (bundled b13004) |

Mainline requires build **b12611 or newer** (PR #32704) — the bundled `b13004`
(from `qwen4-35b-a3b/runtime/vulkan`) qualifies. The `mmproj` is shared by both:
BF16 for Gufo, F16 for llama.cpp.

Gufo uses its dedicated Inkling DFlash2 drafter, downloaded from
`gufo-org/Inkling-2-Mini-DFlash2-GGUF`; this is not the DSpark drafter in the
Unsloth repo. The llama.cpp fallback uses the separate mainline DSpark file.
Both preserve target output through target verification; benchmark acceptance
and speed on this host before relying on a speedup.

```bash
./scripts/start.sh                   # Gufo + DFlash2 (default)
SPEC=off ./scripts/start.sh           # Gufo without speculation
SPEC=dspark ENGINE=llama ./scripts/start.sh
```

Local smoke benchmark (2026-12-16): Gufo DFlash2, UD-Q4_K_XL target,
minimal reasoning, shallow prompts, one 64-token generation per workload:

| Workload | Decode | Draft acceptance |
|---|---:|---:|
| Code | 97.6 t/s | 79.3% |
| Prose | 81.5 t/s | 65.6% |
| Agentic edit | 123.4 t/s | 89.5% |

This confirms the drafter is active. The old ~30 t/s logs were at 70–84k context
with no speculation, so they are not a controlled A/B against these shallow
prompts; use `MAXTOK=64 RUNS=1 ./scripts/decode_speed.sh` for a quick local check.

---

## Layout

```
inkling-2-mini/
├── runtime/vulkan/          mainline llama.cpp b13004 (gfx1151, Vulkan)
├── models/Inkling-2-Mini-GGUF/
│   ├── UD-Q4_K_XL/
│   │   ├── Inkling-2-Mini-UD-Q4_K_XL.gguf          # Unsloth layout (Gufo)
│   │   ├── mmproj-BF16.gguf                        # Gufo vision
│   │   ├── mmproj-F16.gguf                         # llama.cpp vision
│   │   ├── Inkling-2-Mini-DFlash2-Q4_K_M.gguf      # Gufo DFlash2 drafter
│   │   └── mainline/
│   │       ├── Inkling-2-Mini-UD-Q4_K_XL.gguf      # mainline layout (llama.cpp)
│   │       └── dspark-Inkling-2-Mini-Q8_0.gguf     # DSpark drafter
├── scripts/
│   ├── download_model.sh    resumable parallel fetch; ONLY=all|gufo|llama|dflash2
│   ├── run_gufo.sh          default Gufo server, foreground (port 8084)
│   ├── run.sh               fallback llama.cpp server, foreground
│   ├── start.sh / stop.sh   background daemon + health wait; ENGINE=gufo|llama
│   ├── status.sh            health, model, container/process, memory, GPU
│   ├── test_api.sh          chat + reasoning + tool-call smoke test
│   ├── decode_speed.sh      API decode t/s + draft acceptance (server stays up)
│   └── bench.sh             llama-bench prompt/decode at several depths
├── logs/
└── opencode.jsonc           OpenCode provider "inkling-local"
```

## Setup

```bash
cd llm_set/inkling-2-mini
./scripts/download_model.sh      # both layouts + projectors + Gufo DFlash2 + llama DSpark
ONLY=dflash2 ./scripts/download_model.sh  # just Gufo DFlash2 (~300 MB)
./scripts/start.sh               # Gufo background, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
# Fallback engine, same port:
./scripts/stop.sh && ENGINE=llama ./scripts/start.sh
# Back to default:
./scripts/stop.sh && ./scripts/start.sh
```

## Flags (why)

### Default Gufo configuration

| Setting | Reason |
|---|---|
| `--model /models/UD-Q4_K_XL/Inkling-2-Mini-UD-Q4_K_XL.gguf` | Unsloth looped layout, read directly |
| `--speculative dflash2` | Gufo's Inkling-specific DFlash2 drafter (default) |
| `--context 262144` | 262k served from the 1M native window |
| `--preserve-thinking on` | keep prior reasoning across agent turns |
| `--temperature 1.0 --top-p 1.0 --top-k 0 --min-p 0.0` | model card: sample, do not truncate |
| `--reasoning-effort high` | template default is 0.9; lower for shorter turns |
| read-only `/models` mount | Gufo never converts or rewrites the GGUF |

Tunables in `run_gufo.sh`: `IMAGE`, `CTX`, `SESSIONS`, `PORT`, `QUANT`, `ALIAS`,
`SPEC`, `REASONING_EFFORT`, `REASONING_BUDGET`, `PRESERVE_THINKING`,
`CACHE_RAM_BYTES`, `CACHE_DISK`, `CACHE_DISK_BYTES`, `VISION=1`,
`CONTAINER_NAME`. The container passes only the GPU devices, not the NPU.

### Fallback llama.cpp flags

| Flag | Reason |
|---|---|
| `-ngl 999 --no-mmap` | all layers on the iGPU, weights resident in RAM |
| `-fa on --no-repack --fit off` | flash attention; no runtime repack; keep the requested context |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache |
| `-b 4096 -ub 2048` | large prefill batch on a 128 GB box |
| `--parallel 1` | this runtime wants one long-context slot |
| `--jinja` | Inkling chat template + tool calls + thinking parser |
| `--temp 1.0 --top-p 1.0 --top-k 0 --min-p 0.0` | model card sampling |
| `--spec-type draft-dspark --spec-draft-n-max 5` | Mainline llama.cpp DSpark drafter (`ENGINE=llama SPEC=dspark`) |

Fallback tunables: `CTX`, `PORT`, `QUANT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NGL`, `ALIAS`, `KV_TYPE`, `VISION=1`, `SPEC`, `SPEC_NMAX`, `NGLD`,
`REASONING_FORMAT`.

The fallback launcher defaults to q8_0 KV at every depth; no KV-type
measurement exists for this stack, so it does not auto-downgrade. Set
`KV_TYPE=q4_0` explicitly if cache size/bandwidth matters more than quality.

### Other quants

`QUANT=UD-Q8_K_XL ./scripts/download_model.sh` fetches the 22.87 GB set per
layout (best quality); `QUANT=UD-Q4_K_M` is 16.61 GB at nearly the same KLD.
Then start with the same variable: `QUANT=UD-Q4_K_M ./scripts/start.sh`.

## OpenCode

`opencode.jsonc` registers provider `inkling-local`, model `inkling-2-mini`, at
`http://127.0.0.1:8084/v1`.

```bash
cd llm_set/inkling-2-mini
opencode
opencode run -m inkling-local/inkling-2-mini "write a bash function that ..."
```

Merge the `providers` block into `~/.config/opencode/opencode.json` to use it
from any directory. One server at a time: the GPU memory pool is shared with
Ornith / Flash-Next / Qwen27 / Qwen4 / Halogen.

## Troubleshooting

* **`unknown model architecture: 'inkling2_loop'`** — you pointed `ENGINE=llama`
  at the root Unsloth file, or the runtime is older than b12611. Use
  `mainline/Inkling-2-Mini-UD-Q4_K_XL.gguf` with the bundled `b13004`.
* **`tensor 'markov_w1.weight' has wrong shape`** — the drafter is the old
  Unsloth format; use `Mainline_Support/dspark-...-Q8_0.gguf_file`
  (`scripts/download_model.sh` already fetches and renames it).
* **Reasoning loops / endless self-checks** — cap `REASONING_BUDGET` and
  `max_tokens`; the card flags this explicitly.
* **Slow first token** — `UD-Q4_K_XL` is a single 17.6 GB file; `--no-mmap`
  loads it once, so the first start is slower than later turns. Lower `CTX` or
  `UBATCH=1024` if RAM is tight.
* **Port already used** — `PORT=8085 ./scripts/start.sh`.
* **Gufo container line** — `podman logs -f gufo-inkling`; fallback log is
  `logs/llama-server.log`.
