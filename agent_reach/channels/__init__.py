"""Channel registry.

CHANNELS is ordered: URL routing tries each channel's can_handle() in order,
so specific platforms must come before the generic web channel.
"""

from agent_reach.channels.base import Channel, ChannelError
from agent_reach.channels.youtube import YouTubeChannel
from agent_reach.channels.github import GitHubChannel
from agent_reach.channels.reddit import RedditChannel
from agent_reach.channels.hackernews import HackerNewsChannel
from agent_reach.channels.rss import RSSChannel
from agent_reach.channels.exa_search import ExaSearchChannel
from agent_reach.channels.web import WebChannel

CHANNELS: list[Channel] = [
    YouTubeChannel(),
    GitHubChannel(),
    RedditChannel(),
    HackerNewsChannel(),
    RSSChannel(),
    ExaSearchChannel(),
    WebChannel(),  # generic fallback, must stay last
]

__all__ = ["Channel", "ChannelError", "CHANNELS"]
