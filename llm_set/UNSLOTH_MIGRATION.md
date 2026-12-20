# Unsloth quantization report

Scope: the 11 models managed by `control.py`. Goal: use Unsloth dynamic
(`UD-*`) quants where available to improve decode speed without losing quality.
This host is decode-bandwidth-bound on the 256-bit LPDDR5X bus, so tokens/s ≈
1 / (bytes streamed per token).

## Current state

| Model | Port | Engine | Weight quant | Source | Unsloth? | Decode (measured) |
|---|---|---|---|---|---|---|
| qwen3.8-flash-next | 8080 | llama.cpp Vulkan fork | UD-Q4_K_XL | unsloth | ✅ | 47.8 t/s MTP |
| ornith-1.5-122b | 8081 | llama.cpp Vulkan fork | UD-Q4_K_XL | unsloth | ✅ | 40–42 t/s MTP |
| qwen3.8-27b | 8082 | Gufo + DFlash2 | UD-Q4_K_XL | Gufo `qwen27-q4` | ✅ | 57.5 t/s |
| qwen4-35b-a3b | 8083 | Gufo / llama.cpp Vulkan | UD-Q4_K_XL | unsloth | ✅ | 98.7 / 70 t/s |
| qwen3.8-flash-next-halogen | 8731 | halogen ROCm | UD-Q4_K_XL | reuses Flash-Next | ✅ | 50–53 t/s |
| inkling-2-mini | 8084 | Gufo | UD-Q4_K_XL | unsloth | ✅ | 97.6 t/s |
| qwen3-coder-next | 8085 | llama.cpp b13004 Vulkan | UD-Q4_K_XL | unsloth | ✅ | 51.8 t/s |
| gigachat4-37b-a4b | 8086 | llama.cpp PR #32767 Vulkan | Q4_K_M | ai-sage | ❌ | 80.3 / 59.3 / 95.8 t/s |
| qwen4-35b-a3b-fable-5 | 8087 | llama.cpp b13004 Vulkan | Q4_K_M fine-tune | banyohavlusu23 | n/a | ~92–110 code / ~73–84 prose / ~148 edit t/s |
| nemochonk-nano-95b-a7b | 8088 | llama.cpp b13467 Vulkan | UD-Q4_K_XL | unsloth mirror | ✅ | 40.2 / 31.3 / 42.5 t/s (MTP-2) |
| muse-glimmer-1.5-30b | 8089 | llama.cpp b13548 Vulkan | UD-Q4_K_XL | unsloth | ✅ | 54.6 / 27.1 / 51.0 t/s |

Nine stacks use Unsloth UD quants (halogen reuses Flash-Next). Fable-5 is a
Q4_K_M fine-tune with no Unsloth variant; GigaChat4 has no Unsloth GGUF.

## Ornith-1.5-122B — migrated

`scripts/download_model.sh` and `run.sh` now default to `UD-Q4_K_XL` from
`unsloth/Ornith-1.5-122B-GGUF` (3 shards, 79.71 GB; `QUANT=UD-Q3_K_XL` is
59.76 GB, ~21% smaller / ~20% faster if bandwidth matters more than quality).
The embedded nextn MTP head remains high precision; MTP flags stay
`draft-mtp,ngram-mod`, n-max 2, vocab 65536. Old Q4_K_M files can be removed.

## GigaChat4-37B-A4B — deferred

No Unsloth GGUF exists for `gigachat4`; the GDN+DSA/MLA hybrid still needs
llama.cpp PR #32767. Keep `Q4_K_M` (measured 9–33% faster than Q8_0);
`Q8_0` and `Q6_K` remain available for quality/rollback. Revisit only if
Unsloth publishes the architecture.

## Other stacks

Flash-Next, Qwen3.8-27B, Qwen4, Inkling, Coder-Next, NemoChonk and Muse
Glimmer are already on UD-Q4_K_XL; moving up to Q6/Q8 trades speed for quality,
while Q3/IQ quants trade quality for size. The current defaults sit at the
speed/quality optimum for this box.
