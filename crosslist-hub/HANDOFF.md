# 引き継ぎ書: CrossList Hub v1.3「AI背景統一」機能

この文書は、CrossList Hub を開発した元のセッション(Cowork側)へ v1.3 の変更内容を引き継ぐためのものです。
v1.2 のコードベースに対する差分として読んでください。

## 何を追加したか(要件)

1. **AI背景統一**: ストック画像の背景を、選んだリファレンス背景に差し替えた合成画像(モックアップ)を Gemini API の Nano Banana(`gemini-2.5-flash-image`)で生成する
2. **取込時の自動処理**: URL取込・一括取込・BASE同期で画像を取得した直後、自動で先頭N枚(設定 `bg_auto_count`、既定1)を背景統一する
3. **背景バリエーション**: プリセット8種(`backgrounds/*.png`)+ ユーザー追加(画像ファイル / AIテキスト生成)のカスタム背景
4. **プロンプト編集**: 合成プロンプトは設定で編集可能(`cfg.bg_prompt`、空なら既定 `BG_PROMPT`)。実行時の追加指示(`extra`)も渡せる
5. **全ブラウザ引き継ぎ**: 既存データを壊さない更新(UPGRADE.md 参照)と、差し替え画像のクラウド伝播

## 変更ファイル一覧

| ファイル | 変更 |
|---|---|
| `manifest.json` | version 1.3.0、host_permissions に `https://generativelanguage.googleapis.com/*` 追加 |
| `background.js` | 下記「実装詳細」参照(AI背景統一の本体) |
| `dashboard.html` | 🎨ダイアログ(`#dlgBg`)、設定にAI項目、CSS(`.bgpick` `.bgopt` `.bgimgs` `.bgimg`) |
| `dashboard.js` | カードに「🎨背景」ボタンと🎨✓表示、`openBg()`ダイアログ、設定の読み書き、背景管理UI |
| `backgrounds/` | 新規。プリセット背景8枚(AI生成PNG、各1〜1.6MB) |
| `UPGRADE.md` / `HANDOFF.md` | 新規ドキュメント |

## 実装詳細(background.js)

- **IndexedDB を v2 に**: `indexedDB.open("clh", 2)`。`onupgradeneeded` は `objectStoreNames.contains()` で既存ストアを保護し、`backgrounds` ストア(keyPath: `id`)だけ追加。**v1データはそのまま引き継がれる**
- `PRESET_BGS`: プリセット定義(id は `preset:xxx`)。カスタムは `custom:<timestamp>` で `backgrounds` ストアに `{id, label, blob, thumb, prompt?, created}`
- `geminiCompose(subjectBlob, bgBlob, apiKey, extra, basePrompt)`: 被写体+背景の2枚を `generateContent` に inline_data で渡す。429/5xx は指数バックオフで3回リトライ。`imageConfig.aspectRatio: "1:1"`
- `bgGenerate(prompt, label)`: テキストから新規背景を生成しカスタム背景として保存
- `bgApplyOne(key, idx, bgId, extra)`: 合成の中核。
  - 合成結果を同じ `[key, idx]` に put(=差し替え)
  - **元画像は末尾 idx に退避**(`orig_of: 元idx` を付与。既に合成済みの画像や20枚到達時は退避しない)
  - `item.image_count` 更新、`item.img_rev++`、`item.bg_done = true`、idx 0 ならサムネ再生成
  - `sbOnChange(it)` でクラウドへ push
- `bgAutoProcess(key)`: `importItem()` の最後で await 呼び出し。`cfg.gemini_key` 無し or `bg_auto_count=0` なら即 return。失敗は握りつぶして取込自体は成功させる(`importItem` の戻り値に `bgDone` 枚数)
- **同期プロトコル拡張(img_rev)**: `sbSync()` の pull 側で、リモートの `data.img_rev` がローカルと異なれば**ローカル画像を全削除して再取得**し、サムネも再生成。画像URLに `?r=<img_rev>` を付けて Supabase CDN キャッシュをバスト。**SupabaseのSQLスキーマ変更は不要**(`img_rev`/`bg_done` は `data` jsonb 内)
- 新規メッセージ: `bg_list` / `bg_add {dataUrl,label}` / `bg_generate {prompt,label}` / `bg_del {id}` / `bg_apply_one {key,idx,bgId,extra}` / `bg_default_prompt`。`get_images` の応答に `idx` / `bg_applied` / `orig_of` を追加、`list_items` に `bg_done` を追加

## 設定キー(chrome.storage.local の cfg)

`gemini_key`(APIキー), `bg_auto_count`(0〜3・既定1), `bg_default`(背景id・既定 `preset:gray-studio`), `bg_prompt`(空=既定)

## テスト状況

- Playwright + headless Chromium に拡張を実ロードして検証済み:
  - DB v1→v2 アップグレード、`bg_list`(プリセット8種)、`bg_add`、取込、UI表示 → **全部OK**
  - `bgApplyOne` パイプライン(差し替え/退避/サムネ/img_rev)→ Geminiをモックして **OK**
  - Gemini への実HTTP呼び出しは、検証環境のプロキシがブラウザ外部通信を遮断していたため**ブラウザ内からは未検証**。ただし同一リクエスト形状で Node から実API呼び出しに成功済み(合成品質も確認済み)。**実ブラウザでの最初の動作確認を推奨**
- 構文チェック(node --check)、manifest JSON 検証済み

## 既知の制限・注意点

1. **取込が遅くなる**: 自動背景統一は1枚10〜30秒。大量一括取込では ⚙設定で 0(オフ)にして、後からカードの🎨ボタンで個別実行するのが快適
2. **カスタム背景はブラウザローカル**(クラウド同期しない)。プリセット8種は全ブラウザ同一。全ブラウザで同じカスタム背景を使うなら各ブラウザで同じファイルを追加する
3. **v1.2混在**: img_rev を知らないv1.2ブラウザには差し替え画像が伝播しない。全ブラウザv1.3に揃えること
4. **プリセット背景はAI再現品**: ユーザー提供のリファレンス画像そのものではなく、Nano Bananaで再現生成したもの。オリジナルに差し替える場合は `backgrounds/` の同名PNGを上書きするだけ(gray-studio=グレー作業台 / stone-podium=石の円形台座 / dark-altar=ダーク祭壇 / scifi-stage=SFステージ / zen-wood=和風ウッド ほか white-studio / wood-desk / black-studio)
5. **BASE出品との関係**: Supabase設定済みなら出品画像はSupabase URL経由になるため合成後の画像が使われる。未設定だと取込元CDNのURL(=合成前)が使われる
6. **eBay/Etsy/国内フォーム入力・画像DL**: いずれも IndexedDB の画像を使うため、合成後は自動的に合成画像が使われる(末尾に退避した元画像も一緒に入る点に注意)
7. **MV3 SWの寿命**: 合成はメッセージ応答を開いたまま await する設計で、1呼び出し=1画像に分割してあるため実用上問題は出にくいが、超長時間の連続処理を足す場合はキュー+alarms化を検討
8. **コスト**: 1枚 $0.039 ≒ 6円。自動1枚設定で100商品取込 ≒ 600円

## リポジトリ / PR

- コード: https://github.com/NK112223/NK (`crosslist-hub/` ディレクトリ、ブランチ `claude/background-image-generation-api-knety9`)
- PR: https://github.com/NK112223/NK/pull/2
- 同リポジトリの `src/unify-background.mjs` は同じ合成をCLIで行う単体ツール(先行実装)。プロンプトの原型はここにある
