# GigaChat4-37B-A4B — local llama.cpp/Vulkan, 256K daily (1M capable)

GigaChat 4 37B-A4B on this machine (AMD Strix Halo / Ryzen AI MAX+ 395, gfx1151,
128 GB unified memory): **37B total / 4B active MoE**, a hybrid
**24 × GatedDeltaNet + 8 × DeepSeek Sparse Attention (DSA/MLA)** stack, a native
**1,048,576-token** context, and a built-in recurrent **MTP** drafter. One
checkpoint serves both instant and reasoning modes, in Russian and English.

**Default profile: Q4_K_M weights + q8_0 KV cache + 262,144 context + MTP-3.**
At `CTX >= 524288` the launcher switches to **f16 KV**, which measured +27 %
prefill at depth vs q8_0 (see KV table below); override with `KV_TYPE=q8_0`
for a smaller footprint or `KV_TYPE=q4_0` for a lighter cache.
Q4_K_M (23.25 GB) is the measured-fastest profile on this GPU: 56 t/s at zero
depth versus 42 t/s for Q8_0, and the whole stack sits at ~29 GiB GTT at 256K.
Q8_0 remains the quality/rollback quant (`QUANT=Q8_0`), Q6_K the middle ground.
The q8_0 KV cache matches the model card's benchmarks and halves the KV
footprint at depth (~5.8 GiB instead of ~11.7 GiB at 1M); the native 1M window
is available with `CTX=1048576`.

> **Runtime caveat.** GigaChat4 (`gigachat4` architecture and pre-tokenizer) is
> in llama.cpp **PR #32767**, which is still open — it is not in the b13004 or
> b13171 release bundles used by the other stacks. `scripts/get_runtime.sh`
> builds the PR with the Vulkan backend into `runtime/vulkan/`. Until that is
> done, `llama-server` stops at load with an unknown-architecture or
> `unknown pre-tokenizer type: 'gigachat4'` error.

---

## The model

* Repo: `ai-sage/GigaChat4-37B-A4B-GGUF` (base: `ai-sage/GigaChat4-37B-A4B-bf16`)
* License: **Noncommercial License 1.0** — read `LICENSE.txt` in the repo first
* Architecture (`gigachat4`): 32 decoder layers + 1 MTP layer, hidden 2560,
  192 routed experts / 8 active + 1 shared, 1 leading dense-FFN layer,
  24 GatedDeltaNet layers + 8 DSA/MLA layers.
* Attention: MLA with `kv_lora_rank` 512; DSA selects the top 2,048 tokens per
  query via a lightning indexer with 64 query heads, while the cached key is a
  single 128-dim MQA row per token per layer. Only the 8 DSA layers keep token
  KV state; the 24 GDN layers keep a fixed recurrent state.
* Context: 1,048,576 native (32K YaRN base × 32), served at **262,144 by
  default**; `CTX=1048576` restores the full window.
* MTP: one built-in recurrent drafter (`draft-mtp`, EAGLE-3 style). The
  separate DFlash2 drafter is an alternative, not needed for this GGUF.
* Sampling per the model card: `temperature=1.0`, `top_p=0.95`.
  `chat_template_kwargs.reasoning` selects instant (`false`) or reasoning
  (`true`) mode per request.

| Quant | Size on disk | Notes |
|---|---:|---|
| **`Q4_K_M`** | **23.25 GB** | **default**; measured fastest, some quality loss |
| `Q8_0` | 40.74 GB | quality/rollback quant, ~30% slower decode at depth 0 |
| `Q6_K` | 31.48 GB | middle ground, near-lossless |
| `bf16` | 76.58 GB | two shards, not handled by the downloader |

## Memory at 256K (default) and 1M

Rough budget for the default profile, with `-ctk q8_0 -ctv q8_0`:

| Component | At 262,144 | At 1,048,576 |
|---|---:|---:|
| Q4_K_M weights | 21.7 GiB | 21.7 GiB |
| MLA K cache, 8 DSA layers × 576 values/token | ~1.2 GiB | ~4.8 GiB |
| DSA indexer cache, 8 layers × 128 values/token (MQA, shared by the 64 heads) | ~0.3 GiB | ~1.1 GiB |
| GatedDeltaNet recurrent state, 24 layers × 1 sequence | <0.1 GiB | <0.1 GiB |
| **Total before compute buffers** | **~23.2 GiB** | **~27.6 GiB** |

