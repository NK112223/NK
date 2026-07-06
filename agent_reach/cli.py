"""agent-reach command-line interface."""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from importlib import resources
from pathlib import Path

import requests

from agent_reach import __version__
from agent_reach.channels.base import ChannelError
from agent_reach.config import Config
from agent_reach.core import SEARCH_PLATFORMS, AgentReach

SKILL_INSTALL_DIR = Path.home() / ".claude" / "skills" / "agent-reach"

# Keys whose values should be masked when listing config.
_SECRET_HINTS = ("key", "token", "secret", "cookie", "password")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="agent-reach",
        description="Give your AI agent eyes to see the internet: "
        "read and search 7+ platforms from one CLI.",
    )
    parser.add_argument("--version", action="version", version=f"agent-reach {__version__}")
    sub = parser.add_subparsers(dest="command")

    p_read = sub.add_parser("read", help="read a URL as plain text (auto-routed)")
    p_read.add_argument("url")

    p_search = sub.add_parser("search", help="search a platform")
    p_search.add_argument("query")
    p_search.add_argument(
        "--platform",
        default="auto",
        choices=["auto", *SEARCH_PLATFORMS],
        help="auto = Exa web search if configured, else Hacker News",
    )
    p_search.add_argument("-n", "--limit", type=int, default=10)
    p_search.add_argument("--json", action="store_true", help="machine-readable output")

    p_doctor = sub.add_parser("doctor", help="check which channels currently work")
    p_doctor.add_argument("--json", action="store_true", help="machine-readable output")

    p_conf = sub.add_parser("configure", help="get/set configuration values")
    p_conf.add_argument("key", nargs="?")
    p_conf.add_argument("value", nargs="?")
    p_conf.add_argument("--list", action="store_true", help="show current config")
    p_conf.add_argument("--unset", action="store_true", help="remove the given key")

    p_skill = sub.add_parser("skill", help="install SKILL.md for Claude Code agents")
    group = p_skill.add_mutually_exclusive_group(required=True)
    group.add_argument("--install", action="store_true")
    group.add_argument("--uninstall", action="store_true")

    sub.add_parser("version", help="print version")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 0
    try:
        return _dispatch(args)
    except ChannelError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except requests.RequestException as exc:
        print(f"network error: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130


def _dispatch(args: argparse.Namespace) -> int:
    if args.command == "version":
        print(f"agent-reach {__version__}")
        return 0
    if args.command == "skill":
        return _cmd_skill(args)
    if args.command == "configure":
        return _cmd_configure(args)

    reach = AgentReach()
    if args.command == "read":
        channel, text = reach.read(args.url)
        print(f"[channel: {channel}]", file=sys.stderr)
        print(text)
        return 0
    if args.command == "search":
        channel, results = reach.search(args.query, args.platform, args.limit)
        if args.json:
            print(json.dumps({"channel": channel, "results": results}, ensure_ascii=False))
            return 0
        print(f"[channel: {channel}]", file=sys.stderr)
        for i, r in enumerate(results, 1):
            print(f"{i}. {r['title']}")
            print(f"   {r['url']}")
            if r.get("extra"):
                print(f"   {r['extra']}")
            if r.get("snippet"):
                print(f"   {r['snippet']}")
        if not results:
            print("(no results)")
        return 0
    if args.command == "doctor":
        results = reach.doctor()
        if args.json:
            print(json.dumps(results, ensure_ascii=False, indent=2))
        else:
            from agent_reach.doctor import format_report

            print(format_report(results))
        return 0
    raise AssertionError(f"unhandled command {args.command}")


def _cmd_configure(args: argparse.Namespace) -> int:
    config = Config()
    if args.list or not args.key:
        items = config.items()
        if not items:
            print(f"(empty config at {config.path})")
        for key, value in sorted(items.items()):
            if any(hint in key.lower() for hint in _SECRET_HINTS) and value:
                value = str(value)[:4] + "****"
            print(f"{key} = {value}")
        return 0
    if args.unset:
        removed = config.unset(args.key)
        print(f"{'removed' if removed else 'not set'}: {args.key}")
        return 0
    if args.value is None:
        print(config.get(args.key, ""))
        return 0
    config.set(args.key, args.value)
    print(f"saved {args.key} to {config.path}")
    return 0


def _cmd_skill(args: argparse.Namespace) -> int:
    if args.uninstall:
        if SKILL_INSTALL_DIR.exists():
            shutil.rmtree(SKILL_INSTALL_DIR)
            print(f"removed {SKILL_INSTALL_DIR}")
        else:
            print("skill not installed")
        return 0
    skill_text = (resources.files("agent_reach.skill") / "SKILL.md").read_text(
        encoding="utf-8"
    )
    SKILL_INSTALL_DIR.mkdir(parents=True, exist_ok=True)
    (SKILL_INSTALL_DIR / "SKILL.md").write_text(skill_text, encoding="utf-8")
    print(f"installed skill to {SKILL_INSTALL_DIR / 'SKILL.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
