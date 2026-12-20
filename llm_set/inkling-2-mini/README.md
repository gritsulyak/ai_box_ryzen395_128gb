# Inkling-2-Mini — Gufo/ROCm with Vulkan/llama.cpp fallback

Thinking Machines Lab's **26.2B MoE "mini"** on AMD Strix Halo / Ryzen AI
MAX+ 395 (gfx1151, 128 GB unified memory): a **looped transformer** (24 weight
layers, middle 12 applied three times = 48 layer applications/token; 8 of 128
experts routed/layer; 3.4B active / ~5.4B effective). Hybrid local/global
attention, text + images, **1M-token native context**. Apache 2.0.

**Default engine:** Gufo v0.40.0 (ROCm) with built-in `inkling2` extension,
reading Unsloth's looped GGUF directly, served as `inkling-2-mini` with
UD-Q4_K_XL + DFlash2. Fallback: bundled mainline llama.cpp b13004 Vulkan
(`inkling2_loop`, needs the `mainline/` layout). Port **8084**; provider
`inkling-local`, model `inkling-2-mini`.

## Model and files

* Repos: `thinkingmachines/Inkling-2-Mini` (base), `unsloth/Inkling-2-Mini-GGUF`
* Default quant: **UD-Q4_K_XL** 17.63 GB (98.0% top-1 agreement with
  UD-Q8_K_XL, mean KLD 0.0107)
* Vision projectors: `mmproj-BF16.gguf` (Gufo) / `mmproj-F16.gguf` (llama.cpp),
  0.64 GB each
* Gufo drafter: `Inkling-2-Mini-DFlash2-Q4_K_M.gguf` (0.30 GB, default);
  `SPEC=off` disables. Fallback uses `dspark-Inkling-2-Mini-Q8_0.gguf`.
* Sampling: `temperature=1.0`, no truncation (`top_p=1.0`, `top_k=0`,
  `min_p=0.0`). Reasoning on by default (`none|minimal|low|medium|high|xhigh|max`);
  thinking returns in `reasoning_content`. Minimum effort does not fully disable.
* Context: served from `.ctx` (launcher fallback 262144);
  `op_ctx set inkling 1M` for native 1M (`CTX=0` on Gufo means native).

> The model card warns about long reasoning loops. Keep `max_tokens` bounded;
> `REASONING_BUDGET=8192` is a useful cap.

Two layouts are not interchangeable:

| Folder | Layout | Used by |
|---|---|---|
| `UD-Q4_K_XL/Inkling-2-Mini-UD-Q4_K_XL.gguf` | Unsloth looped | Gufo (default), Unsloth Studio |
| `UD-Q4_K_XL/mainline/Inkling-2-Mini-UD-Q4_K_XL.gguf` | mainline `inkling2_loop` | `ENGINE=llama` (b13004) |

