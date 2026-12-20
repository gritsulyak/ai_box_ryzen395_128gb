# NemoChonk Nano 95B-A7B (Mistral 5 Nano Preview) — local llama.cpp/Vulkan

Mistral's **NemoChonk-Nano-95B-A7B-Preview** on this machine (AMD Strix Halo /
Ryzen AI MAX+ 395, gfx1151, 128 GB unified memory): a **95.2B total / 6.7B
active MoE** with hybrid **GDP linear-attention + DSA sparse-attention**,
a native **1M-token** context window, multimodal input (text + image, text
output), and a separate **MTP** drafter. Trained jointly with NVIDIA through
the Nemotron Coalition.

**Default profile: UD-Q4_K_XL (two shards, 53.4 GB) + q8_0 KV + 262,144
context + MTP-3 (`draft-mtp,ngram-mod`), text-only (mmproj optional).**
The native 1M window is one env var away (`CTX=1048576`). Weights plus the MTP
sidecar are ~57 GB on disk; keep the other large stacks stopped because the
120 GiB GTT pool is shared.

> **Runtime caveat.** The `nemochonk` architecture and standalone MTP support
> landed in upstream llama.cpp **b13467** (`ef5421c58`, 2026-12-18). The
> `runtime/vulkan/` folder ships that release with the bundled Mesa RADV
> driver reused from the Qwen4 stack; older payloads reject the model.
> Recreate it with the commands in `runtime/README.md` if needed.

---

## The model

* Repo: `mistralai/NemoChonk-Nano-95B-A7B-Preview` (GGUF mirror:
  `unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF`)
* License: **Mistral 5 Ecosystem Open-Weight License** (see `LICENSE.md` in
  the model repo — not Apache/MIT)
* Architecture (`nemochonk`): 95.2B total / 6.7B active MoE; hybrid GDP
  (Gated Delta Product) linear attention + DSA sparse attention; tokenizer
  n4-v6 (~262k vocabulary)
* Context: 1,048,576 native; served at **262,144 by default**
* Modalities: text + image input, text output (mmproj `mmproj-F16.gguf`,
  3.34 GB; off by default)
* Reasoning effort: `low` / `high` / `max` (model default `high`), selectable
  per request or via `REASONING_EFFORT`
* Sampling per the model card: `temperature=1.0`, `top_p=1.0`, `min_p=0.005`
* MTP: the trunk GGUF has no embedded nextn head. The standalone
  `mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf` (3.53 GB) is required for
  speculation and is loaded with `--spec-draft-model`.

## Weights on disk

| File | Bytes | Notes |
|---|---:|---|
| `UD-Q4_K_XL/…-00001-of-00002.gguf` | 49,524,185,280 | default trunk shard 1 |
| `UD-Q4_K_XL/…-00002-of-00002.gguf` | 3,858,659,584 | default trunk shard 2 |
| `mtp/mtp-…-Q8_0.gguf` | 3,530,492,736 | standalone MTP drafter (required for MTP) |
| `mmproj/mmproj-F16.gguf` | 3,339,516,384 | vision encoder, optional (`VISION=1`) |
| **Total** | **60,252,853,984** | UD-Q4_K_XL + MTP + mmproj (~56.1 GiB) |

`QUANT=UD-Q8_K_XL` (~58 GB, two shards) is the higher-quality option in
`scripts/download_model.sh`; the MTP and mmproj files are shared.

## Layout

```
nemochonk-nano-95b-a7b/
├── runtime/vulkan/              upstream llama.cpp b13467 + Mesa RADV driver
│   ├── README.md                how the payload is assembled
│   └── MANIFEST.txt             provenance (git-ignored payload)
├── models/NemoChonk-Nano-95B-A7B-Preview-GGUF/
│   ├── UD-Q4_K_XL/              two trunk shards
│   ├── mtp/                     standalone Q8_0 MTP drafter
│   └── mmproj/                  F16 vision projector
├── scripts/
│   ├── download_model.sh        resumable parallel chunk downloader
│   ├── hf_parallel.py           chunked-HTTP helper
│   ├── run.sh                   llama.cpp server, foreground (port 8088)
│   ├── start.sh / stop.sh       detached start with health wait / stop
│   ├── status.sh                /health, /v1/models, process, GTT
│   ├── test_api.sh              plain chat + reasoning split + tool call
│   └── decode_speed.sh          API decode t/s + MTP acceptance
├── logs/
├── .ctx                         op_ctx.py-saved context override
└── opencode.jsonc               OpenCode provider "nemochonk-local"
```

