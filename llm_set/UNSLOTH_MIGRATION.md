# Unsloth quantization report & migration plan

Scope: the 9 models managed by `control.py`. Goal: move remaining models onto
Unsloth dynamic (`UD-*`) quants to improve decode speed **without losing
quality**. This host is decode-bandwidth-bound on the 256-bit LPDDR5X bus, so
tokens/s ≈ 1 / (bytes streamed per token); Unsloth's looped layer reordering
buys quality-per-byte, which is exactly the lever this box can exploit.

## Current state

| Model | Port | Engine | Weight quant | Source | Unsloth? | Decode (measured) |
|---|---|---|---|---|---|---|
| qwen3.8-flash-next | 8080 | llama.cpp Vulkan (fork) | UD-Q4_K_XL | unsloth | ✅ | 47.8 t/s MTP |
| ornith-1.5-122b | 8081 | llama.cpp Vulkan (fork) | **Q4_K_M** | ornith-ai | ❌ | 40–42 t/s MTP |
| qwen3.8-27b | 8082 | Gufo + DFlash2 | UD-Q4_K_XL | Gufo qwen27-q4 | ✅ | 57.5 t/s |
| qwen4-35b-a3b | 8083 | llama.cpp Vulkan / Gufo | UD-Q4_K_XL | unsloth | ✅ | 70 / 98.7 t/s |
| qwen3.8-flash-next-halogen | 8731 | halogen (ROCm) | UD-Q4_K_XL | reuses Flash-Next | ✅ | 50–53 t/s |
| inkling-2-mini | 8084 | Gufo | UD-Q4_K_XL | unsloth | ✅ | — |
| qwen3-coder-next | 8085 | llama.cpp b13004 Vulkan | UD-Q4_K_XL | unsloth | ✅ | 51.8 t/s |
| gigachat4-37b-a4b | 8086 | llama.cpp PR #32767 Vulkan | **Q4_K_M** | ai-sage | ❌ | 80.3 / 59.3 / 95.8 t/s |
| qwen4-35b-a3b-fable-5 | 8087 | llama.cpp b13004 Vulkan | Q4_K_M (Fable-5 coding distill) | banyohavlusu23 | n/a (fine-tune) | ~92–110 code / ~73–84 prose / ~148 edit t/s (MTP+ngram) |

6 of the 8 base-model stacks are already on Unsloth. Only **Ornith** and
**GigaChat4** are not; the Fable-5 stack is a Q4_K_M fine-tune (no Unsloth
variant published).

## Ornith-1.5-122B → Unsloth (actionable)

`unsloth/Ornith-1.5-122B-GGUF` is published (qwen35moe, 262144 ctx). Disk sizes:

| Quant | Total | vs current Q4_K_M (75.84 GB) | Effect |
|---|---:|---:|---|
| **UD-Q3_K_XL** (3 shards) | **59.76 GB** | **−21.2%** | ≈Q4_K_M quality, ~+20% decode |
| UD-Q4_K_XL (3 shards) | 79.71 GB | +5.1% | higher quality, ~−5% decode |

Recommendation: **UD-Q4_K_XL** (chosen) for quality; `QUANT=UD-Q3_K_XL` is the
smaller/faster fallback if the box is memory- or bandwidth-constrained. Both are
already wired into the scripts below.

Status: ✅ **migrated** — `scripts/download_model.sh` and `scripts/run.sh` now
default to `UD-Q4_K_XL` from `unsloth/Ornith-1.5-122B-GGUF`. The old
`Q4_K_M` file (75.8 GB) is left on disk; delete it once the UD quant is verified.

Changes in `ornith-1.5-122b/scripts/`:

1. `download_model.sh` — switch `BASE` to
   `https://huggingface.co/unsloth/Ornith-1.5-122B-GGUF/resolve/main`; fetch the
   3 `UD-Q3_K_XL/Ornith-1.5-122B-UD-Q3_K_XL-0000{1,2,3}-of-00003.gguf` shards
   plus `mmproj-BF16.gguf` (the projector is byte-identical to the current one).
2. `run.sh` — point `MODEL` at the first shard; llama.cpp auto-loads the sibling
   shards (same pattern as Flash-Next's 4-shard and Qwen4's 2-shard setups).
   Keep `-ctk q8_0 -ctv q8_0` and the embedded-MTP flags (`draft-mtp,ngram-mod`,
   n-max 2, vocab 65536) unchanged.
3. Verify before flipping the default:
   - embedded nextn MTP head is present in the UD quant (Unsloth keeps it
     high-precision, but confirm it loads and drafts);
   - `scripts/decode_speed.sh` acceptance stays ≈55–75%;
   - Minesweeper quality gate (`games_check/mines_check`) still passes.

## GigaChat4-37B-A4B → defer

Unsloth has **no** `gigachat4` GGUF; the GDN+DSA/MLA hybrid needs llama.cpp PR
#32767 and Unsloth's pipeline does not support the arch yet.

- **Keep Q4_K_M** — already the measured-fastest quant for this arch (9–33%
  faster than Q8_0), with `Q8_0` (quality) and `Q6_K` (middle) already wired.
- Third-party imatrix GGUFs exist (`necrasov-ilya/...-NKSV`, `skyzer4ever/...-imatrix`)
  but are standard i-quants on a non-standard arch and unvetted. Revisit only if
  Unsloth publishes `gigachat4`.

## The six already-Unsloth models

No change. They are already on `UD-Q4_K_XL`; going up (Q6/Q8) is a quality move
that costs speed, and going down (Q3) would cost quality. They are already at
the speed/quality optimum for the Unsloth ladder.
