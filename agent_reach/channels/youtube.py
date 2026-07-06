"""YouTube transcript reading via yt-dlp.

yt-dlp is invoked as an external command so agent-reach itself stays light.
Subtitles (manual first, then auto-generated) are downloaded in json3 format
and flattened into plain text.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from agent_reach.config import Config
from agent_reach.channels.base import OK, WARN, Channel, ChannelError

_YOUTUBE_RE = re.compile(
    r"(https?://)?(www\.|m\.)?(youtube\.com/(watch|shorts|live)|youtu\.be/)"
)

SUB_LANGS = "en.*,ja.*,zh.*"


class YouTubeChannel(Channel):
    name = "youtube"
    description = "YouTube video transcripts (yt-dlp)"
    backends = ["yt-dlp"]
    tier = 0

    def can_handle(self, url: str) -> bool:
        return bool(_YOUTUBE_RE.search(url))

    def check(self, config: Optional[Config] = None) -> tuple[str, str]:
        if shutil.which("yt-dlp"):
            return OK, "yt-dlp found"
        return WARN, "yt-dlp not installed (pip install yt-dlp)"

    def read(self, url: str, config: Optional[Config] = None) -> str:
        if not shutil.which("yt-dlp"):
            raise ChannelError("yt-dlp is not installed; run: pip install yt-dlp")
        with tempfile.TemporaryDirectory(prefix="agent-reach-yt-") as tmp:
            cmd = [
                "yt-dlp",
                "--skip-download",
                "--write-subs",
                "--write-auto-subs",
                "--sub-langs",
                SUB_LANGS,
                "--sub-format",
                "json3",
                "--no-warnings",
                "-o",
                str(Path(tmp) / "%(id)s"),
                url,
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            if proc.returncode != 0:
                raise ChannelError(f"yt-dlp failed: {proc.stderr.strip()[-500:]}")
            sub_files = sorted(Path(tmp).glob("*.json3"))
            if not sub_files:
                raise ChannelError("no subtitles available for this video")
            return _json3_to_text(sub_files[0].read_text(encoding="utf-8"))


def _json3_to_text(raw: str) -> str:
    """Flatten a YouTube json3 subtitle document into readable plain text."""
    data = json.loads(raw)
    lines: list[str] = []
    for event in data.get("events", []):
        segs = event.get("segs") or []
        text = "".join(seg.get("utf8", "") for seg in segs).strip()
        if text and text != "\n":
            lines.append(text.replace("\n", " "))
    # Auto-generated captions repeat lines; drop consecutive duplicates.
    deduped: list[str] = []
    for line in lines:
        if not deduped or deduped[-1] != line:
            deduped.append(line)
    return "\n".join(deduped)
