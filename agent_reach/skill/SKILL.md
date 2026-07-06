---
name: agent-reach
description: Read and search the internet (web pages, YouTube transcripts, GitHub, Reddit, Hacker News, RSS, Exa web search) via the agent-reach CLI. Use when the user asks to read a URL, summarize a video, research a topic, or search a platform.
---

# agent-reach — internet read & search for agents

agent-reach routes any URL to the right platform backend and returns clean
plain text. One CLI, no API fees for the core channels.

## Standing rules

1. If a command fails or you are unsure what works, run `agent-reach doctor --json`
   first and use only channels whose status is `ok` (or `warn`, degraded).
2. Announce which channel you are using (the CLI prints `[channel: ...]` on stderr).
3. For research questions, search 2+ platforms in parallel when it helps.

## Reading (auto-routed)

```bash
agent-reach read "<url>"
```

| URL looks like | What you get |
|---|---|
| youtube.com / youtu.be | video transcript (yt-dlp, subtitles) |
| github.com/<owner>/<repo> | repository README |
| github.com/.../issues/N or /pull/N | issue/PR body + comments |
| github.com/.../blob/... | raw file content |
| reddit.com/r/.../comments/... | post + top comments |
| news.ycombinator.com/item?id=... | story + comment tree |
| *.xml, /feed, /rss, /atom | parsed feed entries |
| anything else http(s) | clean markdown via Jina Reader |

## Searching

```bash
agent-reach search "<query>" --platform <web|github|reddit|hn> -n 10 [--json]
```

- `web` — semantic web search via Exa (needs key: `agent-reach configure exa_api_key <key>`)
- `github` — repositories sorted by stars
- `reddit` — posts across all subreddits
- `hn` — Hacker News stories
- `--platform auto` (default) uses `web` when an Exa key is configured, else `hn`

## Health & config

```bash
agent-reach doctor            # human-readable channel status
agent-reach doctor --json     # machine-readable
agent-reach configure --list  # show config (secrets masked)
agent-reach configure exa_api_key <key>
```

Config lives in `~/.agent-reach/config.yaml` (mode 600, local only).
Environment variables override config: `EXA_API_KEY`, `GITHUB_TOKEN`.
