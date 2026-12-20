# Runtime for Muse Glimmer 1.5

Upstream llama.cpp **b13548** (Vulkan, x64) unpacked by `scripts/get_runtime.sh`
into `vulkan/bin/`. It adds the Glimmer 1.5 vision/video projector type
(`muse-glimmer-1.5`, PR #35153, merged 2026-12-18). The sibling b13004/b13467
payloads already carry the Glimmer 1.0 `muse-glimmer` architecture (PR #26841),
DFlash-2 (`--spec-type draft-dflash2`) and `--reasoning-effort`, but not the
1.5 projector.

The bundled Mesa RADV / libdrm driver is reused from the sibling stacks so the
Vulkan backend runs on gfx1151 without depending on the host Mesa. Binaries are
git-ignored; rebuild/download with `./scripts/get_runtime.sh`.

```bash
./runtime/vulkan/llama-server --version   # build 13548
```
