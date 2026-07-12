# 背景統一ツール(unify-background)

写真の背景を、指定した**リファレンス背景画像**(例: グレーの作業台スタジオ背景)に統一するCLIツールです。
ChatGPTと同じOpenAIの画像生成モデル **gpt-image-1** の画像編集APIを使い、被写体はそのままに背景だけをリファレンス画像に差し替えます。

```
被写体の写真 + assets/background.png(リファレンス背景)
        │
        ▼  OpenAI 画像編集API (gpt-image-1)
        │
出力: 被写体がリファレンス背景の上に自然に合成された画像
```

## セットアップ(初回のみ)

1. **Node.js 20以上** をインストール(https://nodejs.org/)
2. **OpenAI APIキー** を発行: https://platform.openai.com/api-keys
   - ChatGPTのアカウントとは別に、API利用の課金設定(クレジット購入)が必要です。
   - ※ gpt-image-1 の利用には組織の本人確認(Verification)が必要な場合があります。
3. リポジトリ直下に `.env` ファイルを作成してキーを記入:
   ```
   OPENAI_API_KEY=sk-xxxxxxxx
   ```
   (`.env.example` をコピーして書き換えればOK。`.env` はコミットされません)
4. **統一したい背景画像を `assets/background.png` として保存**
   - 今回のグレーの作業台スタジオ画像をこの名前で置いてください。

依存パッケージのインストールは不要です(Node標準機能のみ使用)。

## 使い方

### 1枚だけ処理する

```bash
node src/unify-background.mjs photos/sample.jpg
```

→ `output/sample-unified.png` に保存されます。

### フォルダごとまとめて処理する

```bash
node src/unify-background.mjs photos/ -o unified/
```

→ `photos/` 内の PNG / JPEG / WebP をすべて処理し、`unified/` に保存します。

### オプション

| オプション | 説明 | 既定値 |
|---|---|---|
| `-b, --background <path>` | 背景リファレンス画像 | `assets/background.png` |
| `-o, --out <path>` | 出力ファイル/フォルダ | `output/` |
| `-s, --size <size>` | `1024x1024` `1536x1024` `1024x1536` `auto` | `1024x1024` |
| `-q, --quality <q>` | `low` `medium` `high` `auto`(低いほど安い) | `high` |
| `-p, --prompt <text>` | 合成指示への追記(例: `"被写体を少し左に"`) | なし |

### 例

```bash
# 横長・中品質で安く試す
node src/unify-background.mjs photos/kit.jpg -s 1536x1024 -q medium

# 配置の指示を追加
node src/unify-background.mjs photos/kit.jpg -p "place the subject slightly to the left"
```

## 料金の目安

gpt-image-1 は1枚ごとに課金されます(2025年時点の目安: quality=medium の1024x1024で数円〜十数円/枚、highはその数倍)。まず `-q low` や `-q medium` で仕上がりを確認してから `high` で本番出力するのがおすすめです。

## 仕組み・カスタマイズ

- 合成の指示文(プロンプト)は `src/unify-background.mjs` の `DEFAULT_PROMPT` にあります。仕上がりの傾向を変えたい場合はここを編集してください。
- 被写体の忠実度を上げるため `input_fidelity: high` を指定しています。
- 背景を差し替えたい場合は `assets/background.png` を置き換えるだけです。

## トラブルシューティング

| 症状 | 対処 |
|---|---|
| `OPENAI_API_KEY が設定されていません` | `.env` を作成するか `export OPENAI_API_KEY=...` |
| `HTTP 401` | APIキーが無効。再発行して `.env` を更新 |
| `HTTP 403`(verification 関連) | OpenAIの組織設定で本人確認を完了する |
| `HTTP 429` | レート制限 or クレジット不足。課金残高を確認 |
| 背景画像が見つからない | `assets/background.png` を配置、または `--background` で指定 |
