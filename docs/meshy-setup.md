# Meshy API — チャット/ローカル両対応セットアップ

APIキー（`msy_` で始まる文字列）は **絶対にこのリポジトリにコミットしない**。
キーの置き場所は環境ごとに以下の通り。

## 1. チャット（Claude Code on the web / リモートセッション）で使う

このリポジトリには `.mcp.json` が入っているので、セッション起動時に
Meshy MCPサーバー（`@meshy-ai/meshy-mcp-server`）が自動で読み込まれる。
必要なのは環境変数 `MESHY_API_KEY` の設定だけ。

**設定手順（1回だけ）:**
1. claude.ai/code → 対象の環境（Environment）の設定を開く
2. Environment variables に `MESHY_API_KEY` = `msy_...` を追加
3. 次のセッションから `.mcp.json` 経由でMCPツールが使える

**MCPを待たずに今すぐ使う（REST直叩き）:**
リポジトリ直下に `.env` を作り（`.env.example` をコピー）、キーを記入。

```bash
scripts/meshy.sh balance                 # 残高確認（無料）
scripts/meshy.sh text3d "prompt"         # Text-to-3D プレビュー
scripts/meshy.sh refine <preview_id>     # リファイン
scripts/meshy.sh image3d ref.png         # Image-to-3D（テクスチャなし＝ガレキ用）
scripts/meshy.sh status <task_id>        # 進捗確認（無料）
scripts/meshy.sh download <task_id>      # モデル一式を即ローカル保存
```

※ リモートセッションのコンテナは使い捨て。`.env` はセッションごとに作り直すか、
環境変数設定（上記1回だけの手順）を済ませておくのが確実。

## 2. ローカル（Claude Desktop / Claude Code CLI）で使う

```bash
npx add-mcp @meshy-ai/meshy-mcp-server --env MESHY_API_KEY=msy_YOUR_KEY
```

Claude Code なら明示指定:

```bash
claude mcp add-json meshy '{"command":"npx","args":["-y","@meshy-ai/meshy-mcp-server"],"env":{"MESHY_API_KEY":"msy_YOUR_KEY"}}'
```

Windowsは `"command": "cmd"`, `"args": ["/c","npx","-y","@meshy-ai/meshy-mcp-server"]`。
設定後、Claude Desktopは再起動してコネクタON、Claude Codeは `/mcp` で認識確認。

## 3. 運用ルール（クレジットを溶かさないために）

1. **探索はWeb UIでやる。** プレビュー引き直し無料はWeb UIだけ。
   APIは1コールごとに必ずクレジット消費。形が決まってからAPI/MCPに渡す。
2. **API生成物は3日で自動削除**（非Enterprise）。
   「生成 → 即 `scripts/meshy.sh download`」を必ず1セットにする。
3. ガレキ用途はテクスチャ不要（レジン出力→手塗り）。`should_texture:false` で回す。

## 4. キーの管理

- 発行/失効: app.meshy.ai → Settings → API Keys
- キーが漏れた疑いがあれば即Revokeして再発行（設定箇所は上記1・2の2箇所だけ）
- 動作確認は `scripts/meshy.sh balance`（無料・残高が返ればOK）
