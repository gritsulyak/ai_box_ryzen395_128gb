# Local model comparison — Strix Halo (128 GB)

All 11 stacks on one box: AMD Ryzen AI MAX+ 395 / Radeon 8060S (gfx1151),
~122 GiB unified, ~120 GiB GTT. Numbers below were measured on this host unless
labelled vendor/model-card claims.

* Engines: Gufo/ROCm for Qwen3.8-27B (v0.41.0), Qwen4 and Inkling (v0.40.0);
  Vulkan llama.cpp for Flash-Next/Ornith/Inkling fallback (strix-halo fork
  v0.8.0), Coder-Next/Qwen4/Fable-5 (b13004), GigaChat4 (PR #32767), NemoChonk
  (b13467), Muse Glimmer 1.5 (b13548). Halogen is a separate ROCm container.
* Context: `.ctx` per folder, set with `op_ctx set MODEL CTX` and synced to
  OpenCode and Pi (`op_ctx sync`). Launchers fall back to 262144 when no `.ctx`
  exists; an explicit `CTX=...` overrides it for one run.
* Ports: 8080–8089 plus 8731 for halogen. OpenCode providers and Pi models share
  the same names; see `op_ctx list`.
* GPU access: Gufo containers get `/dev/kfd` + `/dev/dri`; llama.cpp needs the
  ACL on `/dev/dri/renderD128` for `rtg` (applied 2026-12-01).

## At a glance

| Model | Port | Quant / size | Engine | Context | Provider / model |
|---|---:|---|---|---|---|
| Qwen3.8-Flash-Next | 8080 | UD-Q4_K_XL, 111.33 GB + MTP/mmproj | Vulkan fork | 256K max | `qwen-local/qwen3.8-flash-next` |
| Ornith-1.5-122B | 8081 | UD-Q4_K_XL, 79.71 GB + mmproj | Vulkan fork | 256K max | `ornith-local/ornith-1.5-122b` |
| Qwen3.8-27B | 8082 | UD-Q4_K_XL, 19.73 GB incl. DFlash2/mmproj | Gufo + DFlash2 | 256K max | `qwen27-local/qwen3.8-27b` |
| Qwen4-35B-A3B | 8083 | UD-Q4_K_XL, 36.24 GB + mmproj | Gufo; Vulkan fallback | 1M native | `qwen4-local/qwen4-35b-a3b` |
| Flash-Next (Halogen) | 8731 | reuses Flash-Next GGUF | halogen ROCm | 256K | `halogen-local/halogen-qwen3.8-flash-next` |
| Inkling-2-Mini | 8084 | UD-Q4_K_XL, ~17.6 GB + projectors/drafters | Gufo; Vulkan fallback | 1M native | `inkling-local/inkling-2-mini` |
| Qwen3-Coder-Next | 8085 | UD-Q4_K_XL, 49.61 GB | Vulkan b13004 | 256K max | `qwen3coder-local/qwen3-coder-next` |
| GigaChat4-37B-A4B | 8086 | Q4_K_M, 23.25 GB | Vulkan PR #32767 | 1M native | `gigachat4-local/gigachat4-37b-a4b` |
| Qwen4 Fable-5 | 8087 | Q4_K_M, 22.00 GB + shared engram | Vulkan b13004 | 1M native | `qwen4fable-local/qwen4-fable-5` |
| NemoChonk Nano 95B | 8088 | UD-Q4_K_XL, 53.38 GB + MTP/mmproj | Vulkan b13467 | 1M native | `nemochonk-local/nemochonk-nano-95b-a7b` |
| Muse Glimmer 1.5 30B | 8089 | UD-Q4_K_XL, 15.69 GB + DFlash2/mmproj | Vulkan b13548 | 1M native | `muse-glimmer-local/muse-glimmer-1.5-30b` |

Additional exact sizes:

| File | Bytes |
|---|---:|
| Qwen27 target / DFlash2 / mmproj | 17,659,407,264 / 1,143,006,816 / 931,146,432 |
| Ornith UD-Q4_K_XL (3 shards) / mmproj | ~79.71 GB / 912,263,200 |
| Flash-Next 4 shards / MTP / mmproj | 10,946,618 + 49,720,539,552 + 32,803,030,176 + 28,800,138,432; MTP 2,786,568,256; mmproj 907,542,944 |
| Qwen4 shards 1–2 / mmproj | 24,719,106,144 / 11,520,258,240; mmproj 899,283,200 |
| Fable-5 / shared engram / mmproj | 21,997,876,448 / 11,520,258,240 / 899,283,200 |
| NemoChonk shards 1–2 / MTP / mmproj | 49,524,185,280 / 3,858,659,584; MTP 3,530,492,736; mmproj 3,339,516,384 |
| Muse Glimmer trunk / DFlash2 / mmproj | 15,686,273,120 / 1,883,987,232 / 1,664,293,824 |

## Qwen3.8-Flash-Next (Vulkan, q8_0 KV, 262144 ctx)

`llama-bench` `-r 2`, MTP=1 for API rows:

| Test | Result |
|---|---:|
| pp512 / tg128 depth 0 | 752.38 / 27.65 t/s |
| pp512 / tg128 depth 16384 | 775.15 / 25.58 t/s |
| API decode MTP=1 (200 tok × 3) | avg 41.6 t/s |
| API decode MTP=0 (200 tok × 3) | avg 27.6 t/s |
| OpenCode round-trip | ✅ `provider-ok` |
| Serving RSS / idle GTT | 0.84 GB / 0.9 GiB |

MTP retune (`-c 32768`, greedy, 250 tok, code / prose / agentic):
n-max 3 plain 44.2 / 36.9 / 46.9; **n-max 3 + vocab 65536 47.8 / 38.0 / 49.0**;
n-max 3 + ngram-mod 46.2 / 36.8 / 46.5; n-max 6 p-min 0.75 41.7 / 34.4 / 46.8.
The 64k draft vocab is the win; `ngram-mod` costs ~3% here.

Earlier CPU fallback (before the render ACL): pp512 77.07 t/s, tg128 13.50 t/s.
Reference on this SoC: 850–970 prefill, 25–26 decode, 30–34 with MTP.

## MTP tuning (2026-12-04)

API decode, greedy, `-c 32768`, single request, 200–250 generated tokens.
"Agentic" is a rename-edit prompt.

| Model | Best config | code | prose | agentic |
|---|---|---:|---:|---:|
| Ornith | `draft-mtp,ngram-mod`, n-max 2, vocab 65536 | 40.6 | 36.9 | 42.5 |
| Qwen27 Q8_0 | `draft-mtp,ngram-mod`, n-max 4, p-min 0.7, vocab 65536 | 21.4 | 14.3 | 25.2 |
| Flash-Next | `draft-mtp`, n-max 3, vocab 65536 | 47.8 | 38.0 | 49.0 |

What transfers:

* **MTP is the main decode lever** (+29% Ornith, +154% Qwen27, +73% Flash-Next).
* Draft length follows acceptance: short drafts win on this fork because each
  rejected round pays a context-checkpoint restore.
* `--spec-draft-mtp-vocab 65536` is a free ~2–8% on models that support it.
* `ngram-mod` helps repeated edits on Qwen27/Ornith but costs ~3% on Flash-Next.
* High `n-max` + `p-min` floors mostly lose; inspect with `decode_speed.sh`.

## Flash-Next on halogen (ROCm, 2026-12-05)

Same GGUF in halogen 0.21.0, GGUF mode, pool 262144, 1 slot, `MAX_TOK=8192`:

| Workload | Prefill | TTFT | Decode | MTP accepted |
|---|---:|---:|---:|---:|
| 8,148-tok code prompt, cold | 1153 t/s | 7.1 s | 50.7 t/s | 90.8% |
| 8,148-tok, repeated | 0 (100% cache) | 0.01 s | 51.3 t/s | 90.8% |
| 32,718-tok code prompt, cold | 1152 t/s | 28.4 s | 53.4 t/s | 95.5% |
| 32,718-tok, repeated | 0 (100% cache) | 0.01 s | 51.8 t/s | 95.5% |
| 1,029-tok prompt, 600-tok answer | 501 t/s | 2.1 s | 47.6 t/s | 79.8% |

Vs Vulkan llama.cpp: decode +6–12%, 8k prefill +49%, but halogen holds 97.1 GiB
and needs the whole GPU. At `MAX_TOK=16384` a 32k cold prompt collapsed to
149 t/s (219 s) from reclaim; keep 8192 and `vm.swappiness=1`.

## Qwen4-35B-A3B: 700k repo test (Vulkan b13004, 2026-12-13)

`ENGINE=llama CTX=1048576 UBATCH=1024`, q8_0 KV, MTP + ngram-mod, one slot,
694,385 tokens from 135 tracked files, one planted operator bug at ~125k depth:

| Prompt range | Prefill | Decode |
|---|---:|---:|
| 0 → 130k | 775.7 t/s | 40–43 t/s |
| 130k → 350k | 468.9 t/s | 31.5–33.6 t/s |
| 354k → 695k | 302.8 t/s | 30.3 t/s |

LCP prefix reuse restored 353,902 cached tokens; the remaining 340k prefilled
in 18.7 min; answer was exact (PASS, 23 min total, MTP acceptance 47.6%, ~53 GB
GTT). Shallow Gufo vs Vulkan numbers are in `qwen4-35b-a3b/README.md`.

## Qwen3.8-27B (Gufo 0.41.0 + DFlash2)

Official `qwen27-q4` target, `--think off`, port 8082. Measured at 32K:

| Workload | Result |
|---|---|
| 400-token Python code | 57.5 t/s decode (DFlash2 acceptance 77%) |
| Tool call, 288-token prompt | 47.1 t/s decode, 301.5 t/s prefill (79%) |
| Repeated prompt | prompt-cache hit, 0 prefill tokens |
| OpenCode round-trip | ✅ `provider-ok` |

Gufo reference: 648.89 t/s prefill, up to 71.55 t/s decode. Recheck at 256K
(2026-12-16): shallow 32.0 t/s, ~7.2K prompt 34.4 t/s; deep-context slowdown
tracks actual prompt depth, not just configured `.ctx`.

## Qwen4-35B-A3B Fable-5 (Q4_K_M, Vulkan b13004)

Coding/debugging LoRA on Qwen4, port 8087, provider
`qwen4fable-local/qwen4-fable-5`; 22.00 GB GGUF plus the hard-linked IQ4_NL
engram table (11.5 GB, shared with base Qwen4). Defaults: MTP + ngram-mod
(n-max 3, p-min 0.0), q8_0 KV, `-b 8192 -ub 2048` (1024 at 512K+),
`--cache-reuse 256`, `--jinja --reasoning-format deepseek`. OpenCode and Pi
round-trips pass.

Measured 2026-12-19 (base Qwen4 Gufo stopped): code single passes 96.1 / 92.1 /
109.7 / 102.4 t/s (typical ~92–110; `ngram-mod` copies inflate RUNS=3 avg to
205.3); prose 73.1 / 84.4 / 76.2 / 73.8 (avg 74.5); agentic rename 148.2 /
147.0 / 99.8 / 148.3 (avg 148.6). Serving GTT 30.2 GiB at 262144 ctx; RSS ~3.0
GB. `n-max 3`, `p-min 0.0` is the best overall default.

## Qwen3-Coder-Next (80B-A3B, Vulkan b13004)

Port 8085, provider `qwen3coder-local`; UD-Q4_K_XL 49.61 GB (IQ4_XS 42.7 GB is
the smaller 4-bit option), 262144 native ctx, non-thinking only. Measured
2026-12-11 at 262144 ctx: **51.81 t/s code, 51.49 prose, 51.35 agentic**;
**52.3 GiB GPU memory** / 57.6 GiB host RSS+GTT. `test_api.sh` and OpenCode
round-trip pass.

## GigaChat4-37B-A4B (37B-A4B, Vulkan PR #32767)

Port 8086, provider `gigachat4-local/gigachat4-37b-a4b`; 37B total / 4B active,
24 GatedDeltaNet + 8 DSA/MLA layers, native 1M ctx, built-in MTP drafter,
Noncommercial 1.0 license. Quants: Q4_K_M 23.25 GB (default), Q6_K 31.48 GB,
Q8_0 40.74 GB. Served window comes from `.ctx` (fallback 262144; f16 KV
auto-selected at 512K+). Measured Q4_K_M, q8_0 KV, MTP-3: **80.3 code / 59.3
prose / 95.8 agentic t/s** on 300 tokens; 28.8 GiB GTT. llama-bench tg128:
55.9 (d0), 30.2 (16K), 16.3 (64K); Q8_0 is 9–33% slower. KV A/B at 64K:
q8_0 79.2 pp / 16.2 tg, f16 100.4 / 15.7 (+27% prefill), q4_0 80.1 / 14.2.
Depth curve explains the 7 t/s long-session case: 75.5 shallow → 16.3 t/s at
64K → 7.46 t/s at 128K. Keep `UBATCH=1024`, `CACHE_RAM=0`.

## NemoChonk Nano 95B-A7B (Mistral 5 Nano Preview, Vulkan b13467)

Port 8088, provider `nemochonk-local/nemochonk-nano-95b-a7b`; 95.2B total /
6.7B active MoE, hybrid GDP linear + DSA sparse attention, native 1M ctx,
text+image input, Mistral 5 Ecosystem license. Default: UD-Q4_K_XL 53.38 GB +
standalone Q8_0 MTP 3.53 GB + optional mmproj 3.34 GB, q8_0 KV, MTP-3 +
ngram-mod. Measured 2026-12-19 (250 tok, code / prose / agentic):

| Config | code | prose | agentic |
|---|---:|---:|---:|
| MTP off | 34.41 | 34.34 | 34.30 |
| **MTP n-max 2** | **40.18** | **31.28** | **42.52** |
| MTP n-max 3 + ngram-mod (default) | 34.59 | 27.32 | 41.67 |
| MTP n-max 5 | 27.14 | 11.85 | 16.60 |

MTP-2 without ngram-mod won all classes; default stayed MTP-3+ngram for long
copied edits (`MTP_NMAX=2 MTP_NGRAM=0` is one restart away). Real traffic:
~490–530 t/s prefill, ~29–34 t/s decode, ~45–53% acceptance. At 1M, stop other
stacks first; `run.sh` selects `UBATCH=1024` at 512K+.

## Muse Glimmer 1.5 30B (Meta, Vulkan b13548)

Port 8089, provider `muse-glimmer-local/muse-glimmer-1.5-30b`; ~29.6B dense
multimodal (text/image/video in, text out), 52 layers (39 SWA-2048 + 13 full),
native 1M+ ctx, reasoning effort low/medium/high/xhigh (default xhigh),
Apache 2.0. Default: UD-Q4_K_XL 15.69 GB + DFlash2 1.88 GB + optional mmproj
1.66 GB, f16 KV, DFlash2 n-max 7 / p-min 0 / greedy. Measured 2026-12-20
(250 tok, reasoning_effort=low):

| DFlash-2 | code | prose | agentic | acceptance (code/prose/agentic) |
|---|---:|---:|---:|---|
| off | 15.03 | 15.03 | 15.01 | — |
| n-max 5 | 50.59 | 27.47 | 45.19 | 74% / 32% / 65% |
| n-max 6 | 51.70 | 27.49 | 49.80 | 70% / 28% / 64% |
| **n-max 7 (default)** | **54.55** | **27.09** | **51.02** | 65% / 25% / 59% |
| n-max 8 | 31.57 | 14.21 | 30.09 | 66% / 22% / 59% |

Raw llama-bench pp512 412 / 325 / 230 t/s and tg128 15.19 / 14.59 / 13.47 t/s
at depth 0 / 32K / 128K. n-max 8+ falls off a cliff; p-min floors lower speed.
GTT 21.5 GiB text-only at 256K, 23.3 GiB with vision; vision smoke test passed.

## Practical notes

* One actively generating server at a time: memory may fit two small stacks, but
  the shared LPDDR5X bus keeps dividing bandwidth.
* Depth is the main slowdown on GDN/DSA stacks (GigaChat4 ~7.5 t/s at 128K);
  Qwen4 stays ~30 t/s at 700k.
* Flash-Next (47.8 t/s Vulkan, 50–53 halogen) and Qwen4/Fable-5 (~99–110 t/s
  code, ~148 t/s edits) are the fastest options; Muse (~52 t/s with DFlash2)
  and NemoChonk (~40–42 t/s) are the strongest small/dense alternatives.
* Ports differ, but Flash-Next + Ornith together exceed the memory pool; keep
  one large stack resident. Context is managed with `op_ctx`.
