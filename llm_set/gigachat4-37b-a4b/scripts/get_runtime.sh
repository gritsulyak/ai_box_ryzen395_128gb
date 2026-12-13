#!/usr/bin/env bash
# Build the GigaChat4-capable llama.cpp runtime (upstream PR #32767) with Vulkan.
#
# The numbered llama.cpp release bundles (b13004, b13171, ...) do not contain the
# `gigachat4` architecture / pre-tokenizer yet, so this stack cannot reuse them.
# This script clones the PR branch once under .scratch/, builds llama-server,
# llama-bench and llama-cli, and installs them into runtime/vulkan/bin/ with the
# same layout as the other model folders.
#
#   ./scripts/get_runtime.sh
#   PR=32767 JOBS=16 ./scripts/get_runtime.sh
#   LLAMA_SRC=~/src/llama.cpp ./scripts/get_runtime.sh
#
# Requires: git, cmake, a C++ compiler, Vulkan headers and glslc.
#   Debian/Ubuntu: sudo apt install git cmake build-essential libvulkan-dev glslc
#   (or a Vulkan SDK with VULKAN_SDK set)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
SRC="${LLAMA_SRC:-$ROOT/.scratch/llama.cpp}"
PR="${PR:-32767}"
JOBS="${JOBS:-$(nproc)}"
REF="${REF:-../qwen3-coder-next/runtime/vulkan}"

runtime_has_gigachat4() {
  local f
  # Shared lib when the build produces one, otherwise the statically linked server.
  for f in "$BUNDLE"/bin/libllama.so* "$BUNDLE"/bin/llama-server; do
    [ -e "$f" ] || continue
    # grep -c (not -q) so it never closes the pipe early under `pipefail`.
    if strings "$f" 2>/dev/null | grep -c 'gigachat4' >/dev/null; then
      return 0
    fi
  done
  return 1
}

if runtime_has_gigachat4; then
  echo "runtime already supports gigachat4: $BUNDLE"
  "$BUNDLE/llama-server" --version 2>&1 | head -1 || true
  exit 0
fi

for tool in git cmake glslc; do
  command -v "$tool" >/dev/null || {
    echo "missing build tool: $tool" >&2
    echo "  sudo apt install git cmake build-essential libvulkan-dev glslc" >&2
    exit 1
  }
done
command -v c++ >/dev/null || command -v g++ >/dev/null || {
  echo "missing C++ compiler (sudo apt install build-essential)" >&2
  exit 1
}
if [ ! -f /usr/include/vulkan/vulkan.h ] && [ -z "${VULKAN_SDK:-}" ]; then
  echo "Vulkan headers not found (sudo apt install libvulkan-dev, or set VULKAN_SDK)" >&2
  exit 1
fi

mkdir -p "$ROOT/.scratch"
if [ ! -d "$SRC" ]; then
  echo "==> cloning llama.cpp into $SRC"
  git clone --depth 1 https://github.com/ggml-org/llama.cpp.git "$SRC"
fi

if [ -d "$SRC/.git" ]; then
  echo "==> fetching PR #$PR"
  # Remote-tracking ref + detached checkout, so a re-run can force-update it even
  # while the PR branch moves and the shallow clone grows.
  git -C "$SRC" fetch --no-tags --update-shallow --depth 1 origin \
    "+pull/$PR/head:refs/remotes/pr/$PR"
  git -C "$SRC" checkout -f --detach "refs/remotes/pr/$PR"
  git -C "$SRC" rev-parse --short HEAD
else
  echo "==> using source tree without git metadata: $SRC"
  echo "    (expected at PR #$PR head; no fetch/checkout)"
fi
SHA="$(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || echo "pr-$PR")"

echo "==> configuring Vulkan build"
cmake -S "$SRC" -B "$SRC/build-vulkan" \
  -DCMAKE_BUILD_TYPE=Release \
  -DGGML_VULKAN=ON \
  -DGGML_NATIVE=ON \
  -DLLAMA_CURL=OFF \
  -DLLAMA_BUILD_TESTS=OFF \
  -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_APP=OFF \
  -DLLAMA_USE_PREBUILT_UI=OFF

echo "==> building with $JOBS jobs"
cmake --build "$SRC/build-vulkan" --config Release --parallel "$JOBS" \
  --target llama-server llama-bench llama-cli

echo "==> installing into $BUNDLE/bin"
mkdir -p "$BUNDLE/bin"
cp -a "$SRC/build-vulkan/bin/." "$BUNDLE/bin/"

# Reuse the bundled Mesa RADV driver and the max-perf launcher from another
# stack; only the llama.cpp payload changes.
case "$REF" in
  /*) REF_ABS="$REF" ;;
  *)  REF_ABS="$(cd "$ROOT/.." && pwd)/${REF#../}" ;;
esac
if [ -d "$REF_ABS/driver" ] && [ ! -d "$BUNDLE/driver" ]; then
  cp -a "$REF_ABS/driver" "$BUNDLE/"
fi
if [ -f "$REF_ABS/_run" ]; then
  cp -a "$REF_ABS/_run" "$BUNDLE/_run"
  chmod +x "$BUNDLE/_run"
fi
if [ ! -f "$BUNDLE/_run" ]; then
  # No reference stack to borrow from: minimal launcher, system Vulkan.
  cat > "$BUNDLE/_run" <<'EOF'
#!/usr/bin/env bash
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
export LD_LIBRARY_PATH="$HERE/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$HERE/bin/$(basename "$0")" "$@"
EOF
  chmod +x "$BUNDLE/_run"
fi

for b in llama-server llama-bench llama-cli llama-gguf-split; do
  [ -x "$BUNDLE/bin/$b" ] || continue
  ln -sf _run "$BUNDLE/$b"
done

cat > "$BUNDLE/MANIFEST.txt" <<EOF
Runtime payload: llama.cpp PR #$PR ($SHA, built $(date -I)).
Source: https://github.com/ggml-org/llama.cpp/pull/$PR
Why: adds the \`gigachat4\` architecture, pre-tokenizer, chat template and MTP
     support required by GigaChat4-37B-A4B.
Bundled driver: reused from the Qwen3-Coder-Next stack (Mesa RADV, gfx1151).
Rebuild: ./scripts/get_runtime.sh
EOF

if ! runtime_has_gigachat4; then
  echo "build finished but runtime/vulkan/bin does not advertise gigachat4" >&2
  ls -l "$BUNDLE/bin" >&2
  exit 1
fi
echo "runtime ready: $BUNDLE/llama-server"
"$BUNDLE/llama-server" --version 2>&1 | head -1 || true