Mainline needs b12611+ (PR #32704); bundled b13004 qualifies. Gufo uses its
dedicated DFlash2 drafter (`gufo-org/Inkling-2-Mini-DFlash2-GGUF`); the
llama.cpp fallback uses the Unsloth/mainline DSpark drafter.

## Layout

```
inkling-2-mini/
├── runtime/vulkan/          mainline llama.cpp b13004 (Vulkan)
├── models/Inkling-2-Mini-GGUF/UD-Q4_K_XL/
│   ├── Inkling-2-Mini-UD-Q4_K_XL.gguf              # Gufo looped layout
│   ├── mmproj-BF16.gguf / mmproj-F16.gguf
│   ├── Inkling-2-Mini-DFlash2-Q4_K_M.gguf          # Gufo drafter
│   └── mainline/{Inkling-2-Mini-UD-Q4_K_XL.gguf,dspark-Inkling-2-Mini-Q8_0.gguf}
├── scripts/
│   ├── download_model.sh    ONLY=all|gufo|llama|dflash2
│   ├── run_gufo.sh          default server (8084)
│   ├── run.sh               fallback llama.cpp server
│   ├── start.sh / stop.sh   ENGINE=gufo|llama
│   ├── status.sh / test_api.sh / decode_speed.sh / bench.sh
├── logs/
└── opencode.jsonc           provider "inkling-local"
```

## Setup

```bash
cd llm_set/inkling-2-mini
./scripts/download_model.sh               # both layouts + projectors + drafters
ONLY=dflash2 ./scripts/download_model.sh  # just Gufo DFlash2 (~300 MB)
./scripts/start.sh                        # Gufo, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
./scripts/stop.sh && ENGINE=llama ./scripts/start.sh   # fallback
./scripts/stop.sh && ./scripts/start.sh                 # back to Gufo
```

Quick 2026-12-16 smoke test (Gufo DFlash2, minimal reasoning, 64-token
generations): code **97.6 t/s** / 79.3% acceptance; prose **81.5 t/s** / 65.6%;
agentic edit **123.4 t/s** / 89.5%. Old ~30 t/s logs were at 70–84k context with
no speculation, not a controlled A/B.

## Flags

Gufo defaults: Unsloth looped model read directly, `--speculative dflash2`,
`--context <ctx>`, `--preserve-thinking on`, model-card sampling,
`--reasoning-effort high` (template default 0.9; lower for shorter turns),
read-only `/models` mount.

`run_gufo.sh` tunables: `IMAGE`, `CTX`, `SESSIONS`, `PORT`, `QUANT`, `ALIAS`,
`SPEC`, `REASONING_EFFORT`, `REASONING_BUDGET`, `PRESERVE_THINKING`,
`CACHE_RAM_BYTES`, `CACHE_DISK`, `CACHE_DISK_BYTES`, `VISION=1`,
`CONTAINER_NAME`. Container gets GPU devices only (no NPU).

Fallback llama.cpp flags: `-ngl 999 --no-mmap`, `-fa on --no-repack --fit off`,
`-ctk q8_0 -ctv q8_0`, `-b 4096 -ub 2048`, `--parallel 1`, `--jinja`, model-card
sampling, DSpark (`--spec-type draft-dspark --spec-draft-n-max 5`,
`ENGINE=llama SPEC=dspark`). Tunables: `CTX`, `PORT`, `QUANT`, `BATCH`,
`UBATCH`, `THREADS`, `THREADS_BATCH`, `NGL`, `ALIAS`, `KV_TYPE`, `VISION=1`,
`SPEC`, `SPEC_NMAX`, `NGLD`, `REASONING_FORMAT`. Fallback keeps q8_0 KV at all
depths; set `KV_TYPE=q4_0` explicitly if needed.

Other quants: `QUANT=UD-Q8_K_XL` (22.87 GB/layout, best quality) or
`QUANT=UD-Q4_K_M` (16.61 GB, nearly same KLD); pass the same variable to
`download_model.sh` and `start.sh`.

## OpenCode / Pi

Provider `inkling-local`, model `inkling-2-mini` at
`http://127.0.0.1:8084/v1`; `.ctx` is synced to OpenCode and Pi by `op_ctx.py`.

```bash
opencode run -m inkling-local/inkling-2-mini "write a bash function that ..."
```

One server at a time on the shared GPU pool with Ornith/Flash-Next/Qwen27/Qwen4/
Halogen.

## Troubleshooting

* **`unknown model architecture: 'inkling2_loop'`** — `ENGINE=llama` pointed at
  the root Unsloth file or runtime is older than b12611; use `mainline/...` and
  the bundled b13004.
* **`tensor 'markov_w1.weight' has wrong shape`** — old Unsloth drafter; use
  `Mainline_Support/dspark-...-Q8_0.gguf_file` (downloader renames it).
* **Reasoning loops / endless self-checks** — cap `REASONING_BUDGET` and
  `max_tokens`.
* **Slow first token** — `UD-Q4_K_XL` is one 17.6 GB file loaded with
  `--no-mmap`; lower `CTX` or `UBATCH=1024` if RAM is tight.
* **Port in use** — `PORT=8090 ./scripts/start.sh`.
* **Gufo container line** — `podman logs -f gufo-inkling`; fallback log is
  `logs/llama-server.log`.
