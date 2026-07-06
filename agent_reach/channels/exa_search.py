"""Semantic web search via the Exa API (https://exa.ai).

Requires a free API key: set EXA_API_KEY or run
`agent-reach configure exa_api_key <key>`.
"""

from __future__ import annotations

from typing import Optional

import requests

from agent_reach.config import Config
from agent_reach.channels.base import (
    DEFAULT_TIMEOUT,
    ERROR,
    OFF,
    OK,
    USER_AGENT,
    Channel,
    ChannelError,
)

EXA_ENDPOINT = "https://api.exa.ai/search"


class ExaSearchChannel(Channel):
    name = "exa"
    description = "Semantic web search (Exa API, free key required)"
    backends = ["exa-api"]
    tier = 1

    def can_handle(self, url: str) -> bool:
        return False  # search-only channel

    def _key(self, config: Optional[Config]) -> Optional[str]:
        return (config or Config()).get("exa_api_key")

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        key = self._key(config)
        if not key:
            return OFF, "no API key (agent-reach configure exa_api_key <key>)"
        try:
            resp = requests.post(
                EXA_ENDPOINT,
                json={"query": "test", "numResults": 1},
                headers={"x-api-key": key, "User-Agent": USER_AGENT},
                timeout=10,
            )
            if resp.status_code in (401, 403):
                return ERROR, "API key rejected by Exa"
            resp.raise_for_status()
            return OK, "Exa API key valid"
        except requests.RequestException as exc:
            return ERROR, f"Exa API unreachable: {exc.__class__.__name__}"

    def search(
        self, query: str, config: Optional[Config] = None, limit: int = 10
    ) -> list[dict]:
        key = self._key(config)
        if not key:
            raise ChannelError(
                "Exa API key not configured; run: agent-reach configure exa_api_key <key>"
            )
        resp = requests.post(
            EXA_ENDPOINT,
            json={"query": query, "numResults": limit, "contents": {"text": {"maxCharacters": 300}}},
            headers={"x-api-key": key, "User-Agent": USER_AGENT},
            timeout=DEFAULT_TIMEOUT,
        )
        resp.raise_for_status()
        return [
            {
                "title": r.get("title") or "",
                "url": r.get("url") or "",
                "snippet": (r.get("text") or "")[:300],
                "extra": r.get("publishedDate") or "",
            }
            for r in resp.json().get("results", [])
        ]
