#!/usr/bin/env python3
"""DuckDuckGo/DDGS search + fetch MCP server for local OpenCode models.

Root cause this server addresses (observed in OpenCode tool-usage history):
  * Built-in OpenCode `websearch` (Exa) returned HTTP 403 on this host.
  * Local models sometimes passed DuckDuckGo HTML/lite search URLs to
    `fetch_content` instead of using the search tool; DuckDuckGo answers those
    with a bot challenge or HTTP 403.
  * Search itself works through the reliable DDGS engine set. The fix is to
    make the search tool obvious (`grep_search`), return server instructions
    that steer local models to it, and fail fast with guidance when a model
    tries to "search" by fetching a search-engine URL.

Works with mcp<2 (validated with mcp 1.30.0, ddgs 9.16.1, Python 3.14).
"""

from __future__ import annotations

import asyncio
import random
import time
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import trafilatura
from ddgs import DDGS
from mcp.server.fastmcp import FastMCP

# Engine registry for ddgs 9.16.1 on this host (probed live):
#   text: wikipedia, grokipedia, mojeek, yahoo  -> reliable
#         brave (HTTP 429), startpage/duckduckgo (timeouts) -> excluded
#   news: bing, yahoo -> reliable; duckduckgo -> errors
# Including a blocked engine makes the parallel aggregator raise and discard
# everything, so the default set contains only reliable engines with retries.
TEXT_RELIABLE = "wikipedia,grokipedia,mojeek,yahoo"
TEXT_FALLBACK = ["wikipedia", "grokipedia", "mojeek", "yahoo"]
NEWS_RELIABLE = "bing,yahoo"
NEWS_FALLBACK = ["bing", "yahoo", "duckduckgo"]

UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

SERVER_INSTRUCTIONS = """
For ANY web search, use the ddg MCP `grep_search` tool (alias: `search_text`).
Do not call OpenCode's built-in `websearch` tool: its Exa backend returns HTTP
403 on this host. Do not pass search-engine URLs (duckduckgo.com/html/?q=...,
lite.duckduckgo.com, bing.com/search, google.com/search, etc.) to
`fetch_content` or `webfetch`; those endpoints return bot challenges, not
results. `fetch_content` is only for article/result URLs returned by a search.
""".strip()

mcp = FastMCP("ddg", instructions=SERVER_INSTRUCTIONS)


def _text_search(
    query: str,
    backend: str,
    region: str,
    safesearch: str,
    timelimit: str | None,
    max_results: int,
) -> list[dict[str, Any]]:
    return list(
        DDGS().text(
            query,
            region=region,
            safesearch=safesearch,
            timelimit=timelimit,
            max_results=max_results,
            backend=backend,
        )
    )


def _news_search(
    query: str,
    backend: str,
    region: str,
    safesearch: str,
    timelimit: str | None,
    max_results: int,
) -> list[dict[str, Any]]:
    return list(
        DDGS().news(
            query,
            region=region,
            safesearch=safesearch,
            timelimit=timelimit,
            max_results=max_results,
            backend=backend,
        )
    )


def _search_with_fallback(
    fn, query, region, safesearch, timelimit, max_results, reliable, fallback
):
    """Run fn over the reliable combo with retries, then sweep single engines."""
    last_exc: Exception | None = None
    # Two attempts with the full reliable combo (handles transient throttling).
    for attempt in range(2):
        try:
            res = fn(query, reliable, region, safesearch, timelimit, max_results)
            if res:
                return res
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
        time.sleep(min(0.6 * (2**attempt), 2.0) + random.uniform(0, 0.3))
    # Per-engine sweep, skipping any engine that errors or is throttled.
    for backend in fallback:
        try:
            res = fn(query, backend, region, safesearch, timelimit, max_results)
            if res:
                return res
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
        time.sleep(random.uniform(0.2, 0.5))
    if last_exc:
        raise last_exc
    return []


def _normalize_href(href: str) -> str:
    if not href:
        return href
    if href.startswith("//"):
        return "https:" + href
    if href.startswith("/"):
        return "https://duckduckgo.com" + href
    return href


