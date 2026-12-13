# Qwen4-35B-A3B — local Gufo/ROCm + Vulkan/llama.cpp

Fast coding-oriented model on this machine (AMD Strix Halo / Ryzen AI MAX+ 395,
gfx1151, 128 GB unified memory): a **35B MoE with only 3B active parameters**,
a hybrid linear/sparse-attention stack, and an **embedded MTP draft head**.

**Default engine: Gufo v0.40.0 (ROCm)**, running in rootless Podman with the
existing UD-Q4_K_XL shards mounted read-only. It is substantially faster than
the fallback Vulkan/llama.cpp runtime and has a coding-agent prefix cache.
No model conversion or quantization change is needed. `ENGINE=llama` selects
the previous self-contained Vulkan runtime; no root or host ROCm install is
required for either engine.

---

## The model

* Repo: `unsloth/Qwen4-35B-A3B-GGUF` (base: `Qwen/Qwen4-35B-A3B`, Apache 2.0)
* Default quant: **UD-Q4_K_XL**, two shards (~36.2 GB total)
  * shard 1 = MoE weights (24.72 GB)
  * shard 2 = the **engram n-gram table** (IQ4_NL, 11.52 GB) — **required**
* Optional vision projector: `mmproj-F16.gguf` (~0.9 GB)
* Architecture: `qwen4exp` (same family as Qwen3.8-Flash-Next, already supported
  by the bundled runtime), 40 layers + 1 MTP layer, hidden 2048,
  256 experts / 8 routed + 1 shared, 20.5B-value n-gram embedding table.
* Attention: 10 × (3 × Gated-DeltaNet → 1 × Qwen Sparse Attention), so the KV
  cache stays small and long context is cheap. Native context is 1048576;
  this setup serves 262144 by default (`CTX` is tunable).
* Reasoning model (`<think>…</think>` → `reasoning_content`); sampling per the
  model card, thinking mode: `temperature=1.0`, `top_p=0.95`, `top_k=20`,
  `min_p=0.0`, `presence_penalty=0.0`.

Why it is fast here: decode on Strix Halo is memory-bandwidth bound, and only
~3B parameters are read per token instead of ~10B (Ornith) or 27B (Qwen27).
The n-gram table is gathered 16 random rows per token rather than read densely,
so it lives in system RAM and costs host bandwidth, not GPU memory.

## Engines (2026-12-05)

### Default: Gufo v0.40.0 / ROCm 10.1

`scripts/run_gufo.sh` uses the pinned image
`ghcr.io/gufo-org/toolboxes/gufo-runtime:0.40.0`. Gufo has kernels tuned
specifically for gfx1151, reads both existing GGUF shards directly, converts
only the embedded Q5_K MTP block to Q8_0 in memory at load, and exposes an
OpenAI-compatible API with tools and `reasoning_content`. Its checkpoint cache
reuses exact prompt prefixes across agent turns and can optionally spill to
disk (`CACHE_DISK`).

The host already has the required `/dev/kfd`, `/dev/dri`, 120 GiB GTT limit,
unlimited memlock and recent kernel/firmware. `gufo diagnose` passes. The NPU
is not used for this model configuration.

### Fallback: upstream llama.cpp / Vulkan

The download is complete and the GGUF is intact — shard 1 `Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf`
24.72 GB, shard 2 (engram table) 11.52 GB, `mmproj-F16.gguf` 0.90 GB under
`models/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL/`, both shards pass the GGUF magic check.

The bundled `strix-halo-llamacpp` v0.8.0 build (11001, commit `629d2f7b4`) predates
Qwen4 and fails at load in two places:

```
error loading model vocabulary: unknown pre-tokenizer type: 'qwen4'
...
check_tensor_dims: tensor 'blk.40.hc_attn_down.weight' not found
```

