#!/usr/bin/env bash
# Fetch the full Muse-Glimmer-1.5 Vulkan llama.cpp runtime (upstream b13548).
#
# The sibling b13004/b13467 payloads already carry the Glimmer 1.0
# `muse-glimmer` text graph (PR #26841), DFlash-2 (`draft-dflash2`) and
# `--reasoning-effort`, but not the Glimmer 1.5 vision/video projector type
# (`muse-glimmer-1.5`, PR #35153, merged 2026-12-18). b13548 adds it.
# This downloads the Ubuntu Vulkan release tarball, unpacks it into
# runtime/vulkan/bin/ and reuses the bundled Mesa RADV driver from a sibling
# stack (so gfx1151 does not depend on the host Mesa).
#
#   ./scripts/get_runtime.sh
#   VERSION=b13548 ./scripts/get_runtime.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
VERSION="${VERSION:-b13548}"
URL="https://github.com/ggml-org/llama.cpp/releases/download/$VERSION/llama-$VERSION-bin-ubuntu-vulkan-x64.tar.gz"

runtime_has_muse() {
  local f mtmd=0 llama=0 common=0
  for f in "$BUNDLE"/bin/libmtmd.so*; do
    [ -e "$f" ] || continue
    # grep -c (not -q) so it never closes the pipe early under `pipefail`.
    if strings "$f" 2>/dev/null | grep -c 'muse-glimmer-1.5' >/dev/null; then
      mtmd=1
    fi
  done
  for f in "$BUNDLE"/bin/libllama.so*; do
    [ -e "$f" ] || continue
    if strings "$f" 2>/dev/null | grep -c 'muse-glimmer' >/dev/null; then
      llama=1
    fi
  done
  for f in "$BUNDLE"/bin/libllama-common.so*; do
    [ -e "$f" ] || continue
    if strings "$f" 2>/dev/null | grep -c 'draft-dflash2' >/dev/null; then
      common=1
    fi
  done
  [ "$mtmd" = 1 ] && [ "$llama" = 1 ] && [ "$common" = 1 ]
}

if [ -x "$BUNDLE/llama-server" ] && runtime_has_muse; then
  echo "runtime already supports muse-glimmer: $BUNDLE"
  "$BUNDLE/llama-server" --version 2>&1 | head -1 || true
  exit 0
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "==> downloading llama.cpp $VERSION Vulkan release"
python3 - "$URL" "$tmp/llama.tar.gz" <<'PY'
import sys, urllib.request
url, out = sys.argv[1], sys.argv[2]
with urllib.request.urlopen(url, timeout=120) as r, open(out, "wb") as f:
    while True:
        b = r.read(1 << 20)
        if not b:
            break
        f.write(b)
PY

mkdir -p "$BUNDLE/bin"
tar xzf "$tmp/llama.tar.gz" --strip-components=1 -C "$BUNDLE/bin"

# Reuse the bundled Mesa RADV + libdrm driver from a sibling stack. Without a
# sibling the system Vulkan ICD is used.
for ref in qwen3-coder-next qwen4-35b-a3b nemochonk-nano-95b-a7b gigachat4-37b-a4b; do
  if [ -d "$ROOT/../$ref/runtime/vulkan/driver" ]; then
    rm -rf "$BUNDLE/driver"
    cp -a "$ROOT/../$ref/runtime/vulkan/driver" "$BUNDLE/driver"
    echo "==> bundled driver reused from $ref"
    break
  fi
done

cat > "$BUNDLE/_run" <<'EOF'
#!/usr/bin/env bash
# Self-contained launcher: bundled Mesa RADV + libdrm (when present), upstream llama.cpp.
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
if [ -d "$HERE/driver" ]; then
  export VK_ICD_FILENAMES="$HERE/driver/radeon_icd.x86_64.json"
  export VK_DRIVER_FILES="$VK_ICD_FILENAMES"
  export LD_LIBRARY_PATH="$HERE/driver:$HERE/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
else
  export LD_LIBRARY_PATH="$HERE/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
exec "$HERE/bin/$(basename "$0")" "$@"
EOF
chmod +x "$BUNDLE/_run"
for b in llama-server llama-bench llama-cli llama-mtmd-cli; do
  [ -x "$BUNDLE/bin/$b" ] && ln -sf _run "$BUNDLE/$b"
done

if ! runtime_has_muse; then
  echo "runtime payload still lacks muse-glimmer support" >&2
  exit 1
fi

cat > "$BUNDLE/MANIFEST.txt" <<EOF
Runtime payload: upstream llama.cpp $VERSION (built $(date -u +%F)).
Source: $URL
Why: Glimmer 1.5 vision/video projector type \`muse-glimmer-1.5\` (PR #35153).
     The sibling b13004/b13467 payloads already have the Glimmer 1.0 text
     graph, DFlash-2 (\`--spec-type draft-dflash2\`) and \`--reasoning-effort\`,
     but not the 1.5 projector.
Bundled driver: reused from a sibling stack (Mesa RADV / libdrm, gfx1151).
EOF
echo "==> runtime ready: $("$BUNDLE/llama-server" --version 2>&1 | head -1)"
