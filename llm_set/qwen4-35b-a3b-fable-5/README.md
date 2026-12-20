# Qwen4-35B-A3B Fable-5 Coding Distill — Vulkan/llama.cpp

Coding/debugging fine-tune of Qwen4-35B-A3B on AMD Strix Halo / Ryzen AI MAX+
395 (gfx1151, 128 GB unified memory), port **8087**. Same `qwen4exp`
architecture: 35B total / **3B active MoE**, hybrid Gated-DeltaNet + sparse
attention, embedded MTP head.

## Model

* Repo: `banyohavlusu23/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF` (base
  `Qwen/Qwen4-35B-A3B`, Apache 2.0; 1-epoch LoRA on Fable-5 coding/debugging
  traces, merged into BF16 then quantized)
* Default quant: **Q4_K_M** single file, 21,997,876,448 bytes (22.00 GB)
* **Engram/PLE table required**: Fable-5 GGUFs omit the frozen 20.5B-value table.
  `download_model.sh` hard-links the IQ4_NL table from
  `../qwen4-35b-a3b/models/.../Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf`
  into `models/.../engram/` (~11.5 GB, no extra disk) and `run.sh` passes it
  with `--ple`. Optional `mmproj-F16.gguf` is also hard-linked (`VISION=1`).
* Architecture: 40 layers + 1 MTP, 256 experts / 8 routed + 1 shared, native
  context 1M. Reasoning (`<think>` → `reasoning_content`); sampling temp 1.0,
  top-p 0.95, top-k 20, min-p 0.0.

## Layout

```
qwen4-35b-a3b-fable-5/
├── runtime/vulkan/          llama.cpp b13004 (hard-linked with base Qwen4)
├── models/…-Fable-5-Coding-Distilled-GGUF/
│   ├── …-Q4_K_M.gguf
│   ├── engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf   # hard-link, required
│   └── mmproj-F16.gguf                           # optional vision
├── scripts/                 download/run/start/stop/status/test_api/decode_speed
├── logs/
└── opencode.jsonc           provider "qwen4fable-local"
```

## Setup

```bash
cd llm_set/qwen4-35b-a3b-fable-5
./scripts/download_model.sh     # 22.0 GB + engram hard-link, resumable
./scripts/start.sh              # waits for /health on 8087
./scripts/test_api.sh
./scripts/decode_speed.sh
```

## Flags

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers/experts on iGPU |
| `--ple <engram>` + `-ot per_layer_token_embd.weight=CPU` | required table in host RAM (16 rows/token) |
| `--load-mode mmap --no-host --no-repack --fit off` | stream GGUF; keep engram mapped |
| `-fa on -ctk q8_0 -ctv q8_0` | flash attention + 8-bit KV |
| `-b 8192 -ub 2048` | fast shallow prefill; auto 1024 at `CTX >= 524288` |
| `-t 16 -tb 32 --cpu-strict 1` | host threads for prefill/engram gather |
| `--parallel 1` | required for long-context correctness |
| `--cache-reuse 256` | prefix reuse (runtime disables if unsupported) |
| `--jinja --reasoning-format deepseek` | Qwen4 tool XML + `reasoning_content` |
| `--spec-type draft-mtp,ngram-mod --spec-draft-n-max 3 --spec-draft-p-min 0.0` | fastest Qwen4 configuration |
| `--spec-draft-mtp-vocab 65536` | only if fork binary advertises it; b13004 omits it |

Tunables: `QUANT`, `MODEL`, `ENGRAM`, `MMPROJ`, `CTX`, `PORT`, `BATCH`,
`UBATCH`, `THREADS`, `THREADS_BATCH`, `NCMOE`, `ALIAS`, `TEMPLATE`, `VISION=1`,
`CACHE_REUSE`, `MTP=0`, `MTP_NMAX`, `MTP_PMIN`, `MTP_VOCAB`, `MTP_NGRAM=0`,
`REASONING_EFFORT`, `REASONING_BUDGET`. `.ctx` is managed by `op_ctx.py`; an
explicit `CTX=...` overrides one run. Use `REASONING_EFFORT=low` (OpenCode
`fast` variant) or `REASONING_BUDGET=8192` for shorter turns.

Long context: native 1M; `op_ctx set fable5 1M --restart` (auto `UBATCH=1024`).
The base Qwen4 stack passed a 695k-token bug-fix test at ~30 t/s decode.

## OpenCode / Pi

Registered globally in OpenCode (`qwen4fable-local/qwen4-fable-5`,
`http://127.0.0.1:8087/v1`) and Pi; `.ctx` syncs both via `op_ctx.py`. The
stack-local `opencode.jsonc` adds `fast`/`deep` variants and a `-1m` alias.

```bash
opencode run -m qwen4fable-local/qwen4-fable-5 "write a bash function that ..."
pi --provider qwen4fable-local --model qwen4-fable-5 "write a bash function that ..."
```

## Benchmarks (2026-12-19)

Q4_K_M + IQ4_NL engram, b13004 Vulkan, 262,144 ctx, q8_0 KV, MTP + ngram-mod
(n-max 3, p-min 0), one slot, base Qwen4 Gufo stopped. 250 output tokens
(code/prose), 134 for agentic rename.

| Workload | Single-pass runs | RUNS=3 avg |
|---|---:|---:|
| code | 96.1 / 92.1 / 109.7 / 102.4 t/s | 205.3 (108.7 / 175.9 / 331.5) |
| prose | 73.1 / 84.4 / 76.2 / 73.8 t/s | 74.5 (71.7 / 80.5 / 71.2) |
| agentic rename | 148.2 / 147.0 / 99.8 / 148.3 t/s | 148.6 (148.6 / 148.7 / 148.4) |

Typical code ~92–110 t/s, prose ~73–84 t/s; high RUNS=3 code averages come from
`ngram-mod` copying 15–50-token in-context spans. Agentic rename hits the same
fast path (~148 t/s, mean accepted draft 21.8); without long copy ~100 t/s.
Short prefill: 42-tok ~232 t/s, 168-tok ~567 t/s; deep prefill not re-run.
Memory: 30.2 GiB GTT at 262,144 ctx, RSS ~3.0 GB; shared 11.5 GB engram table.
`test_api.sh`, OpenCode and Pi round-trips pass; log confirms MTP initialized
and notes `--cache-reuse` unsupported on this hybrid context.

MTP A/B (code/prose/agentic): n-max 2 97.4/75.0/97.2; **n-max 3 (default)
205.3/74.5/148.6**; n-max 4 114.2/77.6/137.4; n-max 4 p-min 0.6
102.0/68.3/103.2. `n-max 3`, `p-min 0` remains best.

## Other quants

`QUANT=Q6_K` (30.5 GB), `IQ4_XS` (19.7 GB), `Q3_K_M` (17.4 GB), `Q8_0` (39.6 GB,
larger PLE table best; IQ4_NL also loads). Pass `QUANT` to both
`download_model.sh` and `run.sh`/`start.sh`.