The first is the missing tokenizer alias; the second is the newer `qwen4exp`
tensor layout (`hc_*_down_inject` instead of the old `hc_*_down`/`hc_*_inject`
pair). Both are fixed in upstream llama.cpp `b13004` (`a105b1924`), which also
supports the embedded MTP head (`--spec-type draft-mtp`) and the engram shard.
That build now lives in `runtime/vulkan/bin/`; the previous fork payload is kept
at `runtime/vulkan/bin.v0.8.0-fork/` for reference. The bundled Mesa RADV driver
is unchanged, so the Vulkan path is the same.

`scripts/run.sh` only passes the fork-only `--spec-draft-mtp-vocab` knob when the
running binary advertises it, so the same script works with either payload.
`opencode.jsonc` provider `qwen4-local` → `127.0.0.1:8083` and model
`qwen4-35b-a3b` are already registered in `~/.config/opencode/opencode.json`
(display name carries the path `models/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL`).

> Upstream `b13004` does not carry the Strix Halo Vulkan prefill fixes from the
> v0.8.0 fork. If a later `strix-halo-llamacpp` release picks up Qwen4, switching
> back to it should recover that prefill performance; the model flags stay the
> same.

---

## Layout

```
qwen4-35b-a3b/
├── runtime/vulkan/          llama.cpp bundle (upstream b13004; old fork in bin.v0.8.0-fork/)
├── models/Qwen4-35B-A3B-GGUF/
│   ├── UD-Q4_K_XL/…-00001-of-00002.gguf   # MoE weights
│   ├── UD-Q4_K_XL/…-00002-of-00002.gguf   # engram table (mandatory)
│   └── mmproj-F16.gguf
├── scripts/
│   ├── download_model.sh    resumable wget, token from ~/.bashrc
│   ├── run_gufo.sh          default Gufo server, foreground (port 8083)
│   ├── run.sh               fallback llama.cpp server, foreground
│   ├── start.sh / stop.sh   background daemon + health wait; ENGINE=gufo|llama
│   ├── status.sh            health, model, container/process, memory, GPU
│   ├── test_api.sh          chat + reasoning + tool-call smoke test
│   ├── decode_speed.sh      API decode t/s + MTP acceptance (server stays up)
│   └── bench.sh             fallback llama-bench prompt/decode at several depths
├── logs/
└── opencode.jsonc           OpenCode provider "qwen4-local"
```

## Setup

```bash
cd llm_set/qwen4-35b-a3b
./scripts/download_model.sh     # ~37 GB, resumable (already downloaded)
./scripts/start.sh              # Gufo background, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
# Previous engine, using the same model files and port:
./scripts/stop.sh && ENGINE=llama ./scripts/start.sh
# Return to the default:
./scripts/stop.sh && ./scripts/start.sh
```

## Server flags (why)

### Default Gufo configuration

| Setting | Reason |
|---|---|
| `--speculative mtp` | use the MTP head embedded in the existing Q4_K_XL file |
| `--sessions 1 --context 262144` | one agent session, same context as the previous setup |
| `--reasoning-effort high --preserve-thinking on` | model defaults; set `REASONING_EFFORT=low` for shorter turns |
| automatic RAM cache | reuse exact prompt prefixes instead of prefilling the whole conversation |
| read-only `/models` mount | the GGUF shards are never converted or modified |

Tunables in `run_gufo.sh`: `IMAGE`, `CTX`, `SESSIONS`, `PORT`, `QUANT`, `ALIAS`,
`MTP=0`, `REASONING_EFFORT`, `REASONING_BUDGET`, `PRESERVE_THINKING`,
`CACHE_RAM_BYTES`, `CACHE_DISK`, `CACHE_DISK_BYTES`, `VISION=1`, and
`CONTAINER_NAME`. The container passes only the GPU devices, not the NPU.

