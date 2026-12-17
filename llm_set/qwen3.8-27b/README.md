# Qwen3.8-27B (UD-Q4_K_XL) on Gufo + DFlash2 — fast coding

Official **Gufo** deployment of [Qwen3.8 27B](https://github.com/gufo-org/gufo/blob/main/docs/models/qwen3.8-27b.md)
for this box (AMD Strix Halo / Ryzen AI MAX+ 395, gfx1151, 128 GB unified
memory), tuned for **speed** in OpenCode.

This replaces the old `qwen3.8-27b-opencode` and `qwen3.8-27b-gufo` folders.
It uses the model Gufo installs and tests (`qwen27-q4`), not the third-party
OpenCode LoRA.

| | |
|---|---|
| Target | `qwen27-q4` → `Qwen3.8-27B-UD-Q4_K_XL.gguf` (16.45 GiB) |
| Speculation | DFlash2 (`Qwen3.8-27B-DFlash2-Q4_K_M.gguf`, ~1.14 GB) |
| Vision | `mmproj-BF16.gguf` (installed with the target) |
| Engine | Gufo v0.41.0 / ROCm, rootless Podman |
| Port | **8082** (loopback) |
| Served alias | `qwen3.8-27b` |
| Container | `gufo-qwen27` |
| Context | **262144** = 256K native minimum |
| Sessions | **1** to prioritize a single generation; set `SESSIONS=2` for overlap |
| Thinking | **off** (`THINK=on` to enable) |
| Weights | `models/qwen27-q4/` (git-ignored) |

Q4_K_XL is the fastest official target. Gufo's Strix Halo numbers: **648.89 t/s
prefill**, up to **71.55 t/s** decode with DFlash2 on repetitive/code output,
versus 479 t/s / 16.4 t/s for Q8. The whole install (target + draft + mmproj)
is ~19.7 GB.

Measured on this host at 32K: **57.5 t/s decode** on a 400-token code answer,
**47.1 t/s** on a tool call (79 % draft acceptance), and **301 t/s** prefill on
a 288-token prompt. Repeated agent prefixes hit the prompt cache and prefill 0
tokens. The launcher retains the 256K context floor; at deep prompt positions,
prefill/decode slow, but the full window fits:
Gufo reports ~40 GiB peak for one Q4 session at 262144 ctx with a 1 GiB cache,
so two sessions plus the host prompt cache still fit the 122 GiB unified pool.

### Local speed recheck (2026-12-16)

Gufo 0.41.0, Q4_K_XL + DFlash2, thinking off, 256K context. One 256-token
generation per prompt; these are quick smoke measurements, not a multi-run
benchmark:

| Prompt | Decode | DFlash2 acceptance |
|---|---:|---:|
| Shallow, novel numbered tips | 32.0 t/s | 43.2% |
| ~7.2K-token prompt, 6,144 tokens restored from cache | 34.4 t/s | 51.5% |

Repeating the shallow case with `SESSIONS=1` also measured 32.0 t/s: one session
does not improve isolated single-request throughput, but it prevents concurrent
generations sharing the memory bus. The max-fast default uses one session for
single-user latency; set `SESSIONS=2` when overlap matters more. Earlier logs
around 100K context were ~17–27 t/s, with DFlash2 active; those sessions also
had another model resident. The 256K setting preserves long-context capacity;
actual prompt depth, rather than the configured ceiling alone, drives the
long-context slowdown. Keep the GPU to one generating model.

## Quick start

```bash
cd llm_set/qwen3.8-27b

./scripts/download_model.sh   # first run only (~19.7 GB)
./scripts/start.sh            # download if needed, start, wait for /health
./scripts/status.sh           # health, model id, container stats, props
./scripts/test_api.sh         # chat + tool-call smoke test
./scripts/stop.sh
```

From `llm_set/`:

```bash
./control.py status
./control.py start qwen3.8-27b
./control.py stop  qwen3.8-27b
```

## OpenCode

Use `opencode.jsonc` as your project or global config (or start OpenCode from
this folder). It defines provider `qwen27-local` and model
`qwen27-local/qwen3.8-27b` with 256K context, 8K output and
`reasoningEffort: "none"` so turns stay fast.

```bash
opencode run --model qwen27-local/qwen3.8-27b "refactor this function"
```

## Speed settings

| Flag | Why |
|---|---|
| `qwen27-q4` target | ~2× faster decode than Q8, 1.35× faster prefill |
| `--speculative dflash2` | draft proposes tokens; target verifies them in one pass |
| `--context 262144` | preserve full native context; actual prompt depth still affects speed |
| `--sessions 1` | prioritizes one decode and avoids parallel bandwidth contention |
| `--think off` | no reasoning tokens; the fastest responses |

Tunables (environment):

```bash
SESSIONS=2 ./scripts/start.sh       # allow overlapping requests (may share bandwidth)
THINK=on ./scripts/start.sh         # enable reasoning
DFLASH=0 ./scripts/start.sh         # plain AR baseline (~12 t/s)
PORT=8092 ./scripts/start.sh        # avoid a port conflict
MODEL_ID=qwen27-q8 ./scripts/download_model.sh
MODEL=qwen27-q8 DRAFT=/models/qwen27-q8/Qwen3.8-27B-DFlash2-Q4_K_M.gguf \
  ./scripts/start.sh                # Q8 target instead (slower, higher quality)
```

Gufo also keeps a host-RAM prompt cache, so warm OpenCode prefixes cost almost
no prefill; it is on by default.

## Layout

```
qwen3.8-27b/
├── scripts/
│   ├── gufo.sh           Gufo CLI in the runtime container
│   ├── download_model.sh gufo model install qwen27-q4
│   ├── run_server.sh     foreground server (port 8082)
│   ├── start.sh          detached start + health wait
│   ├── stop.sh           remove container + wrapper
│   ├── status.sh         health, model, container stats, props
│   └── test_api.sh       chat + tool-call smoke test
├── models/               Gufo model store (git-ignored)
├── logs/                 server/install logs
└── opencode.jsonc        OpenCode provider "qwen27-local"
```

## License

Weights: Apache 2.0 (Qwen3.8-27B). Gufo is MIT; see the Gufo repository.
