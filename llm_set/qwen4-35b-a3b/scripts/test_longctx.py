#!/usr/bin/env python3
"""Long-context repo test: ~700k tokens in, one planted one-line bug out.

Builds a corpus from tracked repo text files (real tokenizer counts via the
server's /tokenize), plants exactly one operator bug in a known file, then
measures prefill/decode at increasing depths and asks the model to find the
bug. Prefix-stable prompts let the server reuse its LCP cache between steps.

Requires the llama.cpp server running with CTX >= 1048576 (see README):
    ENGINE=llama CTX=1048576 UBATCH=1024 ./scripts/start.sh

Steps (run in order, or `all`):
    python3 scripts/test_longctx.py build    # corpus + prefixes + ground truth
    python3 scripts/test_longctx.py probe    # 130k / 350k depth probes
    python3 scripts/test_longctx.py task     # full ~700k bug-fix request
    python3 scripts/test_longctx.py verify   # grade the answer
Artifacts land in .scratch/longctx/ (git-ignored).
"""
import argparse, json, pathlib, subprocess, sys, time, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent          # repo root
OUT = HERE.parent / ".scratch" / "longctx"
PORT = 8083
TARGET = 700_000
BUG_FILE = "games_check/mines_check/qwen27_opencode/game.js"
BUG_OLD = "if (revealedCount === SIZE * SIZE - MINES) {"
BUG_NEW = "if (revealedCount === SIZE * SIZE + MINES) {"
BUG_LINE = 100
TEXT_EXT = {".js", ".py", ".html", ".css", ".md", ".json", ".txt", ".yml",
            ".yaml", ".sh", ".jsonc", ".toml", ".cfg", ".ini", ".csv",
            ".xml", ".svg"}
TASK = (
    "\n\n===== TASK =====\n"
    "The text above is a full dump of a git repository (file markers show paths). "
    "Exactly ONE one-line bug was planted in one of the source files: a single "
    "operator was changed, breaking core game logic. Find it.\n"
    "Answer with ONLY these four lines, nothing else:\n"
    "FILE: <path>\nLINE: <line number in the original file>\n"
    "BUGGY: <the buggy line>\nFIXED: <the corrected line>\n"
)


def api(path, payload, timeout=7200):
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT}{path}",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(req, timeout=timeout)


def tokenize_count(text):
    with api("/tokenize", {"content": text}, timeout=300) as r:
        return len(json.load(r)["tokens"])


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True,
                           text=True, check=True).stdout.splitlines()
    files = [f for f in files if pathlib.Path(f).suffix in TEXT_EXT]
    assert BUG_FILE in files, "bug file must be tracked"
    chunks, counts, total, bug_depth = [], [], 0, None
    for f in files:
        text = (ROOT / f).read_text(errors="replace")
        if f == BUG_FILE:
            assert BUG_OLD in text, "bug anchor line not found"
            text = text.replace(BUG_OLD, BUG_NEW, 1)
        n = tokenize_count(text)
        marker = f"\n===== FILE: {f} =====\n"
        mn = tokenize_count(marker)
        if total + n + mn > TARGET:
            if total >= 0.985 * TARGET:
                break
            continue                      # skip oversized file, keep filling
        chunks.append(marker + text)
        counts.append({"file": f, "tokens": n, "cum": total + n + mn})
        total += n + mn
        if f == BUG_FILE:
            bug_depth = total
    (OUT / "corpus_full.txt").write_text("".join(chunks))
    for name, target in (("prefix_130k", 130_000), ("prefix_350k", 350_000)):
        acc, parts = 0, []
        for c, meta in zip(chunks, counts):
            if acc >= target:
                break
            parts.append(c)
            acc = meta["cum"]
        (OUT / f"{name}.txt").write_text("".join(parts))
    ok = "\n\nReply with exactly: OK"
    for name in ("prefix_130k", "prefix_350k"):
        (OUT / f"{name}_prompt.txt").write_text((OUT / f"{name}.txt").read_text() + ok)
    (OUT / "full_prompt.txt").write_text("".join(chunks) + TASK)
    truth = {"file": BUG_FILE, "line": BUG_LINE, "buggy": BUG_NEW.strip(),
             "fixed": BUG_OLD.strip(), "bug_token_depth": bug_depth,
             "corpus_tokens": total, "files": len(chunks)}
    (OUT / "ground_truth.json").write_text(json.dumps(truth, indent=2))
    (OUT / "file_counts.json").write_text(json.dumps(counts, indent=2))
    print(json.dumps(truth, indent=2))


