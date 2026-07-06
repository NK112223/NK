"""Channel abstraction.

A Channel wraps one platform (web, YouTube, GitHub, ...) and knows:
  - which URLs it handles (can_handle)
  - whether it is currently usable (check)
  - how to read a URL into plain text (read)
  - optionally, how to search the platform (search)

Backends are an ordered list of candidate mechanisms; "switching backends"
means reordering that list via config (key "<name>_backend"), not editing code.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from agent_reach.config import Config

# Status codes returned by Channel.check()
OK = "ok"        # ready to use
WARN = "warn"    # usable but degraded, or an optional dependency is missing
OFF = "off"      # not configured (e.g. missing API key)
ERROR = "error"  # configured but broken

USER_AGENT = "agent-reach/0.1 (+https://github.com/nk112223/nk)"
DEFAULT_TIMEOUT = 20


class Channel(ABC):
    name: str = ""
    description: str = ""
    backends: list[str] = []
    tier: int = 0  # 0 = works out of the box, 1 = needs a free API key

    @abstractmethod
    def can_handle(self, url: str) -> bool:
        """Return True if this channel should handle the given URL."""

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        """Return (status, message) describing current availability."""
        return OK, "built-in"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        raise NotImplementedError(f"channel '{self.name}' does not support read")

    def search(
        self, query: str, config: Optional[Config] = None, limit: int = 10
    ) -> list[dict]:
        raise NotImplementedError(f"channel '{self.name}' does not support search")

    def ordered_backends(self, config: Optional[Config] = None) -> list[str]:
        """Backends in preference order, honoring a '<name>_backend' override."""
        candidates = list(self.backends)
        if config is not None:
            preferred = config.get(f"{self.name}_backend")
            if preferred in candidates:
                candidates.remove(preferred)
                candidates.insert(0, preferred)
        return candidates


class ChannelError(RuntimeError):
    """Raised when a channel fails to read or search."""
