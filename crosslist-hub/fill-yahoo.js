// ヤフオク出品フォーム自動入力（出品ボタンは押さない）
(async () => {
  const p = await clhGetPending("yahoo");
  if (!p) return;
  clhToast("CrossList Hub: 自動入力を開始します...");
  const fileInput = await clhWaitFor(() => document.querySelector('input[type="file"]'));
  const nImg = fileInput ? await clhInjectImages(p.key, fileInput, 10) : 0;
  await clhWait(1500);
  const title = await clhWaitFor(() =>
    clhFindField(['input[name="Title"]', "#fleaTitleForm"], ["タイトル", "商品名"], "input"));
  clhSetValue(title, p.title.slice(0, 32));
  let descOk = false;
  const desc = clhFindField(['textarea[name="Description"]'], ["説明"], "textarea");
  if (desc) { clhSetValue(desc, p.detail); descOk = true; }
  else {
    const ifr = document.querySelector('iframe[id*="rte"], iframe[class*="rte"], iframe[id*="Editor"]');
    if (ifr && ifr.contentDocument && ifr.contentDocument.body) {
      ifr.contentDocument.body.innerText = p.detail; descOk = true;
    }
  }
  clhSetValue(clhFindField(['input[name="StartPrice"]'], ["開始価格"], "input"), String(p.price));
  clhSetValue(clhFindField(['input[name="BidOrBuyPrice"]'], ["即決価格"], "input"), String(p.price));
  await clhClearPending();
  await clhMarkListed(p.key, "yahoo");
  clhToast(`自動入力 完了\n・画像: ${nImg}枚\n・タイトル: ${title ? "OK" : "✗手動"}\n・説明: ${descOk ? "OK" : "✗手動"}\n\nカテゴリ・配送・期間を選び、確認のうえ出品してください`, !!(title && descOk));
})();
