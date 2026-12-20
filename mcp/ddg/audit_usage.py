#!/usr/bin/env python3
"""Grep OpenCode's SQLite history for search/MCP tool usage and failures.

Usage:
  python3 mcp/ddg/audit_usage.py [--db ~/.local/share/opencode/opencode.db]
"""

from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import os
import sqlite3


def collect_calls(obj):
    if isinstance(obj, dict):
        if isinstance(obj.get("tool"), str) and "input" in obj and "status" in obj:
            yield obj
        for value in obj.values():
            yield from collect_calls(value)
    elif isinstance(obj, list):
        for value in obj:
            yield from collect_calls(value)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--db",
        default=os.path.expanduser("~/.local/share/opencode/opencode.db"),
    )
    ap.add_argument("--limit", type=int, default=25)
    args = ap.parse_args()
    con = sqlite3.connect(args.db)
    rows = con.execute(
        "select p.session_id,s.title,s.model,p.type,p.data,p.time_created "
        "from session_part p left join session_v2 s on s.id=p.session_id "
        "where p.type='tool' order by p.time_created desc"
    )
    failures = []
    counts = collections.Counter()
    for sid, title, model, _typ, data, ts in rows:
        try:
            d = json.loads(data or "{}")
        except json.JSONDecodeError:
            continue
        name = d.get("name", "")
        state = d.get("state") or {}
        calls = list(collect_calls(state.get("metadata") or {}))
        status = state.get("status", "")
        interesting_direct = "search" in name or "fetch" in name
        interesting_calls = [
            t
            for t in calls
            if any(k in str(t.get("tool", "")) for k in ("ddg", "search", "grep", "fetch"))
        ]
        if not interesting_direct and not interesting_calls:
            continue
        if interesting_direct:
            counts[(name, status)] += 1
        for tc in interesting_calls:
            counts[(tc.get("tool", ""), tc.get("status", ""))] += 1
        bad = (interesting_direct and status == "error") or any(
            t.get("status") == "error" for t in interesting_calls
        )
        if not bad:
            continue
        when = dt.datetime.fromtimestamp(ts / 1000).strftime("%Y-%m-%d %H:%M")
        err = (state.get("error") or {}).get("message", "")
        if not err and interesting_calls:
            err = next(
                (
                    str((t.get("error") or {}).get("message", ""))
                    for t in interesting_calls
                    if t.get("status") == "error"
                ),
                "",
            )
        label = name if interesting_direct else str(interesting_calls[0].get("tool", ""))
        failures.append((when, sid, title, model, label, err[:180]))

    print("== search/fetch tool counts ==")
    for (name, status), count in counts.most_common():
        print(f"{count:4d}  {name}  [{status}]")
    print(f"\n== latest failures ({min(len(failures), args.limit)}) ==")
    for when, sid, title, model, name, err in failures[: args.limit]:
        print(f"{when} {sid} {title!r} model={model} name={name} err={err!r}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