def _dedupe_results(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for item in results:
        if not isinstance(item, dict):
            continue
        href = str(item.get("href") or item.get("url") or "")
        key = href or str(item.get("title") or "")
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def _is_search_engine_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    path = (parsed.path or "").lower()
    query = parse_qs(parsed.query)
    if host.endswith("duckduckgo.com"):
        return path.startswith(("/html", "/lite")) or "q" in query or host.startswith(
            ("html.", "lite.")
        )
    if host.endswith("google.com") and path.startswith("/search"):
        return True
    if host.endswith("bing.com") and path.startswith("/search"):
        return True
    if host.endswith("search.yahoo.com") or host.endswith("search.brave.com"):
        return True
    if host.endswith("startpage.com") and path.startswith("/sp/search"):
        return True
    if host.endswith("yandex.com") and path.startswith("/search"):
        return True
    return False


def _fetch_sync(url: str, max_length: int) -> str:
    with httpx.Client(
        follow_redirects=True,
        timeout=20.0,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    ) as client:
        resp = client.get(url)
        resp.raise_for_status()
        text = trafilatura.extract(
            resp.text,
            include_links=False,
            include_formatting=True,
            output_format="markdown",
            url=url,
        )
    return (text or "")[:max_length]


async def _text_search_impl(
    query: str,
    max_results: int = 8,
    backend: str | None = None,
    region: str = "us-en",
    safesearch: str = "moderate",
    timelimit: str | None = None,
    fetch_full_content: bool = False,
    max_content_length: int = 12000,
) -> list[dict[str, Any]]:
    query = (query or "").strip()
    if not query:
        raise ValueError("query must not be empty")
    max_results = max(1, min(int(max_results), 50))
    reliable = TEXT_RELIABLE
    fallback = TEXT_FALLBACK
    if backend:
        engines = [b.strip() for b in backend.split(",") if b.strip()]
        if engines:
            reliable = ",".join(engines)
            fallback = engines
    results = await asyncio.to_thread(
        _search_with_fallback,
        _text_search,
        query,
        region,
        safesearch,
        timelimit,
        max_results,
        reliable,
        fallback,
    )
    results = _dedupe_results(results)
    for r in results:
        if isinstance(r, dict) and r.get("href"):
            r["href"] = _normalize_href(r["href"])
    if fetch_full_content and results:
        async def enrich(item: dict[str, Any]) -> None:
            url = item.get("href", "")
            if not url.startswith("http"):
                return
            try:
                item["full_content"] = await asyncio.to_thread(
                    _fetch_sync, url, max_content_length
                )
            except Exception as exc:  # noqa: BLE001
                item["full_content"] = f"[content fetch failed: {type(exc).__name__}]"

        await asyncio.gather(*(enrich(r) for r in results if isinstance(r, dict)))
    return results[:max_results]


@mcp.tool()
async def grep_search(
    query: str,
    max_results: int = 8,
    region: str = "us-en",
    timelimit: str | None = None,
    fetch_full_content: bool = False,
    max_content_length: int = 12000,
) -> list[dict[str, Any]]:
    """Grep the web for a query. Use THIS for all web searches.

    This is the working replacement for OpenCode's built-in `websearch`
    (whose Exa backend returns HTTP 403 on this host). It searches through a
    reliable DDGS engine set with retries and fallback. Never pass a
    search-engine URL to `fetch_content`; call `grep_search` with the query.

    Args:
        query: Search query.
        max_results: Maximum number of results (default 8, max 50).
        region: Region code such as "us-en" (default).
        timelimit: Optional recency filter: "d", "w", "m" or "y".
        fetch_full_content: If true, fetch and include page text per result.
        max_content_length: Max characters per page when fetching full content.
    """
    return await _text_search_impl(
        query,
        max_results=max_results,
        region=region,
        timelimit=timelimit,
        fetch_full_content=fetch_full_content,
        max_content_length=max_content_length,
    )


@mcp.tool()
async def search_text(
    query: str,
    max_results: int = 8,
    backend: str | None = None,
    region: str = "us-en",
    safesearch: str = "moderate",
    timelimit: str | None = None,
    fetch_full_content: bool = False,
    max_content_length: int = 12000,
) -> list[dict[str, Any]]:
    """Search the web and get clean results (alias of grep_search).

    Prefer `grep_search`; this alias is kept for existing callers.

    Args:
        query: Search query.
        max_results: Maximum number of results (default 8, max 50).
        backend: Optional override; comma-delimited DDGS engines.
        region: Region code such as "us-en" (default).
        safesearch: "on", "moderate" (default) or "off".
        timelimit: Optional recency filter: "d", "w", "m" or "y".
        fetch_full_content: If true, fetch and include page text per result.
        max_content_length: Max characters per page when fetching full content.
    """
    return await _text_search_impl(
        query,
        max_results=max_results,
        backend=backend,
        region=region,
        safesearch=safesearch,
        timelimit=timelimit,
        fetch_full_content=fetch_full_content,
        max_content_length=max_content_length,
    )


@mcp.tool()
async def search_news(
    query: str,
    max_results: int = 10,
    region: str = "us-en",
    safesearch: str = "moderate",
    timelimit: str | None = None,
) -> list[dict[str, Any]]:
    """Search recent news for a query.

    Args:
        query: Search query.
        max_results: Maximum number of results (default 10).
        region: Region code such as "us-en" (default).
        safesearch: "on", "moderate" (default) or "off".
        timelimit: Optional recency filter: "d", "w", "m" or "y".
    """
    query = (query or "").strip()
    if not query:
        raise ValueError("query must not be empty")
    max_results = max(1, min(int(max_results), 50))
    results = await asyncio.to_thread(
        _search_with_fallback,
        _news_search,
        query,
        region,
        safesearch,
        timelimit,
        max_results,
        NEWS_RELIABLE,
        NEWS_FALLBACK,
    )
    results = _dedupe_results(results)
    for r in results:
        if isinstance(r, dict) and r.get("url"):
            r["url"] = _normalize_href(r["url"])
    return results[:max_results]


@mcp.tool()
async def fetch_content(url: str, max_length: int = 50000) -> dict[str, str]:
    """Fetch a known article/result URL and return clean markdown text.

    Do not use this to search: pass search-engine URLs (DuckDuckGo HTML/lite,
    Bing, Google, etc.) are rejected. Call `grep_search` for web searches, then
    fetch a result URL from its `href` if full text is needed.

    Args:
        url: Absolute http(s) URL to fetch.
        max_length: Maximum characters of extracted content to return.
    """
    if not url.startswith(("http://", "https://")):
        raise ValueError("url must start with http:// or https://")
    if _is_search_engine_url(url):
        raise ValueError(
            "fetch_content cannot search the web: search-engine URLs return bot "
            "challenges/HTTP 403. Call grep_search(query=...) instead, then fetch "
            "an article URL from the results."
        )
    text = await asyncio.to_thread(_fetch_sync, url, max_length)
    return {"url": url, "content": text}


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
