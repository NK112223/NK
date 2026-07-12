# 背景統一ツール(unify-background)

写真の背景を、指定した**リファレンス背景画像**(グレーの作業台スタジオ背景)に統一するCLIツールです。
Google Gemini API の画像生成モデル **Nano Banana(gemini-2.5-flash-image)** を使い、被写体はそのままに背景だけをリファレンス画像に差し替えます。

```
被写体の写真 + assets/background.png(リファレンス背景)
        │
        ▼  Gemini API (gemini-2.5-flash-image / Nano Banana)
        │
出力: 被写体がリファレンス背景の上に自然に合成された画像
```

## セットアップ(初回のみ)

1. **Node.js 20以上** をインストール(https://nodejs.org/)
2. **Gemini APIキー** を発行:
   1. https://aistudio.google.com/ にGoogleアカウントでログイン
   2. 「Get API key」→「APIキーを作成」
   3. キー管理画面から「請求を設定(Set up billing)」でクレジットカードを登録
      (画像生成モデルは無料枠がないため必須)
3. リポジトリ直下に `.env` ファイルを作成してキーを記入:
   ```
   GEMINI_API_KEY=xxxxxxxx
   ```
   (`.env.example` をコピーして書き換えればOK。`.env` はコミットされません)
4. 統一したい背景画像を `assets/background.png` に配置
   - 現在はAIで生成したプレースホルダー背景が入っています。オリジナルのリファレンス画像がある場合は同じファイル名で上書きしてください。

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
| `-a, --aspect <ratio>` | 出力のアスペクト比(`1:1` `3:2` `2:3` `4:3` `3:4` `16:9` `9:16` など) | `1:1` |
| `-p, --prompt <text>` | 合成指示への追記(例: `"subject slightly to the left"`) | なし |

### 例

```bash
# 横長で出力
node src/unify-background.mjs photos/kit.jpg -a 16:9

# 配置の指示を追加
node src/unify-background.mjs photos/kit.jpg -p "place the subject slightly to the left"
```

## 料金の目安

Nano Banana(gemini-2.5-flash-image)は **1枚あたり $0.039 ≒ 約6円**(1ドル150円換算)です。

| 枚数 | 目安 |
|---|---|
| 10枚 | 約60円 |
| 100枚 | 約600円 |
| 1,000枚 | 約6,000円 |

レート制限や5xxエラー時は自動でリトライ(最大3回・指数バックオフ)します。

## 仕組み・カスタマイズ

- 合成の指示文(プロンプト)は `src/unify-background.mjs` の `DEFAULT_PROMPT` にあります。仕上がりの傾向(影の付け方、配置など)を変えたい場合はここを編集してください。
- **ブラウザ拡張版**: `crosslist-hub/` に、この背景統一機能を組み込んだ CrossList Hub v1.3(取込時の自動合成・背景バリエーション・プロンプト編集対応)があります。詳細は `crosslist-hub/README.md` と `crosslist-hub/HANDOFF.md` を参照。
- 背景を差し替えたい場合は `assets/background.png` を置き換えるだけです。

## トラブルシューティング

| 症状 | 対処 |
|---|---|
| `GEMINI_API_KEY が設定されていません` | `.env` を作成するか `export GEMINI_API_KEY=...` |
| `HTTP 400 API key not valid` | キーが無効。AI Studioで再発行して `.env` を更新 |
| `HTTP 429`(RESOURCE_EXHAUSTED) | レート制限 or 課金未設定。AI Studioで請求設定を確認 |
| `APIの応答に画像が含まれていません` | 安全フィルタ等で画像が返らなかったケース。もう一度実行するか `-p` で指示を調整 |
| 背景画像が見つからない | `assets/background.png` を配置、または `--background` で指定 |
