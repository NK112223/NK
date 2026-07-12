// ショップ/セラー一覧ページからの一括取込
// 対応: Etsyショップ / ヤフオクセラー / メルカリプロフィール / eBayストア・検索
(() => {
  const H = location.hostname, P = location.pathname;

  async function autoScroll(times = 6) {
    for (let i = 0; i < times; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await clhWait(900);
    }
    window.scrollTo(0, 0);
  }

  function collectLinks() {
    const links = [...document.querySelectorAll("a[href]")].map((a) => a.href);
    let urls = [];
    if (H === "www.etsy.com") {
      urls = links.filter((u) => /etsy\.com\/(?:[a-z-]+\/)?listing\/\d+/.test(u))
        .map((u) => u.split("?")[0]);
    } else if (H.includes("auctions.yahoo.co.jp")) {
      urls = links.filter((u) => /auctions\.yahoo\.co\.jp\/jp\/auction\/\w+|page\.auctions\.yahoo\.co\.jp\/jp\/auction\/\w+/.test(u))
        .map((u) => u.split("?")[0]);
    } else if (H === "jp.mercari.com") {
      urls = links.filter((u) => /jp\.mercari\.com\/item\/m\d+/.test(u))
        .map((u) => u.split("?")[0]);
    } else if (H === "www.ebay.com") {
      urls = links.filter((u) => /ebay\.com\/itm\/\d+/.test(u))
        .map((u) => "https://www.ebay.com/itm/" + u.match(/itm\/(\d+)/)[1])
        .filter((u) => !u.endsWith("/123456")); // プレースホルダ除外
    }
    return [...new Set(urls)];
  }

  async function startBulk() {
    clhToast("一括取込: 商品リンクを収集中（自動スクロール）...", true, 8000);
    await autoScroll();
    const urls = collectLinks();
    if (!urls.length) { clhToast("商品リンクが見つかりませんでした", false); return; }
    if (!confirm(`このページから ${urls.length} 件の商品を検出しました。\n順番に自動取込します（1件あたり約5〜8秒）。開始しますか？\n\n※取込中はこのタブを触らないでください\n※次のページがある場合は、完了後に次ページのURLで再実行`)) return;
    await chrome.runtime.sendMessage({ type: "bulk_start", urls });
  }

  const btn = document.createElement("button");
  btn.textContent = "📦 このページの商品を一括取込";
  btn.style.cssText = `position:fixed;bottom:24px;right:24px;z-index:2147483647;
    background:#0f9d8f;color:#fff;border:none;border-radius:24px;padding:12px 18px;
    font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);font-family:sans-serif`;
  btn.onclick = startBulk;
  document.body.appendChild(btn);

  // ダッシュボードからのショップURL貼り付け→自動開始
  chrome.storage.local.get("pending_bulk").then(({ pending_bulk }) => {
    if (!pending_bulk) return;
    const want = pending_bulk.url.split("?")[0].replace(/\/$/, "");
    const here = location.href.split("?")[0].replace(/\/$/, "");
    if (here.startsWith(want) || want.startsWith(here)) {
      chrome.storage.local.remove("pending_bulk");
      clhWait(2000).then(startBulk);
    }
  });
})();