`models/`, `runtime/vulkan/` binaries, `logs/` and `.ctx` are git-ignored.

## Setup

```bash
cd llm_set/nemochonk-nano-95b-a7b
./scripts/download_model.sh              # 60.25 GB total, resumable (or let start.sh fetch)
./scripts/start.sh                       # detached, waits for /health on 8088
./scripts/test_api.sh
./scripts/decode_speed.sh                # 250 tok x code/prose/agentic
```

`./scripts/start.sh` downloads missing weights automatically unless
`AUTO_DOWNLOAD=0`. Interrupted downloads resume from `*.gguf.parts/` chunks.
Common download options:

```bash
SKIP_VISION=1 ./scripts/download_model.sh      # skip the 3.34 GB mmproj
WORKERS=12 ./scripts/download_model.sh         # more connections if HF is slow
QUANT=UD-Q8_K_XL ./scripts/download_model.sh   # 58 GB, higher quality
```

For the full native context (auto-selects `UBATCH=1024` at 512K+):

```bash
./scripts/stop.sh
CTX=1048576 ./scripts/start.sh
```

Enable vision (needs the mmproj downloaded, i.e. not skipped):

```bash
VISION=1 ./scripts/start.sh
```

## Server flags (why)

| Flag | Reason |
|---|---|
| `-m <shard 1>` | llama.cpp loads the second shard automatically from the same folder |
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the Radeon 8060S iGPU |
| `-fa on` | flash attention |
| `--load-mode mmap --no-host --no-repack --fit off` | stream tensors from the GGUF, keep the requested context |
| `-c 262144 -b 8192 -ub 2048` | 256K daily window; `CTX>=524288` switches ubatch to 1024 (watchdog safety) |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV cache, keeps the 1M profile within the GTT pool |
| `-t 16 -tb 32 --cpu-strict 1` | measured best thread split on this SoC |
| `--parallel 1` | one agent gets the whole 262K/1M window |
| `--jinja --reasoning-format deepseek` | Mistral v15 template; thoughts split into `reasoning_content` |
| `--temp 1.0 --top-p 1.0 --min-p 0.005 --top-k 0` | model-card sampling |
| `--spec-type draft-mtp,ngram-mod` | standalone Q8_0 MTP head + n-gram drafting for repeated edits |
| `--spec-draft-model <mtp>` `--spec-draft-ngl 999` `--spec-draft-n-max 3` `--spec-draft-p-min 0.0` | MTP-3 default; the trunk cannot self-draft |
| `--cache-reuse 256` | cheap prefix/chunk reuse across turns |
| `--metrics` | Prometheus endpoint |
| `--mmproj <mmproj-F16.gguf>` | only when `VISION=1` (default `VISION=0`) |

Tunables in `run.sh`: `CTX`, `PORT` (8088), `QUANT` (UD-Q4_K_XL), `MODEL`,
`MODEL2`, `MTP_MODEL`, `MMPROJ`, `BATCH` (8192), `UBATCH` (auto 1024/2048),
`THREADS` (16), `THREADS_BATCH` (32), `NCMOE` (0), `HOST`, `ALIAS`
(`nemochonk-nano-95b-a7b`), `VISION` (0), `MTP` (1), `MTP_NMAX` (3),
`MTP_PMIN` (0.0), `MTP_NGRAM` (1), `KV_TYPE` (q8_0), `CACHE_REUSE` (256),
`REASONING_EFFORT` (unset = model default `high`), `REASONING_BUDGET` (-1).
`CTX` saved from `op_ctx.py` is read from `.ctx`; an explicit `CTX=...`
overrides it for one run.

## Measured speed (this host, 2026-12-19)

`scripts/decode_speed.sh`-style API requests: 250 generated tokens per prompt
class (code, prose, agentic rename edit), 262,144 ctx, q8_0 KV, MTP-3 unless
noted, one slot, single pass per class.

| Config | code t/s | prose t/s | agentic t/s | draft acceptance (code / prose / agentic) |
|---|---:|---:|---:|---|
| MTP off | 34.41 | 34.34 | 34.30 | — |
| **MTP n-max 2** | **40.18** | **31.28** | **42.52** | 71 % / 47 % / 77 % (mean len 2.42 / 1.95 / 2.54) |
| MTP n-max 2 + ngram-mod | 38.90 | 30.50 | 42.48 | 71 % / 47 % / 62 % (mean len 2.42 / 1.95 / 2.73) |
| MTP n-max 3 (plain) | 34.31 | 27.12 | 41.39 | 53 % / 34 % / 68 % (mean len 2.58 / 2.01 / 3.04) |
| MTP n-max 3 + ngram-mod *(default)* | 34.59 | 27.32 | 41.67 | 53 % / 34 % / 55 % (mean len 2.58 / 2.01 / 3.63) |
| MTP n-max 4 | 30.60 | 27.34 | 39.25 | 45 % / 33 % / 61 % |
| MTP n-max 5 | 27.14 | 11.85 | 16.60 | 40 % / 18 % / 52 % |

