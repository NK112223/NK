"""RSS / Atom feed reading using only the standard library.

Deliberately avoids feedparser: its sgmllib3k dependency fails to build on
some modern systems, and RSS 2.0 / Atom cover virtually every real feed.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from typing import Optional

import requests

from agent_reach.config import Config
from agent_reach.channels.base import (
    DEFAULT_TIMEOUT,
    OK,
    USER_AGENT,
    Channel,
    ChannelError,
)

_FEEDISH_RE = re.compile(r"(\.xml|\.rss|\.atom|/feed/?$|/rss/?$|/atom/?$)", re.IGNORECASE)
_ATOM_NS = "{http://www.w3.org/2005/Atom}"


class RSSChannel(Channel):
    name = "rss"
    description = "RSS / Atom feeds (built-in parser)"
    backends = ["builtin"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        return url.startswith(("http://", "https://")) and bool(
            _FEEDISH_RE.search(url.split("?")[0])
        )

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        return OK, "built-in XML parser"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        resp = requests.get(
            url, timeout=DEFAULT_TIMEOUT, headers={"User-Agent": USER_AGENT}
        )
        resp.raise_for_status()
        try:
            root = ET.fromstring(resp.content)
        except ET.ParseError as exc:
            raise ChannelError(f"could not parse feed XML: {exc}") from exc

        if root.tag == f"{_ATOM_NS}feed":
            title, entries = _parse_atom(root)
        elif root.tag in ("rss", "rdf:RDF") or root.find("channel") is not None:
            title, entries = _parse_rss(root)
        else:
            raise ChannelError(f"unrecognized feed root element: {root.tag}")
        if not entries:
            raise ChannelError("feed contains no entries")

        out = [f"# {title or url}", ""]
        for entry in entries[:30]:
            out.append(f"## {entry.get('title') or '(no title)'}")
            if entry.get("published"):
                out.append(f"Published: {entry['published']}")
            if entry.get("link"):
                out.append(f"Link: {entry['link']}")
            if entry.get("summary"):
                out.append(entry["summary"])
            out.append("")
        return "\n".join(out).strip()


def _text(elem: Optional[ET.Element]) -> str:
    return (elem.text or "").strip() if elem is not None else ""


def _clean_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    return re.sub(r"\s+\n", "\n", text).strip()


def _parse_rss(root: ET.Element) -> tuple[str, list[dict]]:
    channel = root.find("channel") or root
    title = _text(channel.find("title"))
    entries = []
    for item in channel.iter("item"):
        entries.append(
            {
                "title": _text(item.find("title")),
                "link": _text(item.find("link")),
                "published": _text(item.find("pubDate")) or _text(item.find("date")),
                "summary": _clean_html(_text(item.find("description")))[:500],
            }
        )
    return title, entries


def _parse_atom(root: ET.Element) -> tuple[str, list[dict]]:
    title = _text(root.find(f"{_ATOM_NS}title"))
    entries = []
    for item in root.findall(f"{_ATOM_NS}entry"):
        link = ""
        for link_el in item.findall(f"{_ATOM_NS}link"):
            if link_el.get("rel") in (None, "alternate"):
                link = link_el.get("href", "")
                break
        summary = _text(item.find(f"{_ATOM_NS}summary")) or _text(
            item.find(f"{_ATOM_NS}content")
        )
        entries.append(
            {
                "title": _text(item.find(f"{_ATOM_NS}title")),
                "link": link,
                "published": _text(item.find(f"{_ATOM_NS}published"))
                or _text(item.find(f"{_ATOM_NS}updated")),
                "summary": _clean_html(summary)[:500],
            }
        )
    return title, entries
