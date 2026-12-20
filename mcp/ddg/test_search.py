#!/usr/bin/env python3
"""Direct MCP stdio smoke test for the project-local ddg server.

Run with the server venv:
  ~/.local/share/ddg-mcp/venv/bin/python mcp/ddg/test_search.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main() -> int:
    server = Path(__file__).resolve().with_name("server.py")
    params = StdioServerParameters(command=sys.executable, args=[str(server)])
    failures: list[str] = []

    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            init = await session.initialize()
            print("server:", init.serverInfo.name, init.serverInfo.version)
            instructions = getattr(init, "instructions", None) or ""
            if "grep_search" not in instructions:
                failures.append("server instructions do not mention grep_search")
            else:
                print("instructions: grep_search guidance present")

            catalog = await session.list_tools()
            names = sorted(t.name for t in catalog.tools)
            print("tools:", ", ".join(names))
            for required in ("grep_search", "search_text", "search_news", "fetch_content"):
                if required not in names:
                    failures.append(f"missing tool: {required}")

            res = await session.call_tool(
                "grep_search",
                {
                    "query": "Meta Muse Glimmer 1.5 release date",
                    "max_results": 5,
                },
            )
            text = "".join(
                c.text for c in res.content if getattr(c, "type", "") == "text"
            )
            print("grep_search:", text[:450].replace("\n", " "))
            if res.isError:
                failures.append("grep_search returned isError")
            payload = getattr(res, "structuredContent", None)
            if isinstance(payload, dict):
                payload = payload.get("result", payload)
            if payload is None:
                try:
                    payload = json.loads(text)
                    if isinstance(payload, dict):
                        payload = payload.get("result", payload)
                except json.JSONDecodeError:
                    failures.append("grep_search result is not JSON")
                    payload = []
            if not isinstance(payload, list) or not payload:
                failures.append("grep_search returned an empty/non-list result")
            elif not any(
                isinstance(item, dict)
                and str(item.get("href", "")).startswith("http")
                for item in payload
            ):
                failures.append("grep_search results contain no http href")

            bad = await session.call_tool(
                "fetch_content",
                {
                    "url": "https://html.duckduckgo.com/html/?q=Karoshi+game",
                    "max_length": 1000,
                },
            )
            bad_text = "".join(
                c.text for c in bad.content if getattr(c, "type", "") == "text"
            )
            print("fetch_content guard isError:", bad.isError)
            print("fetch_content guard:", bad_text[:300].replace("\n", " "))
            if "grep_search" not in bad_text:
                failures.append(
                    "fetch_content did not redirect search-engine URL to grep_search"
                )

    if failures:
        print("\nFAIL:")
        for item in failures:
            print(" -", item)
        return 1
    print("\nPASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
