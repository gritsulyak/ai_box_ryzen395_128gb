# Qwen3.8-Flash-Next on Strix Halo (128 GB)

OpenAI-compatible serving of **Qwen3.8-Flash-Next** (`qwen4exp`, 125B total /
6B active MoE + 51B n-gram table) on AMD Ryzen AI MAX+ 395 / Radeon 8060S
(gfx1151, 128 GB unified memory).

**Stack:** prebuilt
[`strix-halo-llamacpp`](https://github.com/Nathanw1014/strix-halo-llamacpp)
v0.8.0 Vulkan bundle (build 11001, `629d2f7b4`), Unsloth UD-Q4_K_XL, shared
Q8_0 MTP head, q8_0 KV, froggeric chat template. No root, self-contained.

**Measured:** 752–775 t/s prefill, 27.7 t/s decode, 47.8 t/s code with MTP
(the fork's pooled QSA indexer cache is required; stock llama.cpp collapses at
depth).

## Machine / files

* OS: Ubuntu 26.04, kernel 7.0.0-43; 122 GiB usable LPDDR5X, ~120 GiB GTT
  (`amdgpu.gttsize=122880 ttm.pages_limit=31457280`); disk 3.4 TB free.
* Vulkan via `/dev/dri/renderD128` ACL (granted 2026-12-01); bundled Mesa RADV
  is used instead of host Mesa; ROCm userspace is not installed.
* Engram/PLE table (~29 GB even quantized) stays mmap'd in host RAM; do not
  offload it (`--load-mode mmap --no-host --no-repack --fit off`).

```
qwen3.8-flash-next/
├── runtime/vulkan/                 # strix-halo-llamacpp v0.8.0 portable
├── models/Qwen3.8-Flash-Next-GGUF/
│   ├── UD-Q4_K_XL/…-0000{1..4}-of-00004.gguf   # 103.7 GiB
│   ├── MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf
│   └── mmproj-BF16.gguf
├── config/chat_template.jinja      # froggeric Qwen3.8 v22.5
├── scripts/                        # download/run/start/stop/status/test/bench
└── opencode.jsonc                  # provider "qwen-local"
```

Quants: UD-Q2_K_XL ~74 GiB, UD-Q3_K_XL ~83 GiB, **UD-Q4_K_XL ~104 GiB**
(chosen), UD-Q5_K_XL ~135 GiB (does not fit).

## Quick start

```bash
cd llm_set/qwen3.8-flash-next
./scripts/download_model.sh      # resumable (~115 GB; plain wget, HF Xet stalls)
./scripts/start.sh               # detached, waits for /health (START_WAIT, 600 s)
./scripts/status.sh
./scripts/test_api.sh            # chat + reasoning split + tool call
./scripts/decode_speed.sh        # t/s + MTP acceptance, server stays up
```

Endpoints: `http://127.0.0.1:8080/v1` (model id `qwen3.8-flash-next`),
`/health`, `/metrics`, `/props`, `/slots`. `stop.sh` terminates cleanly.

## OpenCode / Pi

Provider `qwen-local`, model `qwen3.8-flash-next` at `http://127.0.0.1:8080/v1`;
`.ctx` is synced to OpenCode and Pi by `op_ctx.py`.

```bash
opencode run -m qwen-local/qwen3.8-flash-next "Say exactly: provider-ok"
```

The server uses `--jinja` + froggeric template + `--reasoning-format deepseek`,
so thinking goes to `reasoning_content` and tools return as OpenAI `tool_calls`.
`--parallel 1` is required by the QSA pool cache.

## Tuning

| Variable | Default | Meaning |
|---|---|---|
| `CTX` | `.ctx` / 262144 | context window; lower to 131072 if load is tight |
| `MTP` | `1` | shared MTP speculation (+51–73% decode); `0` off |
| `MTP_NMAX` | `3` | drafted tokens/round; 2 and 6 slower on code |
| `MTP_PMIN` | `0.0` | confidence floor; 0.75–0.8 slower here |
| `MTP_VOCAB` | `65536` | draft logits limited to 64k ids; ~+8% |
| `MTP_NGRAM` | `0` | `1` adds `ngram-mod`; ~3% slower on this model |
| `VISION` | `0` | `1` adds mmproj (~0.85 GiB, disables KV-shift reuse) |
| `NCMOE` | `0` | `--n-cpu-moe`; raise only if load OOMs |
| `HOST` / `PORT` | `127.0.0.1` / `8080` | `HOST=0.0.0.0` for LAN |
| `BATCH` / `UBATCH` | `2048` / `1024` | prefill batch / micro-batch |
| `THREADS` / `THREADS_BATCH` | `16` / `32` | CPU threads |
| `MODEL`, `MTP_MODEL`, `TEMPLATE` | paths | experiment overrides |

Sampling follows the model card (temp 1.0 / top-p 0.95 / top-k 20).

## Performance

2026-12-01, `llama-bench -r 2` and `/v1/chat/completions` (200 generated tok):

| Test | Result |
|---|---:|
| Vulkan0 RADV STRIX_HALO | 123392 MiB |
| pp512 / tg128 depth 0 | 752.38 ± 30.32 / 27.65 ± 0.10 t/s |
| pp512 / tg128 depth 16384 | 775.15 ± 13.31 / 25.58 ± 0.01 t/s |
| API decode MTP=1 (×3) | avg 41.6 t/s |
| API decode MTP=0 (×3) | avg 27.6 t/s |
| OpenCode round-trip | ✅ `provider-ok` |
| RSS while serving | 0.84 GB |

MTP retune (2026-12-04, `-c 32768`, greedy, 250 tok; code/prose/agentic):

| Config | code | prose | agentic |
|---|---:|---:|---:|
| `draft-mtp`, n-max 3 (old) | 44.2 | 36.9 | 46.9 |
| **`draft-mtp`, n-max 3, vocab 65536** | **47.8** | **38.0** | **49.0** |
| `draft-mtp,ngram-mod`, n-max 3, vocab 65536 | 46.2 | 36.8 | 46.5 |
| `draft-mtp,ngram-mod`, n-max 2, vocab 65536 | 45.5 | 38.7 | 44.3 |
| `draft-mtp,ngram-mod`, n-max 6, p-min 0.75 | 41.7 | 34.4 | 46.8 |

Earlier CPU fallback (before ACL): pp512 77.07 / tg128 13.50 t/s (GPU 9.8× /
2.0× faster). Authors' reference on this SoC: 850–970 prefill, 25–26 decode,
30–34 with MTP.

## Troubleshooting

| Symptom | Fix |
|---|---|
| HF download hangs ~10 MB | Xet stall; use `scripts/download_model.sh` (`wget -c`) |
| Garbage on ROCm 7.x | `qwen4exp` bug; use this Vulkan bundle |
| ~95 GiB RSS / load OOM | keep `--load-mode mmap --no-host --no-repack --fit off` |
| Decode collapses past ~1–2k ctx | stock QSA bug; use this fork |
| `vk::DeviceLostError` on first request | GTT exhausted; raise `NCMOE` or lower `CTX` |
| `--parallel > 1` desync | QSA pool cache is single-slot; keep 1 |
| Tool loops/breakage | use `config/chat_template.jinja` |
| `Available devices: (none)` / CPU-like speeds | fix render ACL: `sudo setfacl -m u:rtg:rw /dev/dri/renderD128 /dev/dri/card1`; persistent `usermod -aG render,video rtg` then re-login |
| MTP slower than plain | A/B with `MTP=0`; measured faster here over longer prompts |
| Permission denied on `--prio` | not used; harmless |

Optional host tuning (~1–7%, needs root): `amd_iommu=off`.
