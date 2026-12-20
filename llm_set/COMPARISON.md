# Local model comparison — Strix Halo (128 GB)

Model stacks on one machine: Gufo/ROCm is the default engine for Qwen27, Qwen4 and
Inkling, with a shared Vulkan llama.cpp fallback. Coder-Next, GigaChat4, Qwen4
Fable-5, NemoChonk and Muse Glimmer 1.5 run on Vulkan llama.cpp. Measured numbers
are from this host; anything marked *pending* has not been run yet and anything from
a model card is labelled as such.

* Host: AMD Ryzen AI MAX+ 395 / Radeon 8060S (gfx1151), 122 GiB unified, ~120 GiB GTT
* Runtime: Gufo v0.41.0 / ROCm 10.1 (default for Qwen27, Qwen4, Inkling) plus the
  `strix-halo-llamacpp` v0.8.0 Vulkan portable (build 11001, `629d2f7b4`) fallback;
  Coder-Next and Qwen4 Fable-5 use upstream b13004, GigaChat4 needs the PR #32767
  build from `gigachat4-37b-a4b/scripts/get_runtime.sh`, NemoChonk uses upstream
  b13467 (standalone MTP) and Muse Glimmer 1.5 uses upstream b13548 (adds the
  Glimmer 1.5 vision/video projector `muse-glimmer-1.5` on top of the b13004/
  b13467 payloads, which already have DFlash-2 and `--reasoning-effort`)
* Serving: Gufo `--context 262144 --sessions 2 --think off` for Qwen27; llama.cpp
  `-c 262144`, `-fa on`, `--parallel 1`, `--jinja`, q8_0 KV for
  GigaChat4/NemoChonk/Coder-Next/Fable-5 and f16 KV for Muse Glimmer (SWA-aware
  cache is small); ports 8080–8089 plus 8731 for halogen
* GPU access: Gufo containers get `/dev/kfd` + `/dev/dri`; llama.cpp needs the ACL
  on `/dev/dri/renderD128` for user `rtg` (applied 2026-12-01)

## At a glance

| | Qwen3.8-27B Q4 | Ornith-1.5-122B | Qwen3.8-Flash-Next | Qwen4-35B-A3B |
|---|---|---|---|---|
| Folder | `qwen3.8-27b/` | `ornith-1.5-122b/` | `qwen3.8-flash-next/` | `qwen4-35b-a3b/` |
| Quant | UD-Q4_K_XL (Q8_K_XL available) | Q4_K_M | UD-Q4_K_XL | UD-Q4_K_XL |
| Weights on disk | 19.73 GB (16.45 GiB target + 1.14 GB draft + 0.93 GB mmproj) | 75.84 GB | 111.33 GB (4 shards) | 36.24 GB (2 shards) |
| Mn-proj / MTP extras | mmproj 0.93 GB; DFlash2 1.14 GB | mmproj 0.91 GB; MTP embedded (nextn head) | MTP 2.79 GB; mmproj 0.91 GB | engram table in shard 2; MTP embedded; mmproj 0.90 GB |
| Architecture | dense hybrid `qwen35`, 27B | MoE `qwen35moe`, ~10–15B active | MoE `qwen4exp`, 6B active + n-gram table | MoE `qwen4exp`, 3B active + n-gram table |
| Context (served) | 262144 (native, per session) | 262144 | 262144 | 262144 daily; **1048576 profile tested** (`CTX=1048576 UBATCH=1024`) |
| Port | 8082 | 8081 | 8080 | 8083 |
| Provider / model | `qwen27-local/qwen3.8-27b` | `ornith-local/ornith-1.5-122b` | `qwen-local/qwen3.8-flash-next` | `qwen4-local/qwen4-35b-a3b` |
| Thinking | off (`--think off`) | on (`<think>` → `reasoning_content`) | on (`preserve_thinking`) | on (`reasoning_effort`) |
| MTP | Gufo: DFlash2 (separate 1.14 GB drafter) | on (embedded nextn, n-max 2 + 64k draft vocab) | on (n-max 3 + 64k draft vocab) | on (embedded, multi-step trained) |
| Download | ✅ verified (official `gufo model install qwen27-q4`, 19.73 GB) | ✅ verified | ✅ verified | ✅ 36.24 GB (UD-Q4_K_XL both shards + mmproj) |
| Local speed | ✅ measured **57.5 t/s decode** (400-token code answer), **47.1 t/s** tool call, **301 t/s** prefill on a 288-token tool prompt; cached prefixes prefilled 0 tokens | ✅ 40–42 t/s (MTP) | ✅ 47.8 t/s (MTP, Vulkan) / 50–53 t/s on halogen | ✅ runs on b13004 + Gufo: **70 t/s** code (Vulkan), 98.7 (Gufo); **30.3 t/s decode at 695k depth**, 700k repo bug-fix PASS (see below) |
| Minesweeper test | — (official weights, rerun pending) | ✅ 170 s | ✅ 165 s | — |

File checks (exact bytes):