def run_chat(prompt_file, name, max_tokens, effort=None):
    prompt = pathlib.Path(prompt_file).read_text()
    body = {"messages": [{"role": "user", "content": prompt}],
            "stream": True, "stream_options": {"include_usage": True},
            "max_tokens": max_tokens}
    if effort:
        body["chat_template_kwargs"] = {"reasoning_effort": effort}
    t0 = time.monotonic()
    first_chunk = first_reason = first_content = None
    usage = timings = finish = None
    reason_text, answer_text = [], []
    with api("/v1/chat/completions", body) as r, open(OUT / f"{name}.sse", "w") as raw:
        for line in r:
            line = line.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            raw.write(data + "\n")
            if data == "[DONE]":
                break
            try:
                obj = json.loads(data)
            except json.JSONDecodeError:
                continue
            now = time.monotonic()
            first_chunk = first_chunk or now
            if obj.get("usage"):
                usage = obj["usage"]
            if obj.get("timings"):
                timings = obj["timings"]
            for ch in obj.get("choices", []):
                d = ch.get("delta", {})
                if ch.get("finish_reason"):
                    finish = ch["finish_reason"]
                if d.get("reasoning_content"):
                    first_reason = first_reason or now
                    reason_text.append(d["reasoning_content"])
                if d.get("content"):
                    first_content = first_content or now
                    answer_text.append(d["content"])
    t_end = time.monotonic()
    answer = "".join(answer_text)
    (OUT / f"{name}.answer.txt").write_text(answer)
    (OUT / f"{name}.reasoning.txt").write_text("".join(reason_text))
    summary = {"name": name, "wall_s": round(t_end - t0, 2),
               "ttft_s": round(first_chunk - t0, 2) if first_chunk else None,
               "first_answer_s": round(first_content - t0, 2) if first_content else None,
               "finish_reason": finish, "usage": usage, "timings": timings,
               "answer": answer}
    if timings:
        pn, pm = timings.get("prompt_n"), timings.get("prompt_ms")
        dn, dm = timings.get("predicted_n"), timings.get("predicted_ms")
        if pn and pm:
            summary["prefill_tps"] = round(pn / (pm / 1000), 1)
        if dn and dm:
            summary["decode_tps"] = round(dn / (dm / 1000), 2)
    (OUT / f"{name}.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps({k: v for k, v in summary.items() if k != "answer"}, indent=2))
    print("--- answer ---\n" + answer)


def verify():
    truth = json.loads((OUT / "ground_truth.json").read_text())
    answer = (OUT / "full_700k_bugfix.answer.txt").read_text()
    fields = {}
    for line in answer.splitlines():
        for key in ("FILE:", "LINE:", "BUGGY:", "FIXED:"):
            if line.strip().startswith(key):
                fields[key] = line.strip()[len(key):].strip()
    norm = lambda s: " ".join(s.split())
    checks = {
        "file": fields.get("FILE:", "") == truth["file"],
        "line": fields.get("LINE:", "").lstrip("Ll# ") == str(truth["line"]),
        "buggy": norm(fields.get("BUGGY:", "")) == norm(truth["buggy"]),
        "fixed": norm(fields.get("FIXED:", "")) == norm(truth["fixed"]),
    }
    result = {"pass": all(checks.values()), "checks": checks, "fields": fields}
    (OUT / "verify.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))
    return result["pass"]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("step", choices=["build", "probe", "task", "verify", "all"])
    ap.add_argument("--max-tokens", type=int, default=16384)
    ap.add_argument("--effort", default=None,
                    help="reasoning_effort override (e.g. low); default = model default")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.step in ("build", "all"):
        build()
    if args.step in ("probe", "all"):
        run_chat(OUT / "prefix_130k_prompt.txt", "depth_130k", 16)
        run_chat(OUT / "prefix_350k_prompt.txt", "depth_350k", 16)
    if args.step in ("task", "all"):
        run_chat(OUT / "full_prompt.txt", "full_700k_bugfix", args.max_tokens, args.effort)
    if args.step in ("verify", "all"):
        sys.exit(0 if verify() else 1)


if __name__ == "__main__":
    main()