Takeaways:

* **MTP-2 without ngram-mod was the best MTP setting on all three prompt
  classes** (40.2 / 31.3 / 42.5 t/s): it beat MTP off on code and agentic
  edits while losing ~3 t/s on prose (34.3 with MTP off). The launcher default
  remains MTP-3 + ngram-mod (34.6 / 27.3 / 41.7); try
  `MTP_NMAX=2 MTP_NGRAM=0 ./scripts/start.sh` if code/prose throughput matters
  more than long copied edits.
* **MTP n-max 5 collapses** (prose acceptance drops to 18 %, decode 11.9 t/s);
  do not raise n-max past 4 on gfx1151.
* **ngram-mod changes little without long recitations** (it trades ~2–4 % on
  code/prose for slightly higher mean draft length on agentic edits).
* Post-sweep real traffic in `logs/llama-server.log` (162 requests, default
  MTP-3 + ngram-mod): prompt prefill **~490–530 t/s** on 1.7k–3.5k token
  prompts, long generations (1.0k–1.4k tokens) at **~29–34 t/s** with draft
  acceptance ~45–53 % and mean accepted length ~2.4.

MTP-3+ngram defaults are also what the stack was left serving in normal
agent use; deeper acceptance experiments are cheap to rerun with
`MTP_NMAX=2 MTP_NGRAM=0 ./scripts/start.sh && ./scripts/decode_speed.sh`.

## Long context (1M)

The default is 262,144 tokens. To serve the native 1M window, restart with
`CTX=1048576`; `run.sh` then picks `UBATCH=1024` automatically (2048 at depth
can trip the amdgpu compute-ring watchdog). Weights + q8_0 KV at 1M fit in the
120 GiB GTT pool, but stop the other big stacks first. `op_ctx.py` saves the
context for this folder in `.ctx` (git-ignored), which `run.sh` reads on the
next start, and syncs the OpenCode/Pi context windows.

## OpenCode

`opencode.jsonc` registers provider `nemochonk-local`, model
`nemochonk-nano-95b-a7b`, at `http://127.0.0.1:8088/v1`, advertising 262,144
context / 32,768 output and the reasoning-effort variants `fast` (`low`),
`deep` (`high`) and `max` (`max`). A second entry
`nemochonk-nano-95b-a7b-1m` advertises the 1M window for when the server was
started with `CTX=1048576`.

```bash
opencode run -m nemochonk-local/nemochonk-nano-95b-a7b "write a bash function that ..."
```

Requests can override effort per call via
`"chat_template_kwargs": {"reasoning_effort": "low"|"high"|"max"}`; the
server default is `high` (model card default) unless `REASONING_EFFORT` is
set when starting. `control.py` lists the stack on port 8088.

## Troubleshooting

* **`unknown model architecture: 'nemochonk'`** — runtime predates b13467.
  Rebuild/re-download `runtime/vulkan/` following `runtime/README.md`.
* **`MTP sidecar missing`** — the trunk has no embedded MTP head; download
  `models/…/mtp/mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf` via
  `./scripts/download_model.sh` (or start with `MTP=0` to disable speculation).
* **`mmproj missing`** — you started with `VISION=1` after a
  `SKIP_VISION=1` download; rerun `./scripts/download_model.sh` without
  `SKIP_VISION=1` or start with `VISION=0`.
* **`vk::DeviceLostError` / ring timeout at depth** — keep `UBATCH=1024` at
  512K+ (auto) and do not force 2048 for deep prompts.
* **OOM / very slow prefill at 1M** — stop the other stacks first; the GTT
  pool is shared. Keep q8_0 KV (`KV_TYPE=q8_0`).
* **No `reasoning_content`** — `--reasoning-format deepseek` plus `--jinja`
  are required; both are set in `run.sh`. If you override with a client-side
  template, reasoning may stay inline in `content`.
* **No tool calls** — the request must send a `tools` array; `test_api.sh`
  checks this path.
