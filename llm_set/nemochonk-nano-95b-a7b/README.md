# NemoChonk Nano 95B-A7B (Mistral 5 Nano Preview) — llama.cpp/Vulkan

Mistral's **NemoChonk-Nano-95B-A7B-Preview** on AMD Strix Halo / Ryzen AI MAX+
395 (gfx1151, 128 GB unified memory): **95.2B total / 6.7B active MoE**,
hybrid **GDP linear + DSA sparse attention**, native **1M-token** context,
multimodal input (text + image, text output), separate **MTP** drafter.
Trained jointly with NVIDIA through the Nemotron Coalition. License: **Mistral
5 Ecosystem Open-Weight License** (not Apache/MIT).

**Default profile:** UD-Q4_K_XL (two shards, 53.4 GB) + standalone Q8_0 MTP
drafter (3.53 GB) + optional F16 mmproj (3.34 GB), q8_0 KV, MTP-3 +
`ngram-mod`, text-only (`VISION=0`). Served context comes from `.ctx` (launcher
fallback 262144; `op_ctx set nemochonk 1M` for native 1M). Keep other large
stacks stopped: the 120 GiB GTT pool is shared.

> **Runtime caveat.** `nemochonk` architecture and standalone MTP landed in
> upstream llama.cpp **b13467** (`ef5421c58`, 2026-12-18). `runtime/vulkan/`
> ships that release with the bundled Mesa RADV driver reused from Qwen4;
> older payloads reject the model. See `runtime/README.md` to rebuild.

## The model

* Repo: `mistralai/NemoChonk-Nano-95B-A7B-Preview`; GGUF mirror
  `unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF`
* Architecture: hybrid GDP (Gated Delta Product) linear + DSA sparse attention;
  tokenizer n4-v6 (~262k vocab)
* Modalities: text + image input, text output (`mmproj-F16.gguf`, optional)
* Reasoning effort: `low` / `high` / `max` (default `high`), per request or
  `REASONING_EFFORT`
* Sampling: `temperature=1.0`, `top_p=1.0`, `min_p=0.005`
* MTP: trunk has no embedded nextn head; standalone Q8_0 sidecar is required
  for speculation (`--spec-draft-model`).

## Weights on disk

| File | Bytes | Notes |
|---|---:|---|
| `UD-Q4_K_XL/...-00001-of-00002.gguf` | 49,524,185,280 | default shard 1 |
| `UD-Q4_K_XL/...-00002-of-00002.gguf` | 3,858,659,584 | default shard 2 |
| `mtp/mtp-...-Q8_0.gguf` | 3,530,492,736 | standalone MTP drafter |
| `mmproj/mmproj-F16.gguf` | 3,339,516,384 | vision, optional |
| **Total** | **60,252,853,984** | ~56.1 GiB |

`QUANT=UD-Q8_K_XL` (~58 GB, two shards) is the higher-quality option; MTP and
mmproj are shared.

## Layout

```
nemochonk-nano-95b-a7b/
├── runtime/vulkan/              llama.cpp b13467 + RADV (README/MANIFEST)
├── models/NemoChonk-Nano-95B-A7B-Preview-GGUF/{UD-Q4_K_XL,mtp,mmproj}/
├── scripts/
│   ├── download_model.sh        resumable parallel chunk downloader
│   ├── hf_parallel.py           chunk helper
│   ├── run.sh                   foreground server (8088)
│   ├── start.sh / stop.sh       daemon + health wait
│   ├── status.sh                /health, /v1/models, process, GTT
│   ├── test_api.sh              chat + reasoning + tool call
│   └── decode_speed.sh          decode + MTP acceptance
├── logs/
├── .ctx                         op_ctx.py-managed context
└── opencode.jsonc               OpenCode provider "nemochonk-local"
```

`models/`, `runtime/vulkan/` binaries, `logs/` and `.ctx` are git-ignored.

## Setup

```bash
cd llm_set/nemochonk-nano-95b-a7b
./scripts/download_model.sh              # 60.25 GB, resumable
./scripts/start.sh                       # detached, waits for /health on 8088
./scripts/test_api.sh
./scripts/decode_speed.sh                # 250 tok x code/prose/agentic
```

`start.sh` auto-downloads unless `AUTO_DOWNLOAD=0`; downloads resume from
`*.gguf.parts/`. Options: `SKIP_VISION=1`, `WORKERS=12`,
`QUANT=UD-Q8_K_XL`. Use `op_ctx set nemochonk 1M --restart` (or
`CTX=1048576 ./scripts/start.sh`) for 1M; `VISION=1` enables vision.

## Server flags

