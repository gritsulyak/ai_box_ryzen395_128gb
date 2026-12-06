#!/usr/bin/env python3
"""Create a Gufo-compatible copy of a Qwen3.8-27B-opencode GGUF.

Gufo v0.40.0 only accepts Qwen3.8 chat templates whose SHA-256 is one of its
pinned revisions.  The OpenCode adapter GGUF embeds an older revision of the
same Qwen3.8 template, so Gufo refuses to load it.  This script rewrites only
the `tokenizer.chat_template` metadata value to the current pinned template
(config/chat_template.qwen38-pinned.jinja) and copies the tensor data
unchanged.  Model weights are byte-identical.

The output is written as

    Qwen3.8-27B-opencode-<QUANT>.gufo.gguf

next to the source file, so the original stays usable by the llama.cpp
fallback.  The rewrite is streaming (~22 GB for Q6_K) and atomic.

Usage:
    ./scripts/prepare_gufo_gguf.py Q6_K
    ./scripts/prepare_gufo_gguf.py Q8_0 --force
"""
import argparse
import hashlib
import os
import struct
import sys

SZ = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}


class Reader:
    def __init__(self, fh):
        self.fh = fh

    def read(self, n):
        b = self.fh.read(n)
        if len(b) != n:
            raise EOFError(f"wanted {n} bytes, got {len(b)}")
        return b

    def u32(self):
        return struct.unpack("<I", self.read(4))[0]

    def u64(self):
        return struct.unpack("<Q", self.read(8))[0]

    def string(self):
        return self.read(self.u64())

    def skip_value(self, t):
        if t in SZ:
            self.read(SZ[t])
        elif t == 8:
            self.string()
        elif t == 9:
            et = self.u32()
            n = self.u64()
            if et in SZ:
                self.read(SZ[et] * n)
            elif et == 8:
                for _ in range(n):
                    self.string()
            else:
                raise ValueError(f"unsupported array element type {et}")
        else:
            raise ValueError(f"unsupported metadata type {t}")


def rewrite(source, template_path, dest):
    new_template = open(template_path, "rb").read()

    with open(source, "rb") as fh:
        r = Reader(fh)
        if r.read(4) != b"GGUF":
            raise SystemExit(f"not a GGUF file: {source}")
        version = r.u32()
        ntensors = r.u64()
        nkv = r.u64()

        kvs = []
        alignment = 32
        old_template = None
        for _ in range(nkv):
            key_raw = r.string()
            key = key_raw.decode("utf-8")
            t = r.u32()
            if t == 8:
                val_raw = r.string()
            else:
                start = fh.tell()
                r.skip_value(t)
                end = fh.tell()
                fh.seek(start)
                val_raw = fh.read(end - start)
            if key == "tokenizer.chat_template":
                old_template = val_raw
            if key == "general.alignment" and t == 4:
                alignment = struct.unpack("<I", val_raw)[0]
            kvs.append((key_raw, t, val_raw))

        if old_template is None:
            raise SystemExit("tokenizer.chat_template is missing from the GGUF")
        if old_template == new_template:
            print(f"{source} already uses the pinned template; nothing to do")
            return

        info_start = fh.tell()
        for _ in range(ntensors):
            r.string()
            nd = r.u32()
            r.read(8 * nd)
            r.u32()
            r.read(8)
        info_end = fh.tell()
        fh.seek(info_start)
        info_raw = fh.read(info_end - info_start)

    old_data_start = info_end + (-info_end) % alignment

    def pack_string(b):
        return struct.pack("<Q", len(b)) + b

    meta = bytearray()
    for key_raw, t, val_raw in kvs:
        meta += pack_string(key_raw)
        meta += struct.pack("<I", t)
        if key_raw == b"tokenizer.chat_template":
            meta += pack_string(new_template)
        elif t == 8:
            meta += pack_string(val_raw)
        else:
            meta += val_raw

    prefix = bytearray(b"GGUF") + struct.pack("<IQQ", version, ntensors, nkv)
    prefix += meta + info_raw
    prefix += b"\0" * ((-len(prefix)) % alignment)

    print(f"source      : {source}")
    print(f"old template: {len(old_template)} bytes  sha256 {hashlib.sha256(old_template).hexdigest()}")
    print(f"new template: {len(new_template)} bytes  sha256 {hashlib.sha256(new_template).hexdigest()}")
    print(f"tensors     : {ntensors}   metadata keys: {nkv}   alignment: {alignment}")
    print(f"data start  : {old_data_start} -> {len(prefix)} (delta {len(prefix) - old_data_start:+d})")

    tmp = dest + ".partial"
    copied = 0
    with open(source, "rb") as src, open(tmp, "wb") as dst:
        dst.write(prefix)
        src.seek(old_data_start)
        while True:
            chunk = src.read(1024 * 1024 * 1024)
            if not chunk:
                break
            dst.write(chunk)
            copied += len(chunk)
            print(f"\rdata copied: {copied / 2**30:.1f} GiB", end="", file=sys.stderr, flush=True)
        dst.flush()
        os.fsync(dst.fileno())
    print(file=sys.stderr)
    os.replace(tmp, dest)
    print(f"wrote       : {dest} ({os.path.getsize(dest)} bytes)")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("quant", help="quant suffix, e.g. Q6_K or Q8_0")
    ap.add_argument("--force", action="store_true", help="overwrite an existing .gufo.gguf")
    ap.add_argument("--template", default=None,
                    help="template jinja (default: config/chat_template.qwen38-pinned.jinja)")
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    models = os.path.join(root, "models", "Qwen3.8-27B-opencode-adapted-GGUF")
    source = os.path.join(models, f"Qwen3.8-27B-opencode-{args.quant}.gguf")
    dest = os.path.join(models, f"Qwen3.8-27B-opencode-{args.quant}.gufo.gguf")
    template = args.template or os.path.join(root, "config", "chat_template.qwen38-pinned.jinja")

    if not os.path.isfile(source):
        sys.exit(f"source model not found: {source}")
    if not os.path.isfile(template):
        sys.exit(f"template not found: {template}")
    if os.path.exists(dest) and not args.force:
        print(f"{dest} already exists (use --force to rewrite)")
        return

    rewrite(source, template, dest)


if __name__ == "__main__":
    main()
