"""Configuration management for agent-reach.

Settings live in ~/.agent-reach/config.yaml (created with mode 600 because it
may hold API keys). Environment variables take precedence over the file:
config key "exa_api_key" maps to env var EXA_API_KEY.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Optional

import yaml

DEFAULT_CONFIG_DIR = Path.home() / ".agent-reach"


class Config:
    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else DEFAULT_CONFIG_DIR / "config.yaml"
        self._data: dict[str, Any] = {}
        self._load()

    def _load(self) -> None:
        if self.path.exists():
            try:
                loaded = yaml.safe_load(self.path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    self._data = loaded
            except yaml.YAMLError:
                self._data = {}

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(
            yaml.safe_dump(self._data, allow_unicode=True, sort_keys=True),
            encoding="utf-8",
        )
        os.chmod(self.path, 0o600)

    def get(self, key: str, default: Any = None) -> Any:
        env_value = os.environ.get(key.upper())
        if env_value:
            return env_value
        return self._data.get(key, default)

    def set(self, key: str, value: Any) -> None:
        self._data[key] = value
        self._save()

    def unset(self, key: str) -> bool:
        if key in self._data:
            del self._data[key]
            self._save()
            return True
        return False

    def items(self) -> dict[str, Any]:
        return dict(self._data)
