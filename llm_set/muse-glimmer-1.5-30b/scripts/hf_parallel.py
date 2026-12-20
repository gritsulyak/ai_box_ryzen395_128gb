#!/usr/bin/env python3
"""Resumable parallel HTTP downloader for Hugging Face files.

Single-stream wget on this link runs at ~4-9 MB/s; range requests scale with
connections, so files are fetched in independent chunks and assembled at the end.

Usage: hf_parallel.py <url> <output> [workers] [chunk_mb]
Progress is stored in <output>.parts/ and resumed on re-run. The output file is
only created once every chunk is complete, so a partial run never looks finished.
"""
import os
import sys
import threading
import time
import urllib.request

CHUNK = 32 * 1024 * 1024


def head_size(url, token):
    req = urllib.request.Request(url, method="HEAD")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=60) as r:
        return int(r.headers["Content-Length"])


class Downloader:
    def __init__(self, url, out, workers, chunk_mb, token):
        self.url, self.out, self.workers = url, out, workers
        self.chunk = chunk_mb * 1024 * 1024
        self.token = token
        self.parts = out + ".parts"
        os.makedirs(self.parts, exist_ok=True)
        self.size = head_size(url, token)
        self.lock = threading.Lock()
        self.done_bytes = 0
        self.start = time.time()
        self.failed = []

    def path(self, i):
        return os.path.join(self.parts, f"{i:06d}")

    def chunk_range(self, i):
        lo = i * self.chunk
        hi = min(lo + self.chunk, self.size) - 1
        return lo, hi

    def report(self, force=False):
        now = time.time()
        if not force and now - getattr(self, "_last", 0) < 15:
            return
        self._last = now
        with self.lock:
            done = self.done_bytes
        dt = max(now - self.start, 0.001)
        print(f"  {os.path.basename(self.out)}: {done / 1e9:.2f}/{self.size / 1e9:.2f} GB "
              f"({100 * done / self.size:.0f}%) {done / dt / 1e6:.1f} MB/s", flush=True)

    def worker(self, i):
        lo, hi = self.chunk_range(i)
        want = hi - lo + 1
        p = self.path(i)
        for attempt in range(12):
            have = os.path.getsize(p) if os.path.exists(p) else 0
            if have == want:
                with self.lock:
                    self.done_bytes += want
                self.report()
                return
            try:
                req = urllib.request.Request(self.url, headers={
                    "Range": f"bytes={lo + have}-{hi}"})
                if self.token:
                    req.add_header("Authorization", f"Bearer {self.token}")
                with urllib.request.urlopen(req, timeout=120) as r, open(p, "ab") as f:
                    while True:
                        b = r.read(1024 * 1024)
                        if not b:
                            break
                        f.write(b)
                        with self.lock:
                            self.done_bytes += len(b)
                        self.report()
                if os.path.getsize(p) == want:
                    self.report()
                    return
            except Exception as e:  # network hiccups are expected, resume the chunk
                print(f"  chunk {i} attempt {attempt + 1}: {e}", flush=True)
                time.sleep(min(5 * (attempt + 1), 30))
        self.failed.append(i)

    def seed_from_partial(self):
        """Turn a contiguous partial download (e.g. an interrupted wget file) into
        chunk files, so already-downloaded bytes are not fetched again."""
        if not os.path.exists(self.out):
            return False
        sz = os.path.getsize(self.out)
        if sz == self.size:
            print(f"already complete: {self.out}", flush=True)
            try:
                os.rmdir(self.parts)
            except OSError:
                pass
            return True
        if sz > self.size:
            raise SystemExit(f"{self.out} is larger than the remote file; delete it")
        nfull = sz // self.chunk
        with open(self.out, "rb") as f:
            for i in range(nfull):
                p = self.path(i)
                data = f.read(self.chunk)
                if os.path.exists(p) and os.path.getsize(p) == len(data):
                    continue
                with open(p, "wb") as o:
                    o.write(data)
            rest = sz - nfull * self.chunk
            if rest:
                with open(self.path(nfull), "wb") as o:
                    o.write(f.read(rest))
        os.unlink(self.out)  # the bytes now live in the chunk files
        print(f"seeded {sz / 1e9:.2f} GB from the partial download", flush=True)
        return False

    def run(self):
        if self.seed_from_partial():
            return
        n = (self.size + self.chunk - 1) // self.chunk
        idx = iter(range(n))
        threads = []

        def loop():
            while True:
                with self.lock:
                    try:
                        i = next(idx)
                    except StopIteration:
                        return
                self.worker(i)

        for _ in range(self.workers):
            t = threading.Thread(target=loop, daemon=True)
            t.start()
            threads.append(t)
        for t in threads:
            t.join()
        if self.failed:
            raise SystemExit(f"chunks failed: {self.failed}; re-run to resume")
        self.report(force=True)
        tmp = self.out + ".assembling"
        with open(tmp, "wb") as out:
            for i in range(n):
                with open(self.path(i), "rb") as f:
                    while True:
                        b = f.read(8 * 1024 * 1024)
                        if not b:
                            break
                        out.write(b)
        if os.path.getsize(tmp) != self.size:
            raise SystemExit("assembled size mismatch; re-run to resume")
        os.replace(tmp, self.out)
        for i in range(n):
            os.unlink(self.path(i))
        os.rmdir(self.parts)
        print(f"DONE {self.out} ({self.size / 1e9:.2f} GB in "
              f"{time.time() - self.start:.0f}s)", flush=True)


if __name__ == "__main__":
    url, out = sys.argv[1], sys.argv[2]
    workers = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    chunk_mb = int(sys.argv[4]) if len(sys.argv) > 4 else 32
    # One writer per output. Two concurrent runs append to the same chunk files,
    # which corrupts them and makes the range requests fail with HTTP 400.
    lock = out + ".lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        try:
            other = int(open(lock).read().strip() or 0)
        except (OSError, ValueError):
            other = 0
        if other and os.path.exists(f"/proc/{other}"):
            sys.exit(f"another downloader (pid {other}) is writing {out}; refusing to start a second one")
        os.unlink(lock)  # stale lock from a dead process
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    os.write(fd, str(os.getpid()).encode())
    os.close(fd)
    try:
        Downloader(url, out, workers, chunk_mb, os.environ.get("HF_TOKEN", "")).run()
    finally:
        try:
            os.unlink(lock)
        except OSError:
            pass