| File | Bytes |
|---|---|
| `Qwen3.8-27B-UD-Q4_K_XL.gguf` | 17,659,407,264 (16.45 GiB) |
| `Qwen3.8-27B-DFlash2-Q4_K_M.gguf` | 1,143,006,816 |
| `mmproj-BF16.gguf` (Qwen27) | 931,146,432 |
| `Qwen3.8-27B-opencode-Q8_0.gguf` *(removed)* | 29,047,084,480 |
| `Qwen3.8-27B-opencode-Q6_K.gguf` *(removed)* | 22,431,000,000 |
| `Ornith-1.5-122B-Q4_K_M.gguf` | 75,843,911,648 |
| `mmproj-Ornith-1.5-122B-BF16.gguf` | 912,263,200 |
| Flash-Next shards 1–4 | 10,946,618 / 49,720,539,552 / 32,803,030,176 / 28,800,138,432 |
| `mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf` | 2,786,568,256 |
| `mmproj-BF16.gguf` (Flash) | 907,542,944 |
| Qwen4-35B-A3B shards 1–2 (UD-Q4_K_XL) | 24,719,106,144 / 11,520,258,240 |
| `mmproj-F16.gguf` (Qwen4) | 899,283,200 |
| Qwen4-35B-A3B Fable-5 Q4_K_M (single file) | 21,997,876,448 (22.00 GB) |
| Fable-5 engram table (hard-link to Qwen4 IQ4_NL shard) | 11,520,258,240 |
| Fable-5 `mmproj-F16.gguf` (hard-link, optional) | 899,283,200 |
| NemoChonk UD-Q4_K_XL shards 1–2 | 49,524,185,280 / 3,858,659,584 |
| NemoChonk `mtp-…-Q8_0.gguf` | 3,530,492,736 |
| NemoChonk `mmproj-F16.gguf` | 3,339,516,384 |
| Muse Glimmer 1.5 `UD-Q4_K_XL` (single file) | 15,686,273,120 (14.61 GiB) |
| Muse Glimmer 1.5 `dflash-…-Q4_K_M.gguf` | 1,883,987,232 |
| Muse Glimmer 1.5 `mmproj-…-Q4_K_M.gguf` | 1,664,293,824 |

## Measured: Qwen3.8-Flash-Next (GPU, Vulkan)

`llama-bench`, `-r 2`, q8_0 KV, 262144 ctx, `MTP=1` for the server rows unless noted.

| Test | Result |
|---|---|
| pp512, depth 0 | 752.38 ± 30.32 t/s |
| tg128, depth 0 | 27.65 ± 0.10 t/s |
| pp512, depth 16384 | 775.15 ± 13.31 t/s |
| tg128, depth 16384 | 25.58 ± 0.01 t/s |
| API decode, MTP=1 (200 tok × 3) | 41.43 / 41.71 / 41.59 → **avg 41.6 t/s** |
| API decode, MTP=0 (200 tok × 3) | 27.41 / 27.67 / 27.71 → **avg 27.6 t/s** |
| OpenCode round-trip | ✅ `provider-ok` |
| Serving RSS / idle GTT | 0.84 GB / 0.9 GiB |

CPU fallback (before the render ACL was applied), same tests:

| Test | CPU | GPU | Speedup |
|---|---|---|---|
| pp512 d0 | 77.07 | 752.38 | 9.8× |
| tg128 d0 | 13.50 | 27.65 | 2.0× |
| tg128 d16384 | 12.26 | 25.58 | 2.1× |
| API MTP=1 | 16.4 | 41.6 | 2.5× |
| API MTP=0 | 13.7 | 27.6 | 2.0× |

Reference from the stack authors (same SoC): 850–970 t/s prefill, 25–26 decode, 30–34 with MTP.
Measured prefill reaches ~87–91 % of that range; decode and MTP exceed it.

## Measured: MTP tuning (2026-12-04, this host)

API decode, greedy, `-c 32768`, single request, 200–250 generated tokens per prompt class.
"agentic" = reproduce a function from the prompt with one identifier renamed, which is the
shape most OpenCode edits take. Best configuration per model in bold.

| Model | Config | code | prose | agentic |
|---|---|---|---|---|
| Ornith-122B | MTP off | 31.6 | 31.4 | — |
| Ornith-122B | `draft-mtp`, n-max 3 | 36.4 | 33.2 | — |
| Ornith-122B | **`draft-mtp,ngram-mod`, n-max 2, vocab 65536** | **40.6** | **36.9** | **42.5** |
| Ornith-122B | `draft-mtp`, n-max 8, p-min 0.8 | 36.8 | 34.4 | 39.5 |
| Qwen27 Q8_0 | MTP off | 8.1 | 8.1 | — |
| Qwen27 Q8_0 | `draft-mtp`, n-max 3 | 19.9 | 14.4 | — |
| Qwen27 Q8_0 | `draft-mtp,ngram-mod`, n-max 3, vocab 65536 | 20.6 | 14.8 | 24.5 |
| Qwen27 Q8_0 | **`draft-mtp,ngram-mod`, n-max 4, p-min 0.7, vocab 65536** | **21.4** | 14.3 | **25.2** |
| Qwen27 Q8_0 | `draft-mtp`, n-max 6, p-min 0.75 | 18.8 | 13.3 | 20.2 |
| Flash-Next | `draft-mtp`, n-max 3 | 44.2 | 36.9 | 46.9 |
| Flash-Next | **`draft-mtp`, n-max 3, vocab 65536** | **47.8** | **38.0** | **49.0** |
| Flash-Next | `draft-mtp,ngram-mod`, n-max 3, vocab 65536 | 46.2 | 36.8 | 46.5 |
| Flash-Next | `draft-mtp,ngram-mod`, n-max 2, vocab 65536 | 45.5 | 38.7 | 44.3 |
| Flash-Next | `draft-mtp,ngram-mod`, n-max 6, p-min 0.75 | 41.7 | 34.4 | 46.8 |