### Fallback llama.cpp flags

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `--load-mode mmap --no-host` | stream tensors from the GGUF; the engram table must stay page-mapped, do **not** use `--no-mmap` |
| `-ot per_layer_token_embd.weight=CPU` | keep the 11.5 GB n-gram table in system RAM |
| `-fa on --no-repack --fit off` | flash attention, no repack, keep the requested context |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache |
| `-b 8192 -ub 2048` | large prefill batch (fastest shallow); auto-drops to `-ub 1024` at `CTX >= 524288` to stay under the amdgpu compute-ring watchdog |
| `--cache-reuse 256` | reuse long cached prefixes across agent turns (`CACHE_REUSE=0` disables); the b13004 runtime logs that this hybrid context does not support it and disables it |
| `--parallel 1` | required by this runtime for long-context correctness |
| `--jinja --reasoning-format deepseek` | tool calls + split thinking into `reasoning_content` |
| `--spec-type draft-mtp,ngram-mod` | embedded MTP head + long drafts copied from the context |

Fallback tunables: `CTX`, `PORT`, `QUANT`, `BATCH`, `UBATCH`, `THREADS`,
`THREADS_BATCH`, `NCMOE`, `ALIAS`, `TEMPLATE`, `VISION=1`, `CACHE_REUSE`, `MTP=0`, `MTP_NMAX`,
`MTP_PMIN`, `MTP_VOCAB`, `MTP_NGRAM=0`, `REASONING_EFFORT`, `REASONING_BUDGET`.

For the fastest coding turns, `REASONING_EFFORT=low ./scripts/start.sh` shortens the
thinking phase (the card warns it can cost quality on hard agentic tasks), and
`REASONING_BUDGET=8192` caps thinking tokens outright.

### MTP (speculative decoding)

MTP is **built into every quant** (`qwen4exp.nextn_predict_layers = 1`), so no
sidecar file is needed and `MTP=1` is the default. Qwen4's head is trained with
multi-step prediction, which usually means higher acceptance than Ornith's head.

The fork-only `--spec-draft-mtp-vocab 65536` knob limits the *draft* logits to
the first 64k token ids plus control tokens; verification still runs over the
full 248320-token vocabulary, so output quality is unchanged. It shrinks the
LM-head work the draft does at every step. The current upstream `b13004` runtime
does not have this flag, so `scripts/run.sh` passes it only when the binary
advertises it.

```bash
./scripts/start.sh                       # Gufo + embedded MTP
MTP=0 ./scripts/start.sh                 # A/B: no speculation (after stop.sh)
ENGINE=llama MTP_NMAX=4 MTP_PMIN=0.6 ./scripts/start.sh  # fallback knobs
./scripts/decode_speed.sh                # t/s + acceptance per request
```

### Other quants

`QUANT=UD-Q6_K_XL ./scripts/download_model.sh` downloads the 52.2 GB Q6_K_XL set
(Q8_0 engram table) for higher quality at somewhat lower decode speed; run it
with `ENGINE=llama QUANT=UD-Q6_K_XL ./scripts/start.sh`. The n-gram table can also be swapped
independently — see `engram/README.md` in the upstream repo.

## OpenCode

`opencode.jsonc` registers provider `qwen4-local`, model `qwen4-35b-a3b`, at
`http://127.0.0.1:8083/v1`.

```bash
cd llm_set/qwen4-35b-a3b
opencode
opencode run -m qwen4-local/qwen4-35b-a3b "write a bash function that ..."
```

Merge the `providers` block into `~/.config/opencode/opencode.json` to use it
from any directory. One server at a time: the GPU memory pool is shared with
Ornith / Flash-Next / Qwen27.

## Benchmarks

Measured on this machine on 2026-12-05 with the **same UD-Q4_K_XL shards**, one
session and embedded MTP. API decode uses `scripts/decode_speed.sh` (250 tokens,
three runs on Gufo; one baseline run on llama.cpp). These are real code/prose/
edit prompts, not synthetic `llama-bench` numbers.

