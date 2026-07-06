"""Health checks: which channels work right now, and why not."""

from __future__ import annotations

from typing import Optional

from agent_reach.channels.base import Channel, ERROR, OFF, OK, WARN
from agent_reach.config import Config

_ICONS = {OK: "[ok]  ", WARN: "[warn]", OFF: "[off] ", ERROR: "[err] "}


def check_all(
    channels: list[Channel], config: Optional[Config] = None
) -> dict[str, dict]:
    results: dict[str, dict] = {}
    for channel in channels:
        try:
            status, message = channel.check(config)
        except Exception as exc:  # a broken check must not kill doctor
            status, message = ERROR, f"check crashed: {exc.__class__.__name__}: {exc}"
        results[channel.name] = {
            "status": status,
            "message": message,
            "description": channel.description,
            "tier": channel.tier,
            "backends": channel.ordered_backends(config),
        }
    return results


def format_report(results: dict[str, dict]) -> str:
    lines = ["agent-reach doctor", "=" * 60]
    for name, info in results.items():
        icon = _ICONS.get(info["status"], "[?]   ")
        lines.append(f"{icon} {name:<12} {info['message']}")
        lines.append(f"       {info['description']}")
    ok_count = sum(1 for i in results.values() if i["status"] == OK)
    lines.append("=" * 60)
    lines.append(f"{ok_count}/{len(results)} channels ready")
    return "\n".join(lines)
