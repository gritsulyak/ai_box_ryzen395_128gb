# Qwen4-35B-A3B Fable-5 Coding Distill — local Vulkan/llama.cpp

Coding/debugging fine-tune of Qwen4-35B-A3B on this machine (AMD Strix Halo /
Ryzen AI MAX+ 395, gfx1151, 128 GB unified memory), served on port **8087**.
Same `qwen4exp` architecture as the base Qwen4 stack: 35B total / **3B active**
MoE, hybrid Gated-DeltaNet + sparse attention, embedded MTP draft head.

---

## The model

* Repo: `banyohavlusu23/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF`
  (base `Qwen/Qwen4-35B-A3B`, Apache 2.0; 1-epoch LoRA on Fable-5 coding/
  debugging traces, merged into BF16 and quantized)
* Default quant: **Q4_K_M**, single file (21,997,876,448 bytes / 22.00 GB)
  `Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF-Q4_K_M.gguf`
* **Engram/PLE table required**: the Fable-5 GGUFs omit the frozen 20.5B-value
  n-gram table. Downloading `scripts/download_model.sh` hard-links the existing
  IQ4_NL table from `../qwen4-35b-a3b/models/Qwen4-35B-A3B-GGUF/UD-Q4_K_XL/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf`
  into `models/.../engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf` (~11.5 GB, no
  extra disk) and `run.sh` passes it with `--ple`. It works directly with the
  base Qwen4 stack as documented by the model card; the optional `mmproj-F16.gguf`
  is also hard-linked from there (`VISION=1` to enable).
* Architecture: `qwen4exp`, 40 layers + 1 MTP layer, 256 experts / 8 routed +
  1 shared, native context 1,048,576 (served at 262,144 by default, `CTX` tunable).
* Reasoning model (`<think>…</think>` → `reasoning_content`); sampling per the
  model card: `temperature=1.0`, `top_p=0.95`, `top_k=20`, `min_p=0.0`.

## Layout

```
qwen4-35b-a3b-fable-5/
├── runtime/vulkan/          llama.cpp b13004 (hard-linked with base Qwen4 stack)
├── models/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF/
│   ├── Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF-Q4_K_M.gguf
│   ├── engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf        # hard-link, required
│   └── mmproj-F16.gguf                                # optional vision
├── scripts/
│   ├── download_model.sh    resumable parallel download + engram hard-link
│   ├── run.sh               llama.cpp server, foreground (port 8087)
│   ├── start.sh / stop.sh   background daemon + health wait
│   ├── status.sh            health, model, process, GTT
│   ├── test_api.sh          chat + reasoning + tool-call smoke test
│   └── decode_speed.sh      API decode t/s + MTP acceptance (server stays up)
├── logs/
└── opencode.jsonc           OpenCode provider "qwen4fable-local"
```

## Setup

```bash
cd llm_set/qwen4-35b-a3b-fable-5
./scripts/download_model.sh     # 22.0 GB + engram hard-link, resumable
./scripts/start.sh              # background Vulkan server, waits for /health
./scripts/test_api.sh
./scripts/decode_speed.sh
```

## Best-speed server flags (why)

Tuned from the measured best Qwen4-35B-A3B Vulkan profile on this host and
re-verified on this fine-tune (see Benchmarks below):

| Flag | Reason |
|---|---|
| `-ngl 999 --n-cpu-moe 0` | all layers and experts on the iGPU |
| `--ple <engram>` + `-ot per_layer_token_embd.weight=CPU` | required Qwen4 engram table, kept in system RAM (gathered 16 rows/token) |
| `--load-mode mmap --no-host --no-repack --fit off` | stream tensors from the GGUF; keep the engram page-mapped |
| `-fa on -ctk q8_0 -ctv q8_0` | flash attention + 8-bit KV cache |
| `-b 8192 -ub 2048` | large prefill batch (fastest shallow); auto-drops to `-ub 1024` at `CTX >= 524288` for the amdgpu watchdog |
| `-t 16 -tb 32 --cpu-strict 1` | host threads for prefill / engram gather |
| `--parallel 1` | required by this runtime for long-context correctness |
| `--cache-reuse 256` | reuse cached prefixes across agent turns (runtime disables if unsupported by hybrid context) |
| `--jinja --reasoning-format deepseek` | Qwen4 `<tool_call>` XML + split thinking into `reasoning_content` |
| `--spec-type draft-mtp,ngram-mod --spec-draft-n-max 3 --spec-draft-p-min 0.0` | embedded MTP head + long drafts copied from context; the fastest measured Qwen4 configuration |
| `--spec-draft-mtp-vocab 65536` | passed only when the fork binary advertises it; upstream b13004 omits it |

Tunables in `run.sh`: `QUANT`, `MODEL`, `ENGRAM`, `MMPROJ`, `CTX`, `PORT`,
`BATCH`, `UBATCH`, `THREADS`, `THREADS_BATCH`, `NCMOE`, `ALIAS`, `TEMPLATE`,
`VISION=1`, `CACHE_REUSE`, `MTP=0`, `MTP_NMAX`, `MTP_PMIN`, `MTP_VOCAB`,
`MTP_NGRAM=0`, `REASONING_EFFORT`, `REASONING_BUDGET`.