| Workload | llama.cpp/Vulkan | Gufo/ROCm | Change |
|---|---:|---:|---:|
| code | 70.15 t/s | 98.72 t/s | +41% |
| prose | 55.15 t/s | 87.04 t/s | +58% |
| repetitive agentic edit | 78.15 t/s | 125.58 t/s | +61% |
| 2,054-token prompt | 1,171.4 t/s | 3,038.1 t/s | 2.59× |
| decode after that prompt | 60.57 t/s | 91.99 t/s | +52% |

The identical follow-up prompt reused 2,070 cached tokens on Gufo and generated
at 93.43 t/s. `test_api.sh` passes plain chat, reasoning separation and tool
calling; the known code-fence-plus-tool-call repro also passed in the local
check. Gufo v0.40.0 is new, so keep the fallback available for agent regressions.

### Long context: 700k-token repo test (2026-12-13, llama.cpp/Vulkan)

Profile: `ENGINE=llama CTX=1048576 UBATCH=1024 ./scripts/start.sh` (b13004,
q8_0 KV, MTP + ngram-mod, one slot). `scripts/test_longctx.py` builds a
694,385-token corpus from 135 tracked repo files (real `/tokenize` counts),
plants one operator bug (`mines_check/qwen27_opencode/game.js` line 100,
`- MINES` → `+ MINES`, at ~125k token depth) and asks the model to find it.

| Prompt range | Prefill t/s | Decode t/s (MTP) |
|---|---:|---:|
| 0 → 130k (cold) | **775.7** | 40–43 |
| 130k → 350k | **468.9** | 31.5–33.6 |
| 354k → 695k | **302.8** | **30.3** |

* LCP prefix reuse works on this hybrid context (353,902 tokens reused, 0 s);
  `--cache-reuse` hole-skipping is not supported and disables itself.
* Full bug-fix task at ~695k depth: TTFT **18.7 min** (340,490 new tokens),
  then 7,741 generated tokens at 30.3 t/s (7,376 reasoning + a 4-line answer),
  **23 min total**, natural stop. MTP draft acceptance 47.6 %.
* **Verdict: PASS** — file, line number, buggy line and fixed line all exact.
  The model cross-checked `index.html` against `game.js` before answering.
* Memory at 1M: ~53 GB GTT (weights + KV + buffers); the 11.5 GB engram table
  stays in host RAM. Fits the 120 GiB pool with room to spare.
* Reasoning effort defaults to high; the 7.4k thinking tokens are thorough but
  cost ~4 min. Use `#fast` (low effort) in OpenCode for short turns.
* For repo-scale work prefer this stack over GigaChat4, whose DSA indexer
  decays to ~7.5 t/s decode at 128K (see its README). Keep `UBATCH=1024` at
  512K+ windows (run.sh now defaults to it there).

## Troubleshooting

* **`engram table shard missing`** — both shards are required; rerun
  `scripts/download_model.sh`.
* **Slow decode** — run `scripts/decode_speed.sh` and check MTP acceptance in
  `logs/gufo-server.log` (or `logs/llama-server.log` on the fallback). `MTP=0`
  disables speculation. If Gufo shows an agent/tool regression, roll back with
  `./scripts/stop.sh && ENGINE=llama ./scripts/start.sh`.
* **OOM / very slow first token** — lower `CTX` (e.g. `CTX=131072`) or
  `UBATCH=1024`; the engram table stays in RAM either way.
* **Tool calls not emitted** — `--jinja` is required and the client must send a
  `tools` array; `test_api.sh` verifies both.
* **Port already used** — `PORT=8084 ./scripts/start.sh`.
* **`unknown pre-tokenizer type: 'qwen4'` or `blk.40.hc_attn_down.weight not
  found`** — you are running the old v0.8.0 fork payload. Restore the current
  `runtime/vulkan/bin/` (upstream `b13004`); the backup lives in
  `runtime/vulkan/bin.v0.8.0-fork/`.
