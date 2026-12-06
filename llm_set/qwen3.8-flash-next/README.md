# Qwen3.8-Flash-Next on Strix Halo (128 GB) — fastest local inference

Local, OpenAI-compatible serving of **Qwen3.8-Flash-Next** (`qwen4exp`, 125 B total / 6 B active
MoE + 51 B n-gram table) on an **AMD Ryzen AI MAX+ 395 / Radeon 8060S (gfx1151)** with 128 GB
unified memory, wired into **OpenCode**.

> **TL;DR** — the fastest usable stack here is the **prebuilt
> [`strix-halo-llamacpp`](https://github.com/Nathanw1014/strix-halo-llamacpp) v0.8.0 Vulkan bundle**
> (stock `llama.cpp` is unusable for this model at depth because it re-pools the QSA indexer cache
> every token) plus **unsloth UD-Q4_K_XL**, the **shared Q8_0 MTP head**, `-ctk/-ctv q8_0`, and the
> froggeric chat template. Everything installs **without root**, into this directory.

> **Measured status (2026-12-01):** Vulkan works after granting `rtg` access to
> `/dev/dri/renderD128` (§8). The model runs fully on the Radeon 8060S at the full 262144 context:
> **752–775 t/s prefill, 25.6–27.7 t/s decode, 41.6 t/s with MTP**. §7 has the measured table plus
> the earlier CPU-only fallback numbers for comparison.

---

## 1. The machine (auto-detected)

| Component | Value |
|---|---|
| CPU / iGPU | AMD Ryzen AI MAX+ 395 w/ Radeon 8060S (gfx1151), 16C/32T |
| Memory | 122 GiB usable, LPDDR5X unified |
| GPU memory config | `amdgpu.gttsize=122880 ttm.pages_limit=31457280` (≈120 GiB GTT) |
| OS / kernel | Ubuntu 26.04.1 LTS / 7.0.0-43-generic |
| Host Mesa | 26.0.8 (not used — the bundle ships its own RADV) |
| ROCm userspace | **not installed** (only `rocm-smi`); no `cmake`, `git`, `docker`; sudo requires a password |
| Vulkan device access | **granted to `rtg`** via ACL on `/dev/dri/renderD128` (2026-12-01); `--list-devices` shows the Radeon 8060S |
| Disk | 3.4 TB free on `/` |

Because the box has no ROCm userspace and no non-interactive root, the **self-contained Vulkan
tarball** is the only zero-build path — and on gfx1151 it is also the recommended one.

## 2. Why this stack

`qwen4exp` routes attention through a **QSA sparse-attention indexer**. Stock upstream
`llama.cpp` re-pools the whole block-key cache on *every* decode step, so throughput collapses as
context grows. The `strix-halo-llamacpp` fork caches pooled block keys and adds gfx1151-tuned
kernels; v0.8.0 also adds **maskless selected-key attention with quantized (q8_0/q4) K/V**.

| Option | Verdict for this box |
|---|---|
| **strix-halo-llamacpp v0.8.0 (Vulkan, portable)** | ✅ chosen — no root, no build, bundled RADV, QSA pool-cache fix, quantized-KV fast path, MTP |
| Stock `llama.cpp` | ❌ decode collapses at depth (QSA indexer O(n_kv) per token) |
| HIP/ROCm (`pwilkin/llama.cpp` retained-PM4) | ~1.7× faster prefill, but needs ROCm 10 + Docker + a custom ROCr/HIP pair (built here it would need root); documented as alternative |
| vLLM / SGLang | need ROCm/CUDA and contiguous weights; not practical for a 100 GB MoE on a 120 GB iGPU |

The engram / PLE table (≈29 GB even quantized) **stays memory-mapped on the host** and is read
sparsely; it must not be offloaded. That is why `--load-mode mmap --no-host --no-repack --fit off`
are mandatory.

## 3. What was installed

```
qwen3.8-flash-next/
├── runtime/vulkan/                 # strix-halo-llamacpp v0.8.0 portable (build 11001, 629d2f7b4)
│   ├── bin/{llama-server,llama-cli,llama-bench}
│   └── driver/                     # bundled Mesa 26.2.4 RADV + libdrm, wired by ./_run
├── models/Qwen3.8-Flash-Next-GGUF/
│   ├── UD-Q4_K_XL/…-0000{1..4}-of-00004.gguf   # 103.7 GiB
│   ├── MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf  # 2.6 GiB draft head
│   └── mmproj-BF16.gguf            # 0.85 GiB vision projector
├── config/chat_template.jinja      # froggeric Qwen3.8 template v22.5
├── scripts/                        # download, run, start/stop/status, test, bench
└── opencode.jsonc                  # OpenCode provider definition
```

Sizes of the unsloth dynamic quants (total incl. 26.8 GiB engram + all shards):

| Quant | Size | Fit on 128 GB |
|---|---|---|
| UD-Q2_K_XL | ~74 GiB | plenty of context |
| UD-Q3_K_XL | ~83 GiB | comfortable |
| **UD-Q4_K_XL** | **~104 GiB** | ✅ chosen (needs `--n-cpu-moe 0`, engram mmap) |
| UD-Q5_K_XL | ~135 GiB | ❌ does not fit |

## 4. Quick start

```bash
cd llm_set/qwen3.8-flash-next

# one-time, resumable (~115 GB; plain wget because HF Xet stalls on this link)
./scripts/download_model.sh

# foreground (Ctrl-C to stop) — or use scripts/start.sh to detach
./scripts/run.sh

# from another shell
./scripts/status.sh
./scripts/test_api.sh          # plain chat + tool call + reasoning split
./scripts/decode_speed.sh      # decode t/s + MTP acceptance, server stays up
```

Endpoints: `http://127.0.0.1:8080/v1` (OpenAI-compatible), model id `qwen3.8-flash-next`,
`/health`, `/metrics`, `/props`, `/slots`.

`scripts/start.sh` detaches with `setsid` and waits for `/health` (600 s cap, override with
`START_WAIT`); `scripts/stop.sh` terminates cleanly. `scripts/status.sh` prints health, model
list, PID/RSS and GTT usage.

## 5. OpenCode

`opencode.jsonc` in this folder registers a custom OpenAI-compatible provider:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "qwen-local": {
      "name": "Qwen3.8-Flash-Next (local llama.cpp)",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:8080/v1" },
      "models": {
        "qwen3.8-flash-next": {
          "name": "Qwen3.8-Flash-Next UD-Q4_K_XL",
          "limit": { "context": 262144, "output": 32768 },
          "compatibility": { "reasoningField": "reasoning_content" }
        }
      }
    }
  }
}
```

Use it:

```bash
opencode run -m qwen-local/qwen3.8-flash-next "Say exactly: provider-ok"
```

Or inside the TUI: `/models` → **Qwen3.8-Flash-Next (local llama.cpp)**.
To use it from every project, merge the same `providers.qwen-local` block into
`~/.config/opencode/opencode.json`.

Notes:
- llama-server is started with `--jinja` + the froggeric template and `--reasoning-format deepseek`,
  so thinking goes to `reasoning_content` and tool calls come back as OpenAI `tool_calls`.
- `--parallel 1` is required by the QSA pool cache; run one server per model.

## 6. Tuning

All knobs are environment variables for `scripts/run.sh`:

| Variable | Default | Meaning |
|---|---|---|
| `CTX` | `262144` | max context (KV q8_0); fall back to `CTX=131072` if the load is too tight |
| `MTP` | `1` | `1` = shared MTP speculative decoding (+51 % decode, tuned +73 % on code), `0` = off |
| `MTP_NMAX` | `3` | tokens drafted per round; 2 and 6 measured slower on code |
| `MTP_PMIN` | `0.0` | draft confidence floor; 0.75–0.8 measured *slower* on this fork |
| `MTP_VOCAB` | `65536` | draft logits limited to 64k ids (verification unchanged); ~+8 % |
| `MTP_NGRAM` | `0` | `1` adds `ngram-mod` (context-copied drafts); measured ~3 % slower on this model |
| `VISION` | `0` | `1` adds `mmproj-BF16.gguf` (~0.85 GiB, disables KV-shift reuse) |
| `NCMOE` | `0` | `--n-cpu-moe`; keep 0 on 128 GB, raise only if load OOMs |
| `HOST` / `PORT` | `127.0.0.1` / `8080` | `HOST=0.0.0.0` for LAN |
| `BATCH` / `UBATCH` | `2048` / `1024` | prefill batch / micro-batch |
| `THREADS` / `THREADS_BATCH` | `16` / `32` | CPU threads (PLE layer + batch work) |
| `MODEL`, `MTP_MODEL`, `TEMPLATE` | paths | overrides for experiments |

Sampling defaults follow the model card (`temp 1.0 / top-p 0.95 / top-k 20`); OpenCode sends its
own values per request.

## 7. Performance

Measured 2026-12-01 with `scripts/bench.sh` (llama-bench, `-r 2`) and direct
`/v1/chat/completions` calls (server-reported timings, 200 generated tokens).

### GPU (Vulkan, ACL fix applied) — current default

| Test | Result |
|---|---|
| Backend | `Vulkan0`, RADV STRIX_HALO, 123392 MiB |
| llama-bench pp512, depth 0 | 752.38 ± 30.32 t/s |
| llama-bench tg128, depth 0 | 27.65 ± 0.10 t/s |
| llama-bench pp512, depth 16384 | 775.15 ± 13.31 t/s |
| llama-bench tg128, depth 16384 | 25.58 ± 0.01 t/s |
| API decode, MTP=1 (200 tok × 3) | 41.43 / 41.71 / 41.59 t/s (avg 41.6) |
| API decode, MTP=0 (200 tok × 3) | 27.41 / 27.67 / 27.71 t/s (avg 27.6) |
| OpenCode round-trip | verified — `Say exactly: provider-ok` → `provider-ok` |
| RSS while serving | 0.84 GB (weights live in Vulkan/GTT) |

MTP gives **+51 %** decode (41.6 vs 27.6 t/s), so `MTP=1` stays the default.
At depth 16384 decode drops only ~7.5 %, so long-context use is practical.

### MTP retune, 2026-12-04 — current defaults

Greedy, `-c 32768`, 250 tokens per prompt class, measured with `scripts/decode_speed.sh`:

| Config | code | prose | agentic edit |
|---|---|---|---|
| `draft-mtp`, n-max 3 (old default) | 44.2 | 36.9 | 46.9 |
| **`draft-mtp`, n-max 3, vocab 65536 (default)** | **47.8** | **38.0** | **49.0** |
| `draft-mtp,ngram-mod`, n-max 3, vocab 65536 | 46.2 | 36.8 | 46.5 |
| `draft-mtp,ngram-mod`, n-max 2, vocab 65536 | 45.5 | 38.7 | 44.3 |
| `draft-mtp,ngram-mod`, n-max 6, p-min 0.75 | 41.7 | 34.4 | 46.8 |

That is **+73 % over plain decode** on code (47.8 vs 27.6 t/s). The 64k draft vocabulary is
the whole win; `ngram-mod` costs ~3 % on this model, so it is off by default
(`MTP_NGRAM=1` to opt in), and high `n-max` with a `p-min` floor loses to the fork's
per-rejection checkpoint restore.

### CPU fallback (before the ACL fix) — comparison

| Test | CPU | GPU | Speedup |
|---|---|---|---|
| pp512, depth 0 | 77.07 | 752.38 | 9.8× |
| tg128, depth 0 | 13.50 | 27.65 | 2.0× |
| tg128, depth 16384 | 12.26 | 25.58 | 2.1× |
| API gen, MTP=1 | 16.4 | 41.6 | 2.5× |
| API gen, MTP=0 | 13.7 | 27.6 | 2.0× |

Authors' reference on the same SoC: 850–970 t/s prefill, 25–26 t/s decode, 30–34 with MTP.
Measured here: 752–775 prefill (~87–91 % of reference), 27.7 decode (slightly above),
41.6 with MTP (above). Prefill is short of the reference; batch size / driver tuning was not
investigated.

Reproduce:

```bash
cd llm_set/qwen3.8-flash-next
./scripts/stop.sh
./scripts/bench.sh                       # llama-bench: pp512/tg128 at depth 0 and 16384
MTP=1 ./scripts/start.sh                 # then POST /v1/chat/completions and read
                                         #   .timings.predicted_per_second
