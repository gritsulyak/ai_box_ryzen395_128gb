# Runtime — GigaChat4-capable llama.cpp

This stack needs a llama.cpp newer than the release bundles used by the other
folders. GigaChat4 support (`gigachat4` architecture, pre-tokenizer and
parser) lives in upstream **PR #32767**, which is still open as of 2026-12-11:

* PR: <https://github.com/ggml-org/llama.cpp/pull/32767>
* benchmarked commit in the model card: `0541e50e2f` (2026-11-23)
* known-good PR head: `b7d68b6e` (subject to change while the PR is open)

`../scripts/get_runtime.sh` clones the PR branch, builds `llama-server`,
`llama-bench` and `llama-cli` with `GGML_VULKAN=ON`, and installs the payload
under `runtime/vulkan/` using the same layout as the other stacks. It needs
`cmake`, a C++ compiler, the Vulkan headers and `glslc`; on Ubuntu:

```bash
sudo apt install cmake build-essential libvulkan-dev glslc
```

The layout:

```
runtime/vulkan/
├── _run                  launcher (bundled Mesa RADV + libdrm, max-perf env)
├── llama-server -> _run
├── llama-bench  -> _run
├── llama-cli    -> _run
├── driver/               reused from ../qwen3-coder-next/runtime/vulkan/
└── bin/                  freshly built PR #32767 binaries
```

The driver/launcher are copied from the Qwen3-Coder stack when they are not
already present, so only `bin/` changes. Re-run the script after the PR is
updated; it rebuilds in `.scratch/llama.cpp` and overwrites `bin/`.

Once the PR merges into a numbered release, replace this build with that
release's `llama-bXXXXX-bin-ubuntu-vulkan-x64.tar.gz` and leave the driver
bundle as is.