What transfers between models, and what does not:

* **MTP is the main decode lever on Strix Halo.** Decode is bandwidth-bound on the
  256-bit LPDDR5X bus, so verifying a handful of drafted tokens costs about the same as
  decoding one. Gains here: +29 % (Ornith), +154 % (Qwen27), +73 % (Flash-Next, against
  its 27.6 t/s plain-decode baseline).
* **Draft length follows acceptance, not folklore.** Ornith's head accepts ~55–75 % and
  peaks at n-max 2; Qwen27's accepts ~92 % and peaks at 3; longer drafts always lost,
  because this fork pays a context-checkpoint restore per rejected round.
* **`--spec-draft-mtp-vocab 65536` is a free ~2–8 %** on every model tried: the draft
  stops reading the full 248320-row LM head, verification is unchanged, and measured
  acceptance did not move.
* **`ngram-mod` is the agentic-edit win on some models** (Qwen27 20.2 → 24.5 t/s) and a
  no-op on novel text — but not universal: it cost ~3 % on Flash-Next. It is on by
  default for Ornith and Qwen27, off for Flash-Next (`MTP_NGRAM=1` to opt in).
* **High `n-max` + `--spec-draft-p-min 0.75–0.8` lost on every model here**, including on
  agentic edits, despite raising acceptance. Upstream reports the opposite on discrete
  NVIDIA cards, where a saved verification is cheap; on this fork the restore dominates.
  The milder `n-max 4` + `p-min 0.7` *did* win on Qwen27 code (21.4 vs 20.8 t/s), so it is
  that model's default — the floor only pays when it trims drafts, not whole tails.
* **Prompt caching matters as much as MTP for agent loops.** Qwen27 now runs
  `--kv-unified --cache-ram 16384`: a warm ~6k-token agent prefix evaluates **4** new
  tokens instead of 3598, and an exactly repeated request decoded at 101 t/s because
  `ngram-mod` drafted the whole previous answer (acceptance 1.00, mean len 33).
* Reproduce or re-tune with `scripts/decode_speed.sh` in each model folder (the server
  stays up; it prints t/s and per-request acceptance).

## Measured: Flash-Next on halogen (ROCm, 2026-12-05)

The same GGUF served by halogen 0.21.0 instead of Vulkan llama.cpp. GGUF mode
(reuses `UD-Q4_K_XL`), pool 262144, 1 slot, `MAX_TOK=8192`. Prefill/decode are
the engine's own counters; TTFT is the client clock.

| Workload | Prefill | TTFT | Decode | MTP accepted |
|---|---|---|---|---|
| 8,148-tok code prompt, cold | 1153 t/s | 7.1 s | 50.7 t/s | 90.8 % |
| 8,148-tok prompt, repeated | 0 (100 % cache) | 0.01 s | 51.3 t/s | 90.8 % |
| 32,718-tok code prompt, cold | 1152 t/s | 28.4 s | 53.4 t/s | 95.5 % |
| 32,718-tok prompt, repeated | 0 (100 % cache) | 0.01 s | 51.8 t/s | 95.5 % |
| 1,029-tok prompt, 600-tok answer | 501 t/s | 2.1 s | 47.6 t/s | 79.8 % |

Against llama.cpp Vulkan on the same box: decode **+6–12 %** (50–53 vs 47.8
t/s with MTP) and 8k prefill **+49 %** (1153 vs 752–775 t/s). Memory is the
catch: halogen holds 97.1 GiB (79.6 weights + 7.2 KV + 10.3 arena), leaving
~16 GiB, and it needs the whole GPU.

`MAX_TOK` is the setting that decides whether long prompts work here. At 16384
a 32k cold prompt collapsed to **149 t/s (219 s)**: the kernel swapped 3.9 GB of
the trunk (it is not mlocked by default — `Locked: 0 kB`) and stalled in
compaction. At 8192 the same prompt takes **28.4 s**. Keep `vm.swappiness=1` so
the kernel prefers dropping cache over swapping weights.

Prompt cache is exact: a repeated prefix costs 0.01 s and zero prefill tokens,
so only the first turn of an agent session pays the prefill.

### 2026-12-05 follow-ups

* Qwen27 `Q6_K` download finished (22.43 GB); measured on the Vulkan stack
  (greedy, `-c 65536`, MTP n-max 4 / p-min 0.7 / vocab 65536): **code 32.2, prose
  19.4, agentic 31.4 t/s**, draft acceptance 95.5 % / 74.9 % / 58.7 %. That beats
  Q8_0 in every column (21.4 / 14.3 / 25.2) with 6.6 GB less file, so `run.sh`
  defaults to `Q6_K` now (Q8_0 stays the fallback path).
