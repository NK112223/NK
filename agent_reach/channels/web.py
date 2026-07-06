"""Generic web page reading.

Primary backend: Jina Reader (https://r.jina.ai/<url>) which returns clean
markdown for any public page, free and keyless. Fallback: direct HTTP GET
with a naive HTML-to-text conversion.
"""

from __future__ import annotations

import re
from html.parser import HTMLParser
from typing import Optional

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

JINA_READER = "https://r.jina.ai/"


class _TextExtractor(HTMLParser):
    _SKIP = {"script", "style", "noscript", "template"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._chunks: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in self._SKIP:
            self._skip_depth += 1

    def handle_endtag(self, tag):
        if tag in self._SKIP and self._skip_depth:
            self._skip_depth -= 1

    def handle_data(self, data):
        if not self._skip_depth and data.strip():
            self._chunks.append(data.strip())

    def text(self) -> str:
        return "\n".join(self._chunks)


def html_to_text(html: str) -> str:
    parser = _TextExtractor()
    parser.feed(html)
    text = parser.text()
    return re.sub(r"\n{3,}", "\n\n", text).strip()


class WebChannel(Channel):
    name = "web"
    description = "Any public web page (Jina Reader with raw-HTTP fallback)"
    backends = ["jina", "http"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        return url.startswith(("http://", "https://"))

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        try:
            # GET, not HEAD: some proxies reject HEAD while GET works fine.
            resp = requests.get(
                JINA_READER, timeout=5, headers={"User-Agent": USER_AGENT}, stream=True
            )
            resp.close()
            if resp.status_code < 500:
                return OK, "Jina Reader reachable"
        except requests.RequestException:
            pass
        return WARN, "Jina Reader unreachable; will fall back to raw HTTP"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        errors = []
        for backend in self.ordered_backends(config):
            try:
                if backend == "jina":
                    return self._read_jina(url)
                if backend == "http":
                    return self._read_http(url)
            except (requests.RequestException, ChannelError) as exc:
                errors.append(f"{backend}: {exc}")
        raise ChannelError("all web backends failed: " + "; ".join(errors))

    def _read_jina(self, url: str) -> str:
        resp = requests.get(
            JINA_READER + url,
            timeout=60,
            headers={"User-Agent": USER_AGENT},
        )
        resp.raise_for_status()
        text = resp.text.strip()
        if not text:
            raise ChannelError("empty response from Jina Reader")
        return text

    def _read_http(self, url: str) -> str:
        resp = requests.get(
            url, timeout=DEFAULT_TIMEOUT, headers={"User-Agent": USER_AGENT}
        )
        resp.raise_for_status()
        content_type = resp.headers.get("content-type", "")
        if "html" in content_type:
            return html_to_text(resp.text)
        return resp.text
