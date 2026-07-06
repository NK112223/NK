"""Hacker News reading and search via the Algolia HN API (free, keyless)."""

from __future__ import annotations

from typing import Optional
from urllib.parse import parse_qs, urlparse

import requests

from agent_reach.config import Config
from agent_reach.channels.base import (
    DEFAULT_TIMEOUT,
    OK,
    USER_AGENT,
    WARN,
    Channel,
    ChannelError,
)

ALGOLIA = "https://hn.algolia.com/api/v1"
HEADERS = {"User-Agent": USER_AGENT}


class HackerNewsChannel(Channel):
    name = "hackernews"
    description = "Hacker News stories and comments (Algolia API)"
    backends = ["algolia"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        parsed = urlparse(url)
        # Only item pages; other HN URLs (e.g. /rss) fall through to rss/web.
        return (
            parsed.netloc.lower() == "news.ycombinator.com"
            and parsed.path.rstrip("/") == "/item"
        )

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        try:
            resp = requests.get(
                f"{ALGOLIA}/search", params={"query": "test", "hitsPerPage": 1},
                timeout=5, headers=HEADERS,
            )
            if resp.status_code == 200:
                return OK, "Algolia HN API reachable"
            return WARN, f"Algolia HN API returned HTTP {resp.status_code}"
        except requests.RequestException as exc:
            return WARN, f"Algolia HN API unreachable: {exc.__class__.__name__}"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        item_id = parse_qs(urlparse(url).query).get("id", [None])[0]
        if not item_id:
            raise ChannelError("expected a news.ycombinator.com/item?id=... URL")
        resp = requests.get(
            f"{ALGOLIA}/items/{item_id}", timeout=DEFAULT_TIMEOUT, headers=HEADERS
        )
        resp.raise_for_status()
        item = resp.json()
        out = [
            f"# {item.get('title') or '(comment)'}",
            f"by {item.get('author')}  points {item.get('points')}",
        ]
        if item.get("url"):
            out.append(f"Link: {item['url']}")
        if item.get("text"):
            out.append("\n" + _strip_tags(item["text"]))
        out.append("\n## Comments")
        _walk_comments(item.get("children", []), out, depth=0, budget=[60])
        return "\n".join(out)

    def search(
        self, query: str, config: Optional[Config] = None, limit: int = 10
    ) -> list[dict]:
        resp = requests.get(
            f"{ALGOLIA}/search",
            params={"query": query, "hitsPerPage": limit, "tags": "story"},
            timeout=DEFAULT_TIMEOUT,
            headers=HEADERS,
        )
        resp.raise_for_status()
        return [
            {
                "title": hit.get("title", ""),
                "url": f"https://news.ycombinator.com/item?id={hit.get('objectID')}",
                "snippet": (hit.get("url") or "")[:200],
                "extra": f"{hit.get('points', 0)} points, {hit.get('num_comments', 0)} comments",
            }
            for hit in resp.json().get("hits", [])
        ]


def _strip_tags(html: str) -> str:
    import re

    text = re.sub(r"<p>", "\n", html)
    text = re.sub(r"<[^>]+>", "", text)
    return text.strip()


def _walk_comments(children: list, out: list[str], depth: int, budget: list[int]) -> None:
    for child in children:
        if budget[0] <= 0 or depth > 3:
            return
        text = child.get("text")
        if text:
            indent = "  " * depth
            out.append(f"\n{indent}{child.get('author', '?')}:")
            out.append(indent + _strip_tags(text).replace("\n", "\n" + indent))
            budget[0] -= 1
        _walk_comments(child.get("children", []), out, depth + 1, budget)
