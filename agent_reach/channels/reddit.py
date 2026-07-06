"""Reddit reading and search via the public .json endpoints (no login)."""

from __future__ import annotations

from typing import Optional
from urllib.parse import urlparse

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

HEADERS = {"User-Agent": USER_AGENT}


class RedditChannel(Channel):
    name = "reddit"
    description = "Reddit threads and search (public JSON API)"
    backends = ["public-json"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        host = urlparse(url).netloc.lower()
        return host.endswith("reddit.com") or host == "redd.it"

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        try:
            resp = requests.get(
                "https://www.reddit.com/r/programming/about.json",
                timeout=5,
                headers=HEADERS,
            )
            if resp.status_code == 200:
                return OK, "public JSON API reachable"
            return WARN, f"public JSON API returned HTTP {resp.status_code}"
        except requests.RequestException as exc:
            return WARN, f"public JSON API unreachable: {exc.__class__.__name__}"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        json_url = url.split("?")[0].rstrip("/") + ".json"
        resp = requests.get(
            json_url, timeout=DEFAULT_TIMEOUT, headers=HEADERS,
            params={"limit": 50},
        )
        resp.raise_for_status()
        data = resp.json()
        if not isinstance(data, list) or not data:
            raise ChannelError("unexpected response shape from Reddit")
        post = data[0]["data"]["children"][0]["data"]
        out = [
            f"# {post['title']}",
            f"r/{post['subreddit']}  by u/{post['author']}  "
            f"score {post['score']}  comments {post['num_comments']}",
            "",
            post.get("selftext") or post.get("url", ""),
        ]
        if len(data) > 1:
            out.append("\n## Top comments")
            for child in data[1]["data"]["children"][:20]:
                c = child.get("data", {})
                body = c.get("body")
                if body:
                    out.append(f"\nu/{c.get('author', '?')} ({c.get('score', 0)}):\n{body}")
        return "\n".join(out)

    def search(
        self, query: str, config: Optional[Config] = None, limit: int = 10
    ) -> list[dict]:
        resp = requests.get(
            "https://www.reddit.com/search.json",
            params={"q": query, "limit": limit, "sort": "relevance"},
            timeout=DEFAULT_TIMEOUT,
            headers=HEADERS,
        )
        resp.raise_for_status()
        results = []
        for child in resp.json().get("data", {}).get("children", []):
            post = child.get("data", {})
            results.append(
                {
                    "title": post.get("title", ""),
                    "url": "https://www.reddit.com" + post.get("permalink", ""),
                    "snippet": (post.get("selftext") or "")[:200],
                    "extra": f"r/{post.get('subreddit')} score {post.get('score')}",
                }
            )
        return results
