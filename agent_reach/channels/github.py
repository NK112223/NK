"""GitHub reading and repository search via the public REST API.

Works unauthenticated (60 requests/hour). Set GITHUB_TOKEN (or config key
github_token) to raise the limit to 5000/hour.
"""

from __future__ import annotations

from typing import Optional
from urllib.parse import urlparse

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

API = "https://api.github.com"


class GitHubChannel(Channel):
    name = "github"
    description = "GitHub repos, issues, PRs, files (public REST API)"
    backends = ["rest-api"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        host = urlparse(url).netloc.lower()
        return host in ("github.com", "www.github.com", "raw.githubusercontent.com")

    def _headers(self, config: Optional[Config]) -> dict:
        headers = {
            "User-Agent": USER_AGENT,
            "Accept": "application/vnd.github+json",
        }
        token = (config or Config()).get("github_token")
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        try:
            resp = requests.get(
                f"{API}/rate_limit", timeout=5, headers=self._headers(config)
            )
            remaining = (
                resp.json().get("resources", {}).get("core", {}).get("remaining")
            )
            if remaining == 0:
                return WARN, "API rate limit exhausted; set GITHUB_TOKEN"
            return OK, f"API reachable ({remaining} requests remaining)"
        except (requests.RequestException, ValueError):
            return WARN, "GitHub API unreachable"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        parsed = urlparse(url)
        if parsed.netloc == "raw.githubusercontent.com":
            resp = requests.get(
                url, timeout=DEFAULT_TIMEOUT, headers={"User-Agent": USER_AGENT}
            )
            resp.raise_for_status()
            return resp.text
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) < 2:
            raise ChannelError("expected a github.com/<owner>/<repo> URL")
        owner, repo = parts[0], parts[1]
        rest = parts[2:]
        headers = self._headers(config)
        if not rest:
            return self._read_readme(owner, repo, headers)
        kind = rest[0]
        if kind in ("issues", "pull") and len(rest) >= 2 and rest[1].isdigit():
            return self._read_issue(owner, repo, int(rest[1]), headers)
        if kind == "blob" and len(rest) >= 3:
            ref, path = rest[1], "/".join(rest[2:])
            raw = f"https://raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}"
            resp = requests.get(
                raw, timeout=DEFAULT_TIMEOUT, headers={"User-Agent": USER_AGENT}
            )
            resp.raise_for_status()
            return resp.text
        return self._read_readme(owner, repo, headers)

    def _read_readme(self, owner: str, repo: str, headers: dict) -> str:
        headers = {**headers, "Accept": "application/vnd.github.raw+json"}
        resp = requests.get(
            f"{API}/repos/{owner}/{repo}/readme", timeout=DEFAULT_TIMEOUT, headers=headers
        )
        if resp.status_code == 404:
            raise ChannelError(f"no README found for {owner}/{repo}")
        resp.raise_for_status()
        return resp.text

    def _read_issue(self, owner: str, repo: str, number: int, headers: dict) -> str:
        base = f"{API}/repos/{owner}/{repo}/issues/{number}"
        resp = requests.get(base, timeout=DEFAULT_TIMEOUT, headers=headers)
        resp.raise_for_status()
        issue = resp.json()
        out = [
            f"# {issue['title']} (#{number})",
            f"State: {issue['state']}  Author: {issue['user']['login']}",
            "",
            issue.get("body") or "(no description)",
        ]
        comments = requests.get(
            f"{base}/comments", timeout=DEFAULT_TIMEOUT, headers=headers,
            params={"per_page": 30},
        )
        if comments.ok:
            for c in comments.json():
                out += ["", f"---\n{c['user']['login']}:", c.get("body") or ""]
        return "\n".join(out)

    def search(
        self, query: str, config: Optional[Config] = None, limit: int = 10
    ) -> list[dict]:
        resp = requests.get(
            f"{API}/search/repositories",
            params={"q": query, "sort": "stars", "per_page": limit},
            timeout=DEFAULT_TIMEOUT,
            headers=self._headers(config),
        )
        resp.raise_for_status()
        return [
            {
                "title": item["full_name"],
                "url": item["html_url"],
                "snippet": (item.get("description") or "")[:200],
                "extra": f"★{item['stargazers_count']}",
            }
            for item in resp.json().get("items", [])
        ]
