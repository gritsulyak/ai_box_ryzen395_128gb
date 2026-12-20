# Qwen3.8-27B (UD-Q4_K_XL) on Gufo + DFlash2

Official [Gufo](https://github.com/gufo-org/gufo/blob/main/docs/models/qwen3.8-27b.md)
deployment for AMD Strix Halo / Ryzen AI MAX+ 395 (gfx1151, 128 GB unified
memory), tuned for speed in OpenCode. Uses the Gufo-tested `qwen27-q4` model,
not the third-party OpenCode LoRA.

| | |
|---|---|
| Target | `qwen27-q4` → `Qwen3.8-27B-UD-Q4_K_XL.gguf` (16.45 GiB) |
| Speculation | DFlash2 (`Qwen3.8-27B-DFlash2-Q4_K_M.gguf`, ~1.14 GB) |
| Vision | `mmproj-BF16.gguf` (installed with target) |
| Engine | Gufo v0.41.0 / ROCm, rootless Podman |
| Port / alias / container | **8082** / `qwen3.8-27b` / `gufo-qwen27` |
| Context | `.ctx` via `op_ctx.py` (launcher fallback 262144; 256K native) |
| Sessions / thinking | `1` (set `SESSIONS=2` for overlap); thinking **off** (`THINK=on` to enable) |
| Weights | `models/qwen27-q4/` (git-ignored) |

Q4_K_XL is the fastest official target: Gufo reference **648.89 t/s prefill**,
up to **71.55 t/s** decode with DFlash2 (Q8: 479 t/s / 16.4 t/s). Whole install
~19.7 GB. Measured on this host at 32K: **57.5 t/s decode** on a 400-token code
answer, **47.1 t/s** tool call (79% acceptance), **301 t/s** prefill on a
288-token prompt; repeated prefixes hit prompt cache (0 prefill tokens). Gufo
reports ~40 GiB peak for one Q4 session at 262144 ctx.

Recheck 2026-12-16 (Gufo 0.41.0, thinking off, 256-token quick generations):
shallow 32.0 t/s / 43.2% acceptance; ~7.2K prompt with 6,144 cached tokens
34.4 t/s / 51.5%. `SESSIONS=1` prevents concurrent generations sharing the
memory bus. Earlier ~17–27 t/s logs at ~100K had another model resident; prompt
depth, not only the configured ceiling, drives long-context slowdown.

## Quick start

```bash
cd llm_set/qwen3.8-27b
./scripts/download_model.sh   # first run only (~19.7 GB)
./scripts/start.sh            # download if needed, start, wait /health
./scripts/status.sh
./scripts/test_api.sh
./scripts/stop.sh
```

From `llm_set/`: `./control.py status`, `./control.py start qwen3.8-27b`,
`./control.py stop qwen3.8-27b`; `op_ctx set qwen27 64K` changes context.

## OpenCode / Pi

Provider `qwen27-local`, model `qwen3.8-27b` at `http://127.0.0.1:8082/v1`;
`.ctx` is synced to OpenCode and Pi by `op_ctx.py` (8K output,
`reasoningEffort: "none"` so turns stay fast).

```bash
opencode run --model qwen27-local/qwen3.8-27b "refactor this function"
```

## Settings

| Flag | Why |
|---|---|
| `qwen27-q4` target | ~2× faster decode than Q8, 1.35× faster prefill |
| `--speculative dflash2` | draft tokens verified in one target pass |
| `--context <ctx>` | window from `.ctx`; actual prompt depth still affects speed |
| `--sessions 1` | one decode, no parallel bandwidth contention |
| `--think off` | no reasoning tokens; fastest responses |

```bash
SESSIONS=2 ./scripts/start.sh       # overlapping requests
THINK=on ./scripts/start.sh         # enable reasoning
DFLASH=0 ./scripts/start.sh         # plain AR baseline (~12 t/s)
PORT=8092 ./scripts/start.sh        # free port
MODEL_ID=qwen27-q8 ./scripts/download_model.sh
MODEL=qwen27-q8 DRAFT=/models/qwen27-q8/Qwen3.8-27B-DFlash2-Q4_K_M.gguf \
  ./scripts/start.sh                # Q8 target (slower, higher quality)
```

Gufo keeps a host-RAM prompt cache, so warm OpenCode prefixes cost almost no
prefill; it is on by default.

## Layout

```
qwen3.8-27b/
├── scripts/               gufo.sh, download_model.sh, run_server.sh, start/stop/status/test_api
├── models/                Gufo model store (git-ignored)
├── logs/
└── opencode.jsonc         provider "qwen27-local"
```

Weights: Apache 2.0 (Qwen3.8-27B). Gufo is MIT.
