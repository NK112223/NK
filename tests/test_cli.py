"""Tests for the CLI layer (no network)."""

import json

import pytest

from agent_reach import __version__
from agent_reach.channels.base import OK, Channel
from agent_reach.cli import build_parser, main
from agent_reach.doctor import check_all, format_report


def test_version_command(capsys):
    assert main(["version"]) == 0
    assert __version__ in capsys.readouterr().out


def test_help_when_no_command(capsys):
    assert main([]) == 0
    assert "read" in capsys.readouterr().out


def test_parser_rejects_bad_platform():
    with pytest.raises(SystemExit):
        build_parser().parse_args(["search", "q", "--platform", "bogus"])


class _FakeChannel(Channel):
    name = "fake"
    description = "fake channel"
    backends = ["a", "b"]

    def can_handle(self, url):
        return False

    def check(self, config=None):
        return OK, "all good"


def test_check_all_shape():
    results = check_all([_FakeChannel()])
    assert results == {
        "fake": {
            "status": "ok",
            "message": "all good",
            "description": "fake channel",
            "tier": 0,
            "backends": ["a", "b"],
        }
    }
    assert json.loads(json.dumps(results)) == results  # JSON-serializable


def test_check_all_survives_crashing_check():
    class Broken(_FakeChannel):
        name = "broken"

        def check(self, config=None):
            raise RuntimeError("boom")

    results = check_all([Broken()])
    assert results["broken"]["status"] == "error"
    assert "boom" in results["broken"]["message"]


def test_format_report_counts():
    report = format_report(check_all([_FakeChannel()]))
    assert "1/1 channels ready" in report
    assert "fake" in report


def test_backend_override_reorders(tmp_path):
    from agent_reach.config import Config

    channel = _FakeChannel()
    config = Config(tmp_path / "c.yaml")
    assert channel.ordered_backends(config) == ["a", "b"]
    config.set("fake_backend", "b")
    assert channel.ordered_backends(config) == ["b", "a"]
    config.set("fake_backend", "nonexistent")
    assert channel.ordered_backends(config) == ["a", "b"]
