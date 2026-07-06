"""Offline tests for URL -> channel routing."""

import pytest

from agent_reach.channels import ChannelError
from agent_reach.config import Config
from agent_reach.core import AgentReach


@pytest.fixture()
def reach(tmp_path):
    return AgentReach(Config(tmp_path / "config.yaml"))


@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://www.youtube.com/watch?v=abc123", "youtube"),
        ("https://youtu.be/abc123", "youtube"),
        ("https://www.youtube.com/shorts/abc123", "youtube"),
        ("https://github.com/anthropics/claude-code", "github"),
        ("https://github.com/o/r/issues/42", "github"),
        ("https://raw.githubusercontent.com/o/r/main/README.md", "github"),
        ("https://www.reddit.com/r/python/comments/x/y/", "reddit"),
        ("https://redd.it/abc", "reddit"),
        ("https://news.ycombinator.com/item?id=1", "hackernews"),
        ("https://example.com/feed", "rss"),
        ("https://example.com/blog/rss", "rss"),
        ("https://example.com/index.xml", "rss"),
        ("https://example.com/some/article", "web"),
        ("http://plain-http.example", "web"),
    ],
)
def test_channel_for(reach, url, expected):
    assert reach.channel_for(url).name == expected


def test_non_url_rejected(reach):
    with pytest.raises(ChannelError):
        reach.channel_for("not a url")


def test_web_is_last_fallback(reach):
    # a github-looking path on another host must NOT hit the github channel
    assert reach.channel_for("https://gitlab.com/owner/repo").name == "web"


def test_unknown_search_platform(reach):
    with pytest.raises(ChannelError, match="unknown platform"):
        reach.search("q", platform="myspace")


def test_search_auto_prefers_exa_when_key_set(tmp_path, monkeypatch):
    monkeypatch.delenv("EXA_API_KEY", raising=False)
    config = Config(tmp_path / "config.yaml")
    reach = AgentReach(config)
    captured = {}

    for channel in reach.channels:
        monkeypatch.setattr(
            channel,
            "search",
            lambda q, c=None, limit=10, _n=channel.name: captured.setdefault("name", _n) or [],
            raising=False,
        )

    reach.search("q", platform="auto")
    assert captured["name"] == "hackernews"  # no key -> HN

    captured.clear()
    config.set("exa_api_key", "test-key")
    reach.search("q", platform="auto")
    assert captured["name"] == "exa"