* Qwen4-35B-A3B download completed (UD-Q4_K_XL both shards + mmproj, 36.24 GB).
  The old fork payload could not load it; the folder now ships upstream
  `b13004` (qwen4 pre-tokenizer + `qwen4exp` layout) and Gufo is the default
  engine. Shallow Vulkan numbers: code 70.2 / prose 55.2 / agentic 78.2 t/s,
  2k prefill 1,171 t/s (Gufo: 98.7 / 87.0 / 125.6, prefill 3,038 t/s).

### Qwen4 at 700k: repo-scale bug-fix test (2026-12-13, Vulkan b13004)

`ENGINE=llama CTX=1048576 UBATCH=1024`, q8 KV, MTP+ngram-mod, one slot.
`qwen4-35b-a3b/scripts/test_longctx.py` feeds 694,385 tokens of this repo
(135 files) with one planted operator bug at ~125k depth and asks for the fix.

| Prompt range | Prefill t/s | Decode t/s |
|---|---:|---:|
| 0 → 130k | 775.7 | 40–43 |
| 130k → 350k | 468.9 | 31.5–33.6 |
| 354k → 695k | 302.8 | 30.3 |

LCP prefix reuse restored 353,902 cached tokens for free; the 340k suffix
prefilled in 18.7 min; the model then thought for 7,376 tokens and returned
the exact file/line/buggy/fixed answer (**PASS**, 23 min total, MTP acceptance
47.6 %, ~53 GB GTT). This is the repo-scale stack: GigaChat4's DSA indexer
decays to ~7.5 t/s at 128K, while Qwen4's sparse attention + GDN keeps decode
at ~30 t/s even at 700k.

## Historical: Qwen27 OpenCode adapter on Gufo (ROCm, 2026-12-06)

> Superseded on 2026-12-08 by the official `qwen3.8-27b/` stack (Gufo
> `qwen27-q4` + DFlash2). The adapter folders and weights were removed; the
> numbers below are kept for reference only.

Gufo v0.40.0 now serves the Q6_K OpenCode adapter on port 8082 and is the
default engine for that folder; llama.cpp MTP remains the fallback. Target is
`Qwen3.8-27B-opencode-Q6_K.gufo.gguf` — the original GGUF with only
`tokenizer.chat_template` replaced by the current pinned Qwen3.8 template
(weights byte-identical). Drafting uses the separate 1.14 GB
`Qwen3.8-27B-DFlash2-Q4_K_M.gguf`. Settings: 65536 ctx, one session, thinking
off, `--temperature 0.8 --top-p 1.0`, greedy benchmark requests.

| Workload | llama.cpp + MTP | Gufo + DFlash2 | Change | Draft acceptance (llama / Gufo) |
|---|---:|---:|---:|---:|
| code | 32.2 t/s | **52.4 t/s** | +63 % | 95.5 / 81.1 % |
| prose | 19.4 t/s | **27.1 t/s** | +40 % | 74.9 / 44.6 % |
| agentic edit | 31.4 t/s | **52.5 t/s** | +67 % | 58.7 / 73.2 % |

Prompt cache, 3,598-token code prefix: cold prefill **551.5 t/s**, warm repeat
**0 tokens** evaluated (also 0 after an unrelated request), decode 34.4 t/s.
GPU memory at 64k context: ~**33 GiB GTT** (22.4 GB target + 1.1 GB draft), so
the box has plenty of headroom; the same server at 262144 ctx would use more KV.

Gufo's DFlash2 accepts fewer drafts than llama's embedded MTP on prose, but its
adaptive draft length and same-conversation lookup still win every column,
especially on code-shaped output. The adapter's own embedded template is an
older Qwen3.8 revision that Gufo rejects by hash; `prepare_gufo_gguf.py`
produces the pinned-template copy in a few seconds of streaming I/O.

## Measured: Qwen27 Q4 official + DFlash2 (Gufo 0.41.0, 2026-12-08)

Official `qwen27-q4` target, `--context 32768 --sessions 2 --think off`,
greedy client requests, port 8082. Qwen4 was also resident on 8083 during the
run; total GPU memory was 78.8 GiB of 120. These speed figures were measured at
32K; the stack now serves the full **262144** (256K) window by default, which
keeps the same quality but decodes more slowly at deep context.

| Workload | Result |
|---|---|
| 400-token Python module (code) | **57.5 t/s decode** (6.95 s generation), draft 333/430 accepted (77 %) |
| Tool call, 288-token prompt | **47.1 t/s decode**, prefill **301.5 t/s**, draft 31/39 accepted (79 %) |
| Same 47-token prompt repeated | prompt cache hit: 47 tokens restored, **0 prefill tokens** |
| OpenCode `run` round-trip | ✅ `provider-ok` via `qwen27-local/qwen3.8-27b` |

Gufo's reference for Q4 is 648.89 t/s prefill and up to 71.55 t/s decode; this
host reached 57.5 t/s on a 400-token code answer, with prompt caching removing
almost all repeat prefill.

## Historical author-reported quality (old OpenCode adapter)

| Benchmark | Qwen3.8-27B + OpenCode LoRA | Ornith-1.5-122B |
|---|---|---|
| Verified | 86.0 % | 84.5 % |
| Pro | 61.7 % | — |
| TB 2.1 | 73.0 % | 81.2 % |
| Score / other | 159.0 / 134.7 | 165.7 |
| Reference speed | — | ~25–35 tok/s |

Treat these as claims from the respective model cards; they were not reproduced on this host.

## Minesweeper comparison (in progress)

