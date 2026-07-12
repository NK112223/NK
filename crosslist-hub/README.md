# CrossList Hub — 横断ストック & 転用出品

7プラットフォーム（メルカリ / ヤフオク / ヤフーフリマ / ラクマ / eBay / Etsy / BASE）の出品を取り込んでブラウザ内DBにストックし、任意のプラットフォームへ転用する拡張機能。

```
[取込]                          [ストックDB]              [転用]
商品URL貼り付け ──┐                                    ┌→ メルカリ      フォーム自動入力
商品ページの保存ボタン ─┼→ IndexedDB（画像本体ごと保存）─┼→ ヤフオク      フォーム自動入力
BASE一括同期(API) ──┘   タイトル/説明/価格/出品状況     ├→ ヤフーフリマ  フォーム自動入力
                                                       ├→ ラクマ        フォーム自動入力
                                                       ├→ BASE          API直接登録（非公開）
                                                       └→ eBay/Etsy     英語下書きコピー＋画像DL
```

## インストール

1. `chrome://extensions` → 「デベロッパーモード」ON
2. 「パッケージ化されていない拡張機能を読み込む」→ この `crosslist-hub` フォルダを選択
3. ツールバーのアイコンをクリック → ハブ画面が開く
4. ⚙設定でBASE認証情報（client_id / client_secret / refresh_token）と価格倍率を入力

## 取込（3ルート）

| ルート | 操作 |
|---|---|
| URL貼り付け | ハブ上部にURLを貼って「取込」→ タブが開き2〜3秒で自動取込（ログイン済みブラウザ内なのでeBayのbot検知も回避） |
| ページ上の保存ボタン | 対応サイトの商品ページ右下に出る「📦 ストックに保存」をクリック |
| BASE一括同期 | 「BASEから一括同期」で自ショップ全商品をAPI経由で取込（取込済みはスキップ） |

- 画像は**本体をIndexedDBに保存**するため、元の出品が消えても転用可能
- 重複キー（例: `ebay-398165528486`）は上書き。同じ商品を何度取り込んでもDBは汚れない
- eBayの説明文は取込対象外（別オリジンiframeのため）。「編集」→「ガレキ用テンプレを適用」で日本語説明文を生成

## 転用

- **国内4サイト**: ボタン→出品ページが開き、画像・タイトル（字数制限対応: メルカリ40字/ヤフオク32字）・説明・価格を自動入力。**出品ボタンは押さない**。カテゴリ・配送・商品状態は手動
- **BASE**: API直接登録。常に**非公開（下書き）**、identifier=ストックキーで二重登録防止。画像は取込元CDN URLで登録（元が消えている場合は失敗分を通知→管理画面から手動追加）
- **eBay/Etsy**: 英語タイトル・説明・USD価格（設定の為替レート換算）をクリップボードへ、画像はダウンロードフォルダへ一括保存
- カードのチップ（mer/yah/pyf/rkm/base/ebay/etsy）で**どこに出品済みか管理**。転用実行で自動✓、クリックで手動切替

## 注意（重要）

- **無在庫出品の禁止**: メルカリ等は手元にない商品の出品を禁止。現物がある商品のみ転用すること
- **二重販売**: 1点物を複数販路に同時掲載する場合、売れたら即座に他方を取り下げる
- **他人の出品を取り込まない**: 自分の出品の転用が前提。他人の商品データ転載は規約違反
- **Etsy**: handmade/vintage/craft supplyのみ。下書きに警告を自動挿入
- **版権品の海外出品**: IPリスクあり。判断は慎重に
- フォーム構造の変更で自動入力が壊れたら、トーストの「✗手動」項目をClaudeに伝えれば修復可能
- refresh_tokenのローテーションは拡張機能が自動で保存するため、**貼り直しは不要**。Claude側でBASE作業をして認証エラーが出た場合のみ、OAuth再認可（ボタン1クリック）で復旧する。恒久対策はBASE Developersで拡張機能用に別アプリを作り、認証情報を分離すること