./scripts/decode_speed.sh                # or: t/s + acceptance on 3 prompt classes
./scripts/status.sh                      # RSS + GTT while the server is up
./scripts/stop.sh
MTP=0 ./scripts/start.sh                 # same request for the A/B
```

## 8. Troubleshooting / gotchas

| Symptom | Fix |
|---|---|
| HF download hangs at ~10 MB | Xet stall; use `scripts/download_model.sh` (`wget -c`), not `hf_hub_download` |
| Garbage output on ROCm 7.x | known `qwen4exp` bug fixed only in newer builds; use this Vulkan bundle |
| ~95 GiB anonymous RSS / load OOM | `--load-mode auto` copied the engram table; keep `--load-mode mmap --no-host --no-repack --fit off` |
| Decode collapses past ~1–2k ctx | stock llama.cpp QSA bug; use this fork (v0.7.5+) |
| `vk::DeviceLostError` on first request | GTT exhausted; raise `NCMOE` (e.g. 2) or lower `CTX` |
| `--parallel > 1` desyncs / wrong answers | QSA pool cache is single-slot; keep `--parallel 1` |
| Tool calls loop or break | use `config/chat_template.jinja`; default GGUF template is worse |
| `Available devices: (none)`; all speeds CPU-like | user lacks render access. Temporary: `sudo setfacl -m u:rtg:rw /dev/dri/renderD128 /dev/dri/card1`. Persistent: `sudo usermod -aG render,video rtg` then log out/in. Verify with `./runtime/vulkan/llama-server --list-devices` |
| `renderD128: Permission denied` | same fix as above; check `getfacl /dev/dri/renderD128` (default ACL grants only `lightdm`) |
| MTP slower than plain decode | short/agentic prompts can lose to checkpoint restores; measured here MTP was faster (16.4 vs 13.7 t/s), but A/B with `MTP=0` |
| Permission denied on `--prio` | not used here (no root); harmless |

Host tuning worth ~1–7 % (optional, needs root): add `amd_iommu=off` to the kernel cmdline.
