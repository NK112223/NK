// ヤフーフリマ（旧PayPayフリマ）出品フォーム自動入力（出品ボタンは押さない）
(async () => {
  const p = await clhGetPending("paypay");
  if (!p) return;
  clhToast("CrossList Hub: 自動入力を開始します...");
  const fileInput = await clhWaitFor(() => document.querySelector('input[type="file"]'));
  const nImg = fileInput ? await clhInjectImages(p.key, fileInput, 10) : 0;
  await clhWait(1500);
  const title = await clhWaitFor(() => clhFindField([], ["タイトル", "商品名"], "input"));
  clhSetValue(title, p.title.slice(0, 40));
  const desc = clhFindField([], ["説明"], "textarea");
  clhSetValue(desc, p.detail.slice(0, 1000));
  const price = clhFindField([], ["価格"], "input");
  clhSetValue(price, String(p.price));
  await clhClearPending();
  await clhMarkListed(p.key, "paypay");
  clhToast(`自動入力 完了\n・画像: ${nImg}枚\n・タイトル: ${title ? "OK" : "✗手動"}\n・説明: ${desc ? "OK" : "✗手動"}\n・価格: ${price ? "OK" : "✗手動"}\n\nカテゴリ・配送を選び、確認のうえ出品してください`, !!(title && desc));
})();