| Flag | Reason |
|---|---|
| `-m <shard 1>` | llama.cpp loads shard 2 automatically |
| `-ngl 999 --n-cpu-moe 0` | all layers/experts on Radeon 8060S |
| `-fa on` | flash attention |
| `--load-mode mmap --no-host --no-repack --fit off` | stream GGUF; keep context |
| `-c <ctx> -b 8192 -ub 2048` | window from `.ctx`; `CTX>=524288` → ubatch 1024 |
| `-ctk q8_0 -ctv q8_0` | 8-bit KV; keeps 1M within GTT |
| `-t 16 -tb 32 --cpu-strict 1` | measured best thread split |
| `--parallel 1` | one agent owns 262K/1M window |
| `--jinja --reasoning-format deepseek` | Mistral v15 template + `reasoning_content` |
| `--temp 1.0 --top-p 1.0 --min-p 0.005 --top-k 0` | model-card sampling |
| `--spec-type draft-mtp,ngram-mod` | standalone MTP + ngram drafting |
| `--spec-draft-model <mtp> --spec-draft-ngl 999 --spec-draft-n-max 3 --spec-draft-p-min 0.0` | MTP-3 default |
| `--cache-reuse 256` | prefix/chunk reuse across turns |
| `--metrics`; `--mmproj <mmproj>` | metrics; mmproj only with `VISION=1` |

Tunables: `CTX`, `PORT` (8088), `QUANT` (UD-Q4_K_XL), `MODEL`, `MODEL2`,
`MTP_MODEL`, `MMPROJ`, `BATCH` (8192), `UBATCH` (auto 1024/2048), `THREADS`
(16), `THREADS_BATCH` (32), `NCMOE` (0), `HOST`, `ALIAS`
(`nemochonk-nano-95b-a7b`), `VISION` (0), `MTP` (1), `MTP_NMAX` (3),
`MTP_PMIN` (0.0), `MTP_NGRAM` (1), `KV_TYPE` (q8_0), `CACHE_REUSE` (256),
`REASONING_EFFORT` (unset = `high`), `REASONING_BUDGET` (-1). `.ctx` is read
automatically (explicit `CTX=...` overrides one run).

## Measured speed (2026-12-19)

250 generated tokens/class, 262,144 ctx, q8_0 KV, one slot, single pass.

| Config | code | prose | agentic | draft acceptance |
|---|---:|---:|---:|---|
| MTP off | 34.41 | 34.34 | 34.30 | — |
| **MTP n-max 2** | **40.18** | **31.28** | **42.52** | 71% / 47% / 77% |
| MTP n-max 2 + ngram-mod | 38.90 | 30.50 | 42.48 | 71% / 47% / 62% |
| MTP n-max 3 plain | 34.31 | 27.12 | 41.39 | 53% / 34% / 68% |
| MTP n-max 3 + ngram-mod (default) | 34.59 | 27.32 | 41.67 | 53% / 34% / 55% |
| MTP n-max 4 | 30.60 | 27.34 | 39.25 | 45% / 33% / 61% |
| MTP n-max 5 | 27.14 | 11.85 | 16.60 | 40% / 18% / 52% |

MTP-2 without ngram-mod won all three classes; default stayed MTP-3+ngram for
long copied edits (`MTP_NMAX=2 MTP_NGRAM=0` is one restart away). n-max 5
collapses (prose acceptance 18%). Real traffic (162 requests, default):
~490–530 t/s prefill on 1.7k–3.5k prompts, ~29–34 t/s decode on 1.0k–1.4k
generations, ~45–53% acceptance.

## Long context & clients

At 1M, stop other big stacks first; `run.sh` auto-selects `UBATCH=1024` at
512K+. `op_ctx.py` writes `.ctx` and syncs OpenCode/Pi context windows.
Provider `nemochonk-local`, model `nemochonk-nano-95b-a7b` at
`http://127.0.0.1:8088/v1`, with reasoning variants `fast` (`low`), `deep`
(`high`), `max` (`max`); `opencode.jsonc` also has a `-1m` alias entry.

```bash
opencode run -m nemochonk-local/nemochonk-nano-95b-a7b "write a bash function that ..."
```

Per-request effort:
`{"chat_template_kwargs":{"reasoning_effort":"low"|"high"|"max"}}`; server
default `high`. `control.py` lists it as model 10 on port 8088.

## Troubleshooting

* **`unknown model architecture: 'nemochonk'`** — runtime predates b13467;
  update/recreate `runtime/vulkan/` per `runtime/README.md`.
* **MTP sidecar missing** — run `download_model.sh`, or `MTP=0` to disable.
* **mmproj missing** — rerun downloader without `SKIP_VISION=1`, or `VISION=0`.
* **`vk::DeviceLostError`/ring timeout** — keep `UBATCH=1024` at 512K+.
* **OOM/slow prefill at 1M** — stop other stacks; keep `KV_TYPE=q8_0`.
* **No `reasoning_content`** — keep `--reasoning-format deepseek --jinja`.
* **No tool calls** — client must send a `tools` array.
