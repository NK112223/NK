# agent-reach

AIエージェントに「インターネットを見る目」を与えるCLIツール。
URLを自動で適切なバックエンドにルーティングし、クリーンなプレーンテキストを返します。

*Give your AI agent eyes to see the internet — read + search 7 platforms from one CLI, no API fees for the core channels.*

[Panniantong/agent-reach](https://github.com/Panniantong/agent-reach) の設計
(チャンネル抽象 / doctor ヘルスチェック / SKILL.md) を踏襲した独立再実装です (MIT)。

## 対応チャンネル

| チャンネル | 内容 | 設定 |
|---|---|---|
| web | 任意の公開ページ (Jina Reader → 生HTTPフォールバック) | 不要 |
| youtube | 動画の字幕トランスクリプト (yt-dlp) | `pip install yt-dlp` |
| github | README / Issue / PR / ファイル読み取り、リポジトリ検索 | 不要 (`GITHUB_TOKEN` 推奨) |
| reddit | スレッド読み取り + 検索 (公開JSON) | 不要 |
| hackernews | ストーリー + コメント読み取り、検索 (Algolia) | 不要 |
| rss | RSS / Atom フィード解析 | 不要 |
| exa | セマンティックWeb検索 | 無料APIキー |

## インストール

```bash
pip install -e .            # リポジトリ直下で
pip install yt-dlp          # YouTube字幕を使う場合
```

## 使い方

```bash
# URLを読む(チャンネル自動選択)
agent-reach read "https://example.com/article"
agent-reach read "https://www.youtube.com/watch?v=VIDEO_ID"
agent-reach read "https://github.com/anthropics/claude-code"
agent-reach read "https://news.ycombinator.com/item?id=1"

# 検索
agent-reach search "python cli framework" --platform github
agent-reach search "claude code" --platform hn -n 5
agent-reach search "best practices" --platform web   # Exaキー設定時

# ヘルスチェック(どのチャンネルが使えるか)
agent-reach doctor
agent-reach doctor --json

# 設定 (~/.agent-reach/config.yaml, mode 600)
agent-reach configure exa_api_key <key>
agent-reach configure --list

# Claude Code にスキルとして登録 (~/.claude/skills/agent-reach/)
agent-reach skill --install
```

## エージェントからの使い方

`agent-reach skill --install` を実行すると `SKILL.md` が Claude Code のスキル
ディレクトリに配置され、エージェントが「URLを読んで」「HNを検索して」等の依頼で
自動的に agent-reach を使えるようになります。

## 設計

- **Channel 抽象** (`agent_reach/channels/base.py`): 各プラットフォームは
  `can_handle` / `check` / `read` / `search` を実装。バックエンドは順序付き
  候補リストで、config の `<channel>_backend` キーで並び替え可能
- **ルーティング** (`agent_reach/core.py`): 登録順に `can_handle` を照合し、
  最初にマッチしたチャンネルへ。どれにも該当しなければ web (Jina) へフォールバック
- **doctor** (`agent_reach/doctor.py`): 全チャンネルの死活と理由を一括診断
- **プライバシー**: 認証情報はローカルの `~/.agent-reach/config.yaml` のみ。
  外部送信なし。環境変数 (`EXA_API_KEY`, `GITHUB_TOKEN`) が config より優先

## 開発

```bash
pip install -e ".[dev]"
pytest
ruff check .
```

## ライセンス

MIT — 詳細は [LICENSE](LICENSE) を参照。