Same prompt, single self-contained `index.html`, 45 min cap, one model at a time, outputs in
`~/mines_check/<model>/`. Measures wall-clock generation time, completeness (grid/mines, first-click
safety, flood fill, flags, counter, timer, win/lose, restart, no external requests) and quality
(headless Chrome screenshot + DOM, code review).

| Model | Time | Completeness | Quality | Screenshot |
|---|---|---|---|---|
| Qwen3.8-27B + LoRA | 200 s | 9/9 checks | good, minimal; fixed grid, cell-only safe opening | `qwen27_opencode/screenshot.png` |
| Ornith-1.5-122B | 170 s | 9/9 checks | best UX: 3×3 safe zone, responsive, win reveals mines | `ornith_122b/screenshot.png` |
| Qwen3.8-Flash-Next | 165 s | 9/9 checks | classic look, 3×3 safe zone, wrong-flag marking, responsive | `flash_next/screenshot.png` |

All three pass scripted Chrome tests (first-click safety, flood reveal, flags/counter, timer,
restart, loss with all 10 mines shown). Win paths were code-reviewed, not driven (random layout).
Full write-up: `~/mines_check/report.md`.

## Qwen4-35B-A3B Fable-5 Coding Distill (Q4_K_M, coding fine-tune)

`banyohavlusu23/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF` in
`qwen4-35b-a3b-fable-5/`, port 8087, provider `qwen4fable-local/qwen4-fable-5`.
A coding/debugging LoRA fine-tune of Qwen4-35B-A3B merged into the same
`qwen4exp` architecture: **Q4_K_M 21,997,876,448 bytes (22.00 GB)** single GGUF
plus the frozen engram/PLE table (`IQ4_NL` 11.5 GB, hard-linked from the base
Qwen4 stack, passed with `--ple` and kept in system RAM via
`-ot per_layer_token_embd.weight=CPU`). The optional `mmproj-F16.gguf` is also
hard-linked. Engine: upstream llama.cpp `b13004` Vulkan (same payload as base
Qwen4). Best-speed defaults: embedded MTP + `ngram-mod` (`n-max 3`, `p-min 0.0`),
`-fa on`, q8_0 KV, `-b 8192 -ub 2048` (auto 1024 at `CTX >= 524288`),
`--parallel 1`, `--cache-reuse 256`, `--jinja --reasoning-format deepseek`.
Served at 262,144 ctx by default (`CTX=1048576` for the native 1M window).
OpenCode and Pi are registered in `~/.config/opencode/opencode.json` and
`~/.pi/agent/models.json`; live round-trips from both tools returned `provider-ok`.

Measured 2026-12-19 with the base Qwen4 Gufo server stopped (no GPU contention),
one slot, q8_0 KV, MTP + ngram-mod (`n-max 3`, `p-min 0.0`):

| Test | Result |
|---|---|
| API decode code, 250 tok, single passes | 96.1 / 92.1 / 109.7 / 102.4 t/s (typical ~92–110) |
| API decode code, RUNS=3 | avg 205.3 t/s (108.7 / 175.9 / 331.5; ngram-mod long copies) |
| API decode prose, 250 tok, single passes | 73.1 / 84.4 / 76.2 / 73.8 t/s (typical ~73–84) |
| API decode prose, RUNS=3 | avg 74.5 t/s (71.7 / 80.5 / 71.2) |
| API decode agentic rename, 134 tok, single passes | 148.2 / 147.0 / 99.8 / 148.3 t/s |
| API decode agentic rename, RUNS=3 | avg 148.6 t/s (148.6 / 148.7 / 148.4) |
| MTP A/B `n-max 2`, `n-max 4`, `n-max 4 p-min 0.6` | 97.4/75.0/97.2; 114.2/77.6/137.4; 102.0/68.3/103.2 t/s (code/prose/agentic) |
| `test_api.sh` (chat, reasoning split, tool call) | ✅ PASS |
| OpenCode / Pi round-trip | ✅ `provider-ok` / `provider-ok` |
| Serving GTT / RSS at 262,144 ctx | 30.2 GiB / ~3.0 GB after requests |
| Engram table | hard-link to base Qwen4 shard 2; shared, no extra disk |

`n-max 3`, `p-min 0.0` is the best overall default (same as base Qwen4);
pure code/prose are ~92–110 / ~73–84 t/s, while `ngram-mod` accelerates
repetitive/rename edits to ~148 t/s (and the high code RUNS=3 average comes from
50-token accepted copies). The server log confirms the embedded MTP draft
context and notes that `--cache-reuse` is disabled on this hybrid context, as
on base Qwen4. Full notes: `qwen4-35b-a3b-fable-5/README.md`.

## Qwen3-Coder-Next (80B-A3B, alternative)

Qwen3-Next MoE coder (80B total / 3B active, 512 experts, native 262144 ctx,
non-thinking only) in `qwen3-coder-next/`, port 8085, provider
`qwen3coder-local`. Weights: `unsloth/Qwen3-Coder-Next-GGUF`, UD-Q4_K_XL
49.61 GB (79,674,391,296 params); `IQ4_XS` 42.7 GB is the ~44 GB 4-bit option.
Engine: upstream llama.cpp `b13004` Vulkan; Gufo v0.41.0 has no `qwen3_next`
extension yet. Measured 2026-12-11 at 262144 ctx: **51.81 t/s code, 51.49 t/s
prose, 51.35 t/s agentic edit** (250 tok), **52.3 GiB GPU memory** / 57.6 GiB
host RSS+GTT, cold 5-token reply 38.5 t/s. `test_api.sh` (chat + tool call) and
the OpenCode round-trip pass.