Measured GTT with the server, compute buffers and MTP drafter at 262,144:
**28.8 GiB**. The full 1M override adds ~4.4 GiB of q8_0 KV (~33 GiB GTT) or
~11.7 GiB of f16 KV (~39 GiB GTT with the launcher's deep-context default),
still comfortably inside the ~120 GiB GTT pool. q8_0 KV halves the cache
versus f16 (the model card's benchmarks also use q8_0 KV) and costs no
measurable quality at these depths. Q8_0 weights add ~16 GiB on top of the
table if you switch back with `QUANT=Q8_0`; Q6_K adds ~8 GiB.

## Layout

```
gigachat4-37b-a4b/
├── runtime/vulkan/          built by scripts/get_runtime.sh (PR #32767)
├── models/GigaChat4-37B-A4B-GGUF/
│   └── GigaChat4-37B-A4B-Q4_K_M/GigaChat4-37B-A4B-Q4_K_M.gguf
├── scripts/
│   ├── get_runtime.sh       clone/build the GigaChat4-capable Vulkan runtime
│   ├── download_model.sh    resumable parallel chunk downloader (Q4_K_M default)
│   ├── hf_parallel.py       chunked-HTTP helper used by download_model.sh
│   ├── run.sh               llama.cpp server, foreground (port 8086)
│   ├── start.sh / stop.sh   background daemon + health wait
│   ├── status.sh            health, model, process, GTT
│   ├── test_api.sh          chat + reasoning split + tool-call smoke test
│   ├── decode_speed.sh      API decode t/s + MTP acceptance
│   ├── test_1m.sh           long-context needle test over the API (256K or 1M)
│   └── bench.sh             llama-bench prompt/decode at selected depths
├── logs/
└── opencode.jsonc           OpenCode provider "gigachat4-local"
```

## Setup

```bash
cd llm_set/gigachat4-37b-a4b
# runtime build prerequisites (once): sudo apt install git cmake build-essential libvulkan-dev glslc
./scripts/get_runtime.sh                 # build PR #32767 + Vulkan, once
./scripts/download_model.sh              # Q4_K_M, ~23.25 GB, resumable
./scripts/start.sh                       # detached, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
PROMPT_TOKENS=250000 ./scripts/test_1m.sh   # the 256K-context check
```

`models/`, `runtime/vulkan/`, `logs/` and `.scratch/` are git-ignored: the
tracked folder holds only this manual, `opencode.jsonc` and `scripts/`, so a
fresh clone re-downloads the weights and rebuilds the runtime with the exact
commands above. Interrupted downloads resume from chunk files under the
`.gguf.parts/` directory.

For the quality/rollback profile (works at 1M too):

```bash
./scripts/stop.sh
QUANT=Q8_0 ./scripts/download_model.sh   # only if not already on disk
QUANT=Q8_0 ./scripts/start.sh
```

`Q6_K` is the middle ground (~31.5 GB, near-lossless).

## Server flags (why)

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `--load-mode mmap --no-host --no-repack --fit off` | stream tensors from the GGUF; keep the requested context |
| `-fa on` | flash attention |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache, including the DSA indexer keys |
| `-c 262144 -b 8192 -ub 1024` | daily window (`CTX=1048576` for native 1M). ubatch 2048 trips the amdgpu ring watchdog from ~64K depth |
| `-t 8` | slightly faster than 16 threads on every class; leaves CPU headroom |
| `--parallel 1` | one agent gets the whole context window; extra slots would split it |
| `--jinja --reasoning-format deepseek` | the GigaChat4 template and `reasoning_content` |
| `--chat-template-kwargs {"reasoning": false}` | instant mode by default (`REASONING=true` for thinking) |
| `--spec-type draft-mtp --spec-draft-n-max 3` | built-in recurrent MTP drafter |
| `--cache-ram 0` | disables the RAM prompt cache (the PR aborts saving hybrid GDN+DSA slots) |
| `--temp 1.0 --top-p 0.95` | model-card sampling |

Tunables in `run.sh`: `CTX`, `PORT`, `QUANT`, `MODEL`, `BATCH`, `UBATCH`,
`THREADS`, `THREADS_BATCH`, `NCMOE`, `ALIAS`, `MTP`, `MTP_NMAX`, `MTP_PMIN`,
`CACHE_REUSE`, `CACHE_RAM`, `REASONING`.

## Measured speed (Q4_K_M, q8_0 KV, gfx1151)

Server decode, 300 tokens, instant mode, 3 runs (2026-12-12):

| Test | Q4_K_M MTP-3 |
|---|---:|
| code generation | **80.3 t/s** |
| prose | **59.3 t/s** |
| agentic edit | **95.8 t/s** |

llama-bench `tg128` (no MTP), same flags:

| Depth | Q4_K_M | Q8_0 | Q4 gain |
|---:|---:|---:|---:|
| 0 | **55.9** | 42.1 | +33% |
| 4K | **47.5** | 36.6 | +30% |
| 16K | **30.2** | 25.2 | +20% |
| 32K | **25.5** | 22.4 | +14% |
| 64K | **16.3** | 15.0 | +9% |

Prompt processing is quant-independent (compute-bound): ~1,160 t/s at 0
depth, ~630 at 4K, ~250 at 16K, ~141 at 32K, ~78 at 64K.

### KV cache type at depth

The DSA lightning indexer and sparse-FA kernels have a type-specific fast path,
so KV quantization is not free. Measured with `llama-bench` on the PR #32767
build (`-p 512 -n 128 -d 65536 -b 8192 -ub 1024 -fa on`, 2026-12-13):

| KV type | pp512 @ 64K | tg128 @ 64K | vs q8_0 prefill |
|---|---:|---:|---:|
| q8_0 | 79.2 t/s | 16.2 t/s | — |
| **f16** | **100.4 t/s** | 15.7 t/s | **+27 %** |
| q4_0 | 80.1 t/s | 14.2 t/s | +1 % (decode −12 %) |

f16 costs ~5.8 GiB more KV at 1M but is the fastest deep-prefill choice; the
launcher therefore selects f16 at `CTX >= 524288` and q8_0 for daily 256K
work. q4_0 is not worth it on this stack: it saves cache but loses decode and
gains nothing on prefill.

The same `llama-bench` run at `-d 131072` trips the gfx1151 compute-ring
watchdog (`vk::DeviceLostError`) even with `-ub 1024`, so KV A/Bs beyond 64K
depth are only reliable through the server path: a 128K server prefill
completed at 72.9 t/s with q8_0 KV (29 min, needle PASS — see Long-context
test). Do not raise `-ub` to chase llama-bench depth numbers.

Parameter sweeps at 256K, instant mode, 300 tokens (code / prose / agentic):

| Setting | code | prose | agentic |
|---|---:|---:|---:|
| MTP n-max 2, 16 threads | 77.4 | 63.4 | 86.4 |
| MTP n-max 3, 16 threads | 79.7 | 57.4 | 95.5 |
| MTP n-max 4, 16 threads | 78.4 | 50.3 | 103.7 |
| **MTP n-max 3, 8 threads** | **80.3** | **59.3** | **95.8** |

n-max 3 is the balanced default: deeper drafting helps recitation-style edits
and hurts prose as acceptance drops. Decode is bandwidth-bound — Q4_K_M reads
~2.4 GB of active weights per step (~135 GB/s effective at depth 0) — and the
DSA indexer adds cost proportional to context length, so agent sessions slow
down as the transcript grows. `REASONING=false` (default) avoids spending
generation tokens on thinking.

## Long-context test (256K daily, 1M override)

`scripts/test_1m.sh` builds a prompt of the requested size (adjusted against
`/tokenize`, not estimated), places a unique passphrase at roughly the middle,
and asks for it back in instant mode. It reports prefill t/s, TTFT, decode t/s
and whether the passphrase survived. Nothing is restarted; the server stays up.

```bash
PROMPT_TOKENS=250000 ./scripts/test_1m.sh              # default 256K profile
CTX=1048576 ./scripts/start.sh                         # 1M override first
./scripts/test_1m.sh                                   # then 1,000,000 tokens
PORT=8086 PROMPT_TOKENS=250000 MAXTOK=64 ./scripts/test_1m.sh
```

The first cold prefill takes many minutes at this depth. If it fails with an
allocation error, check that no other stack is resident (the GTT pool is
shared); `QUANT=Q8_0` at 1M is the tightest budget.

## OpenCode

`opencode.jsonc` registers provider `gigachat4-local`, model
`gigachat4-37b-a4b`, at `http://127.0.0.1:8086/v1`, advertising the 262,144
daily context (and a 65,536 output limit):

```bash
opencode run -m gigachat4-local/gigachat4-37b-a4b "write a bash function that ..."
```

Merge the `providers` block into `~/.config/opencode/opencode.json` to use it
from any directory. `control.py` lists it on port 8086. One server at a time:
the GPU memory pool is shared with the other stacks.

Requests can force instant mode without editing the server:

```json
{ "chat_template_kwargs": { "reasoning": false } }
```

## Benchmarks

`scripts/bench.sh` wraps llama-bench with the server's flags; `decode_speed.sh`
measures server decode plus MTP acceptance; `test_api.sh` and `test_1m.sh`
validate the API and long context. All numbers above were measured on
2026-12-12 with Q4_K_M/Q8_0, q8_0 KV and Vulkan on gfx1151.

The model card's H100 numbers (Q8_0, 1,024-token prompt, 192-token output)
are 139.8 t/s without MTP and 188.9 t/s with MTP-3; Strix Halo is far below
that because decode is bandwidth-bound on the 4B active set.

## Troubleshooting

* **`unknown model architecture: 'gigachat4'` or `unknown pre-tokenizer type:
  'gigachat4'`** — the runtime predates the model. Run
  `./scripts/get_runtime.sh`; release bundles do not include PR #32767 yet.
* **`missing build tool: cmake` / `glslc` / Vulkan headers** — install the
  prerequisites from Setup (`cmake`, `build-essential`, `libvulkan-dev`,
  `glslc`) before running `get_runtime.sh`.
* **`vk::DeviceLostError` / `amdgpu ... ring comp_1.x.x timeout` during long
  prefill** — ubatch 2048 overruns the 2-second compute-ring watchdog from
  ~64K depth on gfx1151. All scripts default to `UBATCH=1024`; do not raise it.
* **OOM or very slow first token at 1M** — stop any other stack first (the GTT
  pool is shared). At Q4_K_M the default 256K profile sits at ~29 GiB; the 1M
  override adds ~4.4 GiB of KV. `QUANT=Q8_0` at 1M is the tightest budget
  (~44 GiB plus buffers), so OOM usually means another model is still resident.
* **Tool calls not emitted** — `--jinja` is required and the client must send a
  `tools` array; `test_api.sh` verifies both.
* **Reasoning content missing** — the request must allow reasoning
  (`chat_template_kwargs.reasoning` omitted or `true`); instant mode
  deliberately returns an empty think block.
* **Port already used** — `PORT=8087 ./scripts/start.sh`.
* **Server aborts in `prompt_save` / `state_seq_get_data` after a reply** — the
  PR cannot save a hybrid GDN+DSA slot to RAM. `--cache-ram 0` (the default in
  `run.sh`) avoids it; do not raise `CACHE_RAM` until the PR is fixed.
* **Slow agent sessions (the ~7 t/s case, 2026-12-12)** — an OpenCode agent
  session on the default profile (Q4_K_M, 262144 ctx, `-t 8`, MTP-3) decoded at
  **6.8–7.5 t/s** with the transcript at ~**128K tokens**. Reproduced solo on
  the same profile the same day:

  | Depth | Decode | Cold prefill | Needle |
  |---:|---:|---:|---|
  | ~0 | 75.5 / 60.5 / 93.1 t/s (code / prose / agentic, 250 tok) | — | — |
  | 16K | 31.6 t/s (11 tok) | 408.8 t/s, 39 s | PASS |
  | 128K | **7.46 t/s** (11 tok) | 72.9 t/s, **29 min** | PASS |

  **Depth alone explains the 7 t/s.** Decode is bandwidth-bound and the DSA
  indexer cost grows with context: tg128 (no MTP) falls 55.9 (d0) → 30.2 (16K)
  → 16.3 (64K) t/s, and at 128K the server measured 7.46 t/s without any other
  stack generating. The 11-token depth samples are short, but the 128K figure
  matches the 6.8–7.5 t/s the real 192–608-token session logged.

  **MTP `p-min` is not a lever:** `MTP_PMIN=0.7` at 16K gave 31.0 vs 31.6 t/s
  with identical acceptance (7/9). Leave it at 0.

  **Co-residency is a separate, smaller cost.** While Inkling-2-Mini was
  generating on the same LPDDR5X bus, GigaChat4 *shallow* decode dropped to
  35 / 28 / 44 t/s (versus 75 / 60 / 93 solo). Memory fits side by side
  (~28.5 GiB for this stack); bandwidth does not. Serve one
  actively-generating stack at a time.

  Fixes, in order of effect: compact or restart long agent transcripts well
  before ~100K tokens (the window *allocation* does not slow decode — the
  actual token count does); avoid two stacks generating at once; instant mode
  is already the default. A cold 128K prompt also costs ~29 min of prefill,
  so keeping the slot warm between turns matters at that depth. The earlier
  `QUANT=Q8_0 CTX=1048576 THREADS=16` runs in the same log were 9–33 % slower
  at every depth *and* repeatedly hit the watchdog and cache-assert crashes —
  Q4_K_M at 262144 with 8 threads is the right profile for daily use on this SoC.
