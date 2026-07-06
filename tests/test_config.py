"""Tests for Config persistence, env precedence, and file permissions."""

import stat

from agent_reach.config import Config


def test_set_get_roundtrip(tmp_path):
    path = tmp_path / "config.yaml"
    Config(path).set("exa_api_key", "abc")
    assert Config(path).get("exa_api_key") == "abc"


def test_env_overrides_file(tmp_path, monkeypatch):
    path = tmp_path / "config.yaml"
    config = Config(path)
    config.set("exa_api_key", "from-file")
    monkeypatch.setenv("EXA_API_KEY", "from-env")
    assert config.get("exa_api_key") == "from-env"


def test_file_mode_600(tmp_path):
    path = tmp_path / "config.yaml"
    Config(path).set("secret", "s")
    mode = stat.S_IMODE(path.stat().st_mode)
    assert mode == 0o600


def test_unset(tmp_path):
    path = tmp_path / "config.yaml"
    config = Config(path)
    config.set("k", "v")
    assert config.unset("k") is True
    assert config.unset("k") is False
    assert Config(path).get("k") is None


def test_missing_file_is_empty(tmp_path):
    config = Config(tmp_path / "nope.yaml")
    assert config.items() == {}
    assert config.get("anything", "default") == "default"


def test_corrupt_yaml_tolerated(tmp_path):
    path = tmp_path / "config.yaml"
    path.write_text("{{{{not yaml")
    assert Config(path).items() == {}