## GigaChat4-37B-A4B (37B-A4B, 256K daily / 1M capable, alternative)

Official `ai-sage/GigaChat4-37B-A4B-GGUF` in `gigachat4-37b-a4b/`, port 8086,
provider `gigachat4-local/gigachat4-37b-a4b`. A 37B total / 4B active hybrid:
24 × GatedDeltaNet + 8 × DSA/MLA layers, 192 routed experts (8 active) + 1
shared, one leading dense-FFN layer, native **1,048,576** context, and a
built-in recurrent MTP drafter. One checkpoint serves instant and reasoning
modes; license is **Noncommercial 1.0**. Served at **262,144** by default;
`CTX=1048576` restores the full window.

| Quant | Size on disk | Role |
|---|---:|---|
| **`Q4_K_M`** | **23.25 GB** | **default**; measured fastest, q8_0 KV cache |
| `Q8_0` | 40.74 GB | quality/rollback, ~30% slower decode at depth 0 |
| `Q6_K` | 31.48 GB | middle ground, near-lossless |
| `bf16` | 76.58 GB | two shards, not wired into the downloader |

256K budget with `-ctk q8_0 -ctv q8_0`: Q4_K_M weights **21.7 GiB** + MLA K
cache (8 DSA layers × 576 values/token) **~1.2 GiB** + DSA indexer cache
(8 layers × 128 values/token) **~0.3 GiB** + GDN recurrent state **<0.1 GiB**
≈ **23.2 GiB** before compute buffers; measured GTT with the running server is
**28.8 GiB**. The 1M override adds ~4.4 GiB of q8_0 KV (~33 GiB GTT) or
~11.7 GiB of f16 KV (~39 GiB GTT) — the launcher now auto-selects f16 at
`CTX >= 524288` because it measured +27% prefill at depth (79.2 → 100.4 t/s
pp512 at d65536; q4_0 only reached 80.1 and lost 12% decode). Still
comfortable in the ~120 GiB GTT pool; q8_0 stays the daily 256K choice.

**Runtime:** `gigachat4` is llama.cpp **PR #32767** (head `b7d68b6`), still
open; b13004/b13171 do not contain the architecture. Built with Vulkan into
`gigachat4-37b-a4b/runtime/vulkan/` by `scripts/get_runtime.sh`.

**Measured 2026-12-12**, Q4_K_M weights, q8_0 KV, 262,144 ctx, 8 threads,
MTP-3, 28.8 GiB GTT:

| Test | Decode |
|---|---:|
| 300-token code generation | **80.3 t/s** |
| 300-token prose | **59.3 t/s** |
| 300-token agentic edit | **95.8 t/s** |
| llama-bench tg128, depth 0 (no MTP) | 55.9 t/s |
| llama-bench tg128, depth 64K (no MTP) | 16.3 t/s |

Same flags at Q8_0: 42.1 t/s at depth 0, 15.0 t/s at 64K — Q4_K_M is 9–33%
faster depending on depth, with prefill unchanged (compute-bound: ~1,160 t/s
at depth 0, ~78 t/s at 64K). MTP sweep (code/prose/agentic): n-max 2 =
77.4/63.4/86.4, n-max 3 = 79.7/57.4/95.5, n-max 4 = 78.4/50.3/103.7; n-max 3
stays the balanced default. MTP acceptance is ~0.4–0.7 on novel text and ~0.98
on recitation edits. `test_api.sh` passes plain chat, reasoning split and tool
calls.

**Stability:** ubatch 2048 reproducibly trips the amdgpu compute-ring watchdog
(`vk::DeviceLostError`) from ~64K depth; ubatch 1024 is the largest safe value
and is now the default in all scripts. One PR bug: saving a hybrid GDN+DSA slot
to RAM prompt cache aborts, so the stack runs `--cache-ram 0`. Model-card H100
reference (Q8_0, 1,024-token prompt, 192 output): 139.8 t/s without MTP,
188.9 t/s with MTP-3.

## NemoChonk Nano 95B-A7B (Mistral 5 Nano Preview, 256K daily / 1M capable)

`mistralai/NemoChonk-Nano-95B-A7B-Preview` (GGUF mirror
`unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF`) in `nemochonk-nano-95b-a7b/`,
port 8088, provider `nemochonk-local/nemochonk-nano-95b-a7b`. Mistral's 95.2B
total / 6.7B active MoE (MXFP4 base, tokenizer n4-v6 ~262k vocab), hybrid
GDP linear-attention + DSA sparse-attention, native **1,048,576** context,
multimodal input (text + image, text output), reasoning effort
`low`/`high`/`max` (default `high`), license **Mistral 5 Ecosystem Open-Weight
License**. Trained jointly with NVIDIA through the Nemotron Coalition.

