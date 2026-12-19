# Runtime — NemoChonk-capable llama.cpp (upstream b13467)

NemoChonk support landed in **llama.cpp b13467** (commit `ef5421c58`,
built 2026-12-18): the `nemochonk` architecture / GDP linear-attention + DSA
sparse-attention hybrid graph (PR #35028), standalone MTP draft support (PR
#35052), multimodal MtMD support, and `--reasoning-effort` for the Mistral v15
chat template. Earlier release bundles reject `general.architecture=nemochonk`.

This stack bundles the upstream Vulkan release, not a custom build:

* Release: <https://github.com/ggml-org/llama.cpp/releases/tag/b13467>
* Payload: `llama-b13467-bin-ubuntu-vulkan-x64.tar.gz`
* Binaries: `runtime/vulkan/bin/` (upstream build + shared libs)
* GPU driver: `runtime/vulkan/driver/` (Mesa RADV / libdrm, gfx1151),
  reused from `../qwen4-35b-a3b/runtime/vulkan/driver/`
* Launcher: `runtime/vulkan/_run` sets `VK_ICD_FILENAMES`,
  `VK_DRIVER_FILES`, and `LD_LIBRARY_PATH` to the bundled driver and libs,
  then execs `bin/<tool>`. `llama-server`, `llama-bench`, `llama-cli`, and
  `llama-gguf-split` are symlinks to `_run`.

`runtime/vulkan/` itself is gitignored (binary payload). To recreate it:

```bash
cd llm_set/nemochonk-nano-95b-a7b/runtime
curl -L -o /tmp/llama-b13467-vulkan.tar.gz \
  https://github.com/ggml-org/llama.cpp/releases/download/b13467/llama-b13467-bin-ubuntu-vulkan-x64.tar.gz
mkdir -p vulkan/bin
tar -xzf /tmp/llama-b13467-vulkan.tar.gz -C vulkan/bin --strip-components=1
cp -a ../../qwen4-35b-a3b/runtime/vulkan/driver vulkan/driver
# restore _run + tool symlinks as shown above
./vulkan/llama-server --version
./vulkan/llama-server --list-devices
```

Verified on this host:

```
version: 1.2.0-dev (build 13467, commit ef5421c58)
Vulkan0: AMD Radeon 8060S Graphics (RADV STRIX_HALO)
```

Provenance also recorded in `runtime/vulkan/MANIFEST.txt` in the local
(gitignored) bundle.
