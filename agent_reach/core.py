"""Core routing: URL -> channel, plus doctor aggregation."""

from __future__ import annotations

from typing import Optional

from agent_reach.channels import CHANNELS, Channel, ChannelError
from agent_reach.config import Config

# Platforms selectable via `agent-reach search --platform`.
SEARCH_PLATFORMS = {
    "web": "exa",
    "github": "github",
    "reddit": "reddit",
    "hn": "hackernews",
}


class AgentReach:
    """Route reads and searches to the right channel."""

    def __init__(self, config: Optional[Config] = None):
        self.config = config or Config()
        self.channels = CHANNELS

    def channel_for(self, url: str) -> Channel:
        for channel in self.channels:
            if channel.can_handle(url):
                return channel
        raise ChannelError(f"no channel can handle: {url}")

    def read(self, url: str) -> tuple[str, str]:
        """Read a URL. Returns (channel_name, text)."""
        channel = self.channel_for(url)
        return channel.name, channel.read(url, self.config)

    def search(
        self, query: str, platform: str = "auto", limit: int = 10
    ) -> tuple[str, list[dict]]:
        """Search a platform. Returns (channel_name, results).

        platform "auto" prefers Exa web search when a key is configured,
        otherwise falls back to Hacker News (keyless).
        """
        if platform == "auto":
            platform = "web" if self.config.get("exa_api_key") else "hn"
        name = SEARCH_PLATFORMS.get(platform)
        if name is None:
            valid = ", ".join(["auto", *SEARCH_PLATFORMS])
            raise ChannelError(f"unknown platform '{platform}' (valid: {valid})")
        channel = next(c for c in self.channels if c.name == name)
        return channel.name, channel.search(query, self.config, limit)

    def doctor(self) -> dict[str, dict]:
        from agent_reach.doctor import check_all

        return check_all(self.channels, self.config)

    def doctor_report(self) -> str:
        from agent_reach.doctor import format_report

        return format_report(self.doctor())