**Default profile:** UD-Q4_K_XL two shards **53.38 GB** + standalone Q8_0 MTP
drafter **3.53 GB** + optional F16 mmproj **3.34 GB** (**60.25 GB** total) in
`models/NemoChonk-Nano-95B-A7B-Preview-GGUF/`, q8_0 KV, served at
**262,144** (`CTX=1048576` for the native 1M window; launcher switches
`UBATCH` to 1024 at 512K+), MTP-3 + `ngram-mod` (`--spec-type
draft-mtp,ngram-mod`), text-only (`VISION=0`; `VISION=1` loads the mmproj).
The trunk GGUF has no embedded nextn head, so the standalone MTP sidecar is
required for speculation. `QUANT=UD-Q8_K_XL` (~58 GB) is the higher-quality
option in `scripts/download_model.sh`.

**Runtime:** upstream llama.cpp **b13467** (`ef5421c58`, 2026-12-18), Vulkan,
with the bundled Mesa RADV driver from the Qwen4 stack. That release carries
the `nemochonk` architecture / GDP + DSA hybrid graph (PR #35028), standalone
MTP draft support (PR #35052), MtMD multimodal support and
`--reasoning-effort` for the Mistral v15 chat template. Details in
`nemochonk-nano-95b-a7b/runtime/README.md`.

Measured 2026-12-19 (gfx1151, 262,144 ctx, q8_0 KV, one slot, 250 generated
tokens per prompt class; full sweep in the folder README):

| Config | code t/s | prose t/s | agentic t/s | draft acceptance (code/prose/agentic) |
|---|---:|---:|---:|---|
| MTP off | 34.41 | 34.34 | 34.30 | — |
| **MTP n-max 2** | **40.18** | **31.28** | **42.52** | 71 % / 47 % / 77 % |
| MTP n-max 2 + ngram-mod | 38.90 | 30.50 | 42.48 | 71 % / 47 % / 62 % |
| MTP n-max 3 (plain) | 34.31 | 27.12 | 41.39 | 53 % / 34 % / 68 % |
| MTP n-max 3 + ngram-mod *(default)* | 34.59 | 27.32 | 41.67 | 53 % / 34 % / 55 % |
| MTP n-max 4 | 30.60 | 27.34 | 39.25 | 45 % / 33 % / 61 % |
| MTP n-max 5 | 27.14 | 11.85 | 16.60 | 40 % / 18 % / 52 % |

MTP-2 without ngram-mod was the best MTP config on every prompt class (and
beat MTP off on code and agentic; plain MTP off was ~3 t/s faster on prose),
while MTP-5 collapsed (prose acceptance 18 %); the launcher default stayed
MTP-3 + ngram-mod (`MTP_NMAX=3 MTP_NGRAM=1`), and MTP-2 is a restart away with
`MTP_NMAX=2 MTP_NGRAM=0 ./scripts/start.sh`. Post-sweep real traffic in
`logs/llama-server.log` (162 requests on the default profile) shows
**~490–530 t/s prefill** on 1.7k–3.5k token prompts and **~29–34 t/s decode**
on 1.0k–1.4k token generations with ~45–53 % draft acceptance (mean accepted
length ~2.4). The stack was rebuilt around upstream b13467, so the older
b13004 bundle cannot load it.

## Muse Glimmer 1.5 30B (Meta, 256K daily / 1M capable)

`unsloth/Muse-Glimmer-1.5-30B-GGUF` in `muse-glimmer-1.5-30b/`, port 8089,
provider `muse-glimmer-local/muse-glimmer-1.5-30b`. Meta's **~29.6B dense
multimodal** model (text + image + video input, text output; 52 layers;
`[Local, Local, Local, Global]` × 13 = **39 SWA-2048 + 13 full-attention
layers**; gated GQA 32/2 heads × 128; hidden 6656; FFN 19,968; 202,048-token
vocabulary; RoPE θ 500,000 on the local layers; native **1,048,576** context;
reasoning effort `low`/`medium`/`high`/`xhigh`, default `xhigh`;
**Apache 2.0**).

**Default profile:** UD-Q4_K_XL **15.69 GB** + DFlash-2 Q4_K_M drafter
**1.88 GB** + optional Q4_K_M mmproj **1.66 GB** (**19.23 GB** total) in
`models/Muse-Glimmer-1.5-30B-GGUF/`, f16 KV, served at **262,144**
(`CTX=1048576` for the native window; f16 KV is ~3.3 GiB at 256K and ~13.1 GiB
at 1M, `KV_TYPE=q8_0` cuts those to ~1.8 / ~7.0 GiB), DFlash-2
`--spec-type draft-dflash2` with n-max 7 / p-min 0 / greedy drafting,
text-only by default (`VISION=0`; `VISION=1` loads the mmproj).

**Runtime:** upstream llama.cpp **b13548** (`18e1bd7e5`), Vulkan, with the
bundled Mesa RADV driver from the sibling stacks. b13004/b13467 already carry
the Glimmer 1.0 `muse-glimmer` text graph, DFlash-2 (`draft-dflash2`) and
`--reasoning-effort`, but not the Glimmer 1.5 vision/video projector type
(`muse-glimmer-1.5`, PR #35153, merged 2026-12-18); b13548 adds it. Details in
`muse-glimmer-1.5-30b/runtime/README.md`.

Measured 2026-12-20 (gfx1151, 262,144 ctx, f16 KV, one slot, 8 threads,
`reasoning_effort=low`, 250 generated tokens per class; full sweep in the
folder README):

| DFlash-2 config | code t/s | prose t/s | agentic t/s | acceptance (code/prose/agentic) |
|---|---:|---:|---:|---|
| off | 15.03 | 15.03 | 15.01 | — |
| n-max 5 | 50.59 | 27.47 | 45.19 | 74 % / 32 % / 65 % |
| n-max 6 | 51.70 | 27.49 | 49.80 | 70 % / 28 % / 64 % |
| **n-max 7 (default)** | **54.55** | **27.09** | **51.02** | 65 % / 25 % / 59 % |
| n-max 8 (single run) | 31.57 | 14.21 | 30.09 | 66 % / 22 % / 59 % |
| n-max 9 (single run) | 29.85 | 14.31 | 31.38 | 59 % / 20 % / 55 % |

Raw `llama-bench` (`-p 512 -n 128 -r 2`, no speculation, f16 KV, ubatch 1024):
pp512 **412.06 / 324.73 / 230.22 t/s** and tg128 **15.19 / 14.59 / 13.47 t/s**
at depth 0 / 32K / 128K. The 14.6 GiB dense trunk is bandwidth-bound at ~15 t/s
without DFlash-2; speculation makes it **~3.4× faster on code and agentic
edits** and ~1.8× on prose, where draft acceptance is only ~25 %. n-max 8–9
falls off a cliff (~30 t/s code, ~14 t/s prose), so keep 7; p-min 0.5/0.8
raised acceptance but lowered throughput, and probabilistic drafting did not
beat greedy overall. With the model-card sampler (`temp 1.0`, top-p 0.95,
top-k 64) the same profile measures ~45–55 t/s code, ~27 t/s prose and
~45–50 t/s agentic (noisier, since sampled continuations change acceptance).

**Memory:** measured **21.5 GiB GTT** text-only at 256K and **23.3 GiB with
`VISION=1`** (mmproj adds ~1.8 GiB). A vision smoke test (red/blue
checkerboard) passed; the runtime caps images at 1024 tokens by default
(model supports 4096). The stack is small enough to coexist with another
resident model, but decode is still bandwidth-bound, so generate on one at a
time.

## Practical notes

* Qwen4-35B-A3B Fable-5 Coding Distill uses the same Qwen4 backbone/engram, with the Fable-5
  coding LoRA merged in. It lives on port 8087 (`qwen4fable-local/qwen4-fable-5`), measured
  **~92–110 t/s code, ~73–84 t/s prose, ~148 t/s repetitive agentic edits** on Vulkan b13004
  (single-slot, stopped Gufo), and exposes the same OpenCode `fast`/`deep` reasoning-effort
  variants; Pi uses it directly as `qwen4fable-local/qwen4-fable-5`.
* Flash-Next is the fastest measured here (47.8 t/s decode with MTP on Vulkan, **50–53 t/s
  on halogen**); the Vulkan stack needs ~112 GB of the 120 GiB pool at 262144 ctx, halogen
  97 GiB at 262144.
* Qwen27 has the smallest weight footprint (19.73 GB at the official
  UD-Q4_K_XL, 33.5 GB at Q8_K_XL) and is tuned for agentic coding with thinking
  off. Its default engine is **Gufo + DFlash2** on port 8082; Gufo's reference
  numbers for Q4 are **648.89 t/s prefill** and up to **71.55 t/s decode**.
* Ornith is the largest quant but a sparse MoE, so decode stays interactive once loaded:
  **31.5 t/s plain, 40–42 t/s with MTP** (embedded nextn head, measured 2026-12-04).
* One server at a time: ports differ, but the GPU memory pool cannot hold Flash-Next and Ornith
  together. Smaller stacks (e.g. GigaChat4 + Inkling) *fit* in GTT together, but decode is
  bandwidth-bound on the one LPDDR5X bus: measured 2026-12-12, GigaChat4 shallow decode halved
  (75→35 t/s code) while Inkling was decoding on the co-resident gufo server.
  Two resident servers are fine if only one is generating; two *generating* servers halve both.
  Context depth is the larger cost for GigaChat4: solo on the default profile it decodes at
  75.5 t/s (code, shallow), 31.6 at 16K and **7.46 at 128K**, where a cold prompt takes 29 min
  of prefill (72.9 t/s). The 7 t/s agent session seen in its log is this depth curve, not a
  configuration fault.
* Rendering/GPU access needs the `/dev/dri/renderD128` ACL; without it llama.cpp silently runs on
  CPU (≈2× slower decode, ≈10× slower prefill).
* `qwen3.8-flash-next-halogen/` holds the ROCm **halogen** deployment for Flash-Next (provider
  `halogen-local`, port 8731). It reuses the existing UD-Q4_K_XL GGUF, so only a 1.5 GiB
  draft head + tokenizer are added; podman 5.7 is installed and the memlock limit raised.
  Pool 262144 / 1 slot / `MAX_TOK` 8192 is the recipe that fits this 122 GB box
  (**97.1 GiB**) — measured **50–53 t/s decode, 1153 t/s prefill at 8k and 1152 t/s at
  32k** (28 s), with exact prompt-cache hits at 0.01 s. It needs the GPU to itself.
  Vendor numbers are ~42–45 tok/s agent turns on a GGUF, 55–57 on its own checkpoint.