For snappier turns use `REASONING_EFFORT=low ./scripts/start.sh` (also exposed
as the OpenCode `fast` variant) or `REASONING_BUDGET=8192`.

### Long context

Native context is 1,048,576; default is 262,144. For repo-scale windows:
`CTX=1048576 ./scripts/start.sh` (auto `UBATCH=1024`). The base Qwen4 stack
passed a 695k-token bug-fix test at ~30 t/s decode with the same flags; see
`../COMPARISON.md`.

## OpenCode and Pi

Registered in both global configs:

* `~/.config/opencode/opencode.json` — provider `qwen4fable-local`, model
  `qwen4-fable-5` (`http://127.0.0.1:8087/v1`). The stack-local
  `opencode.jsonc` additionally defines the `fast`/`deep` reasoning-effort
  variants and the `qwen4-fable-5-1m` context profile.
* `~/.pi/agent/models.json` — provider `qwen4fable-local`, model
  `qwen4-fable-5`.

```bash
./scripts/start.sh
opencode run -m qwen4fable-local/qwen4-fable-5 "write a bash function that ..."
pi --provider qwen4fable-local --model qwen4-fable-5 "write a bash function that ..."
```

## Benchmarks

Measured on this host on 2026-12-19 with Q4_K_M + IQ4_NL engram, upstream
llama.cpp b13004 Vulkan, 262,144 ctx, q8_0 KV, MTP + ngram-mod (`n-max 3`,
`p-min 0.0`), one slot, base Qwen4 Gufo server stopped (no GPU contention).
`decode_speed.sh` uses 250 output tokens for code/prose and 134 for the
agentic rename prompt.

| Workload | Single-pass runs | RUNS=3 average |
|---|---:|---:|
| code | 96.1 / 92.1 / 109.7 / 102.4 t/s | 205.3 t/s (108.7 / 175.9 / 331.5) |
| prose | 73.1 / 84.4 / 76.2 / 73.8 t/s | 74.5 t/s (71.7 / 80.5 / 71.2) |
| agentic rename edit | 148.2 / 147.0 / 99.8 / 148.3 t/s | 148.6 t/s (148.6 / 148.7 / 148.4) |

* Code/prose speeds are real 250-token generations (typical code ~92–110 t/s,
  prose ~73–84 t/s). The code rows vary because `ngram-mod` can copy long
  in-context spans when the generated text repeats the prompt (the 175.9 and
  331.5 t/s runs had 15–50-token mean accepted drafts); normal non-repetitive
  code lands around 92–110 t/s.
* Agentic rename edits hit the same ngram-mod fast path almost every time
  (~148 t/s, 21.8-token mean accepted drafts); a pass without the long copy is
  ~100 t/s.
* Short prefill observed in these runs: 42-token prompt ~232 t/s, 168-token
  rename prompt ~567 t/s (`test_api.sh` prompt 17 tok @ 117.6 t/s, gen 20 tok
  @ 109.55 t/s). Deep-context prefill has not been re-run for this fine-tune;
  the base Qwen4 profile reaches ~775 t/s at 0→130k and ~303 t/s at 354k→695k.

### MTP tuning A/B (same host, stopped Gufo)

| MTP config | code t/s | prose t/s | agentic t/s |
|---|---:|---:|---:|
| `n-max 2, p-min 0.0` (1 run) | 97.4 | 75.0 | 97.2 |
| `n-max 3, p-min 0.0` (default, RUNS=3) | 205.3 avg (108.7/175.9/331.5) | 74.5 | 148.6 |
| `n-max 4, p-min 0.0` (RUNS=3) | 114.2 (110.6/90.6/141.4) | 77.6 | 137.4 |
| `n-max 4, p-min 0.6` (1 run) | 102.0 | 68.3 | 103.2 |

`n-max 3`, `p-min 0.0`, `draft-mtp,ngram-mod` is the best overall default
(same as the base Qwen4 stack); `n-max 2` and higher `p-min` hurt agentic edits.

Both ends are verified: `scripts/test_api.sh` passes plain chat, reasoning split
(`reasoning_content`) and tool calling, and live `opencode run` and `pi -p`
round-trips through `qwen4fable-local/qwen4-fable-5` returned `provider-ok`.
Memory: serving GTT 30.2 GiB at 262,144 ctx (weights + KV + buffers), process
RSS ~3.0 GB after requests; the 11.5 GB engram table is hard-linked and shared
with the base Qwen4 stack, page-mapped in host RAM. `logs/llama-server.log`
shows the expected `cache_reuse is not supported by this context, it will be
disabled` warning (same as base Qwen4) and confirmed the embedded MTP draft
context initialized (`draft acceptance` logged on every request). Run one
server at a time on the shared 120 GiB GTT pool.

## Other quants

`QUANT=Q6_K ./scripts/download_model.sh` (30.5 GB), `IQ4_XS` (19.7 GB),
`Q3_K_M` (17.4 GB), etc. are published in the same repo; pass `QUANT=...` to
both `download_model.sh` and `run.sh`/`start.sh`. Q8_0 is 39.6 GB (needs the
larger Q8_0 PLE table for best quality; the IQ4_NL table also loads).