## ファイル構成

- `manifest.json` — MV3定義（取込7サイト・入力4サイト）
- `background.js` — IndexedDB管理 / 画像取得・サムネ生成 / BASE API / 画像一括DL
- `extract.js` — サイト別抽出ロジック＋保存ボタン＋URL貼り付け自動取込
- `fill-common.js` / `fill-{mercari,yahoo,paypay,rakuma}.js` — フォーム自動入力
- `dashboard.html/js` — ハブ画面（検索・編集・テンプレ適用・出品状況チップ・設定）
- `ui-common.js` — トースト等

## v1.2 追加: クラウド同期（全ブラウザでDB共有）

Chrome / Edge / Opera / Firefox のどれで取り込んでも、同じストックが全ブラウザに自動反映されます（2分毎の自動同期＋「☁ クラウド同期」ボタンで即時）。別PCとも共有可能。

### 初回セットアップ（5分・1回だけ）

1. https://supabase.com で無料アカウント作成（GitHubまたはメール）
2. 「New project」→ Name: `crosslist`、Region: `Northeast Asia (Tokyo)`、DB Passwordは適当に生成して控える → Create
3. 左メニュー「SQL Editor」→ 以下を貼り付けて「Run」:

```sql
create table items (
  key text primary key,
  data jsonb not null,
  updated bigint not null
);
alter table items enable row level security;
create policy "anon all" on items for all using (true) with check (true);

insert into storage.buckets (id, name, public) values ('images', 'images', true);
create policy "anon storage rw" on storage.objects
  for all using (bucket_id = 'images') with check (bucket_id = 'images');
```

4. 左メニュー「Project Settings」→「API」→ **Project URL** と **anon public** キーをコピー
5. 各ブラウザの拡張機能の⚙設定に貼り付けて保存 → 「☁ クラウド同期」を1回押す

### 仕組みと注意

- 商品データはitemsテーブル、画像はStorage（imagesバケット）に保存。競合は「後から更新した方が勝ち」
- 取込・編集・出品済み切替・削除は自動でクラウドに反映。他ブラウザには最大2分で届く（急ぐ時は☁ボタン）
- **BASE出品の画像はSupabaseのURLを優先使用**するようになったため、元出品が削除済みでも画像付きで出品可能
- anonキーを知っている人は誰でもこのDBを読み書きできます。キーは他人に渡さないこと
- 無料枠: DB 500MB / Storage 1GB。画像1枚300KB×10枚×300商品≒900MBなので、大量に貯めるなら古いストックを削除するか有料枠（月$25）へ

## v1.3 追加: AI背景統一(Nano Banana)

取り込んだ商品画像の背景を、選んだリファレンス背景に差し替えた合成モックアップを自動生成します(Google Gemini API / gemini-2.5-flash-image)。

- **自動**: 取込・一括取込・BASE同期の直後、先頭N枚(⚙設定・既定1枚)を自動で背景統一。元画像は末尾に退避
- **手動**: カードの「🎨背景」→ 背景と画像を選んで実行。追加指示も渡せる
- **背景バリエーション**: プリセット8種(グレー作業台/白スタジオ/木目デスク/黒スタジオ/石の円形台座/ダーク祭壇/SFステージ/和風ウッド)+ 画像ファイル追加 + **AIテキスト生成**(例:「桜の花びらが舞う和風の展示台」)
- **プロンプト編集**: ⚙設定で合成プロンプト自体を編集可能
- **全ブラウザ伝播**: 差し替えた画像は画像世代(img_rev)でクラウド同期され、他ブラウザにも反映(全ブラウザv1.3必須)
- **必要設定**: ⚙設定に Gemini APIキー(https://aistudio.google.com/ で発行・課金設定必須)。料金は1枚 $0.039 ≒ 6円
- 更新手順は `UPGRADE.md`(既存データは消えません)、開発引き継ぎは `HANDOFF.md` を参照
