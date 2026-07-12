// 商品ページからの取込。サイト別抽出＋汎用フォールバック。
// 「📦 ストックに保存」ボタン常設 + ダッシュボードからのURL貼り付け自動取込に対応。
(() => {
  const H = location.hostname, P = location.pathname;

  function meta(sel) { return document.querySelector(sel)?.content || ""; }
  function txt(sel) { return document.querySelector(sel)?.innerText?.trim() || ""; }
  function priceFromText(s) {
    const m = (s || "").replace(/[，,]/g, "").match(/(\d{2,9})\s*円|¥\s*(\d{2,9})/);
    return m ? parseInt(m[1] || m[2]) : 0;
  }
  function bigImgs(filterFn) {
    return [...new Set([...document.querySelectorAll("img")]
      .filter((im) => (im.naturalWidth > 250 || im.width > 250))
      .map((im) => im.currentSrc || im.src).filter(Boolean).filter(filterFn))];
  }

  const EX = {
    mercari() {
      const id = (P.match(/\/item\/(m\d+)/) || [])[1];
      let imgs = bigImgs((u) => u.includes("mercdn.net/item/detail"));
      imgs = [...new Set(imgs.map((u) => u.split("?")[0]))];
      return { key: "mercari-" + id, source: "mercari",
        title: txt("h1") || meta('meta[property="og:title"]').split("|")[0].trim(),
        detail: txt('[data-testid="description"]') || txt("pre"),
        price: parseInt(meta('meta[name="product:price:amount"]')) ||
          priceFromText(txt('[data-testid="price"]') || document.body.innerText.slice(0, 3000)),
        image_urls: imgs };
    },
    yahooAuction() {
      const id = (P.match(/\/auction\/(\w+)/) || [])[1];
      let imgs = bigImgs((u) => u.includes("yimg.jp"));
      // サムネイルプロキシ(auc-pctr.../i/{元URL})から元URLを剥がす
      imgs = imgs.map((u) => {
        const m = u.match(/\/i\/(https?.+)$/);
        return m ? decodeURIComponent(m[1]) : u;
      }).filter((u) => u.includes("auctions"));
      return { key: "yahoo-" + id, source: "yahoo",
        title: txt("h1") || meta('meta[property="og:title"]').split(" - ")[0].trim(),
        detail: txt(".ProductExplanation__commentBody") || txt("#ProductExplanation") ||
          txt('[class*="ProductExplanation"]'),
        price: priceFromText(txt(".Price__value") || txt('[class*="Price"]')),
        image_urls: [...new Set(imgs)] };
    },
    paypay() {
      const id = (P.match(/\/item\/(\w+)/) || [])[1];
      return { key: "paypay-" + id, source: "paypay",
        title: txt("h1") || meta('meta[property="og:title"]').split("|")[0].trim(),
        detail: txt('[class*="Description"]') || txt('[class*="description"]') || meta('meta[property="og:description"]'),
        price: parseInt(meta('meta[name="product:price:amount"]')) ||
          priceFromText(document.body.innerText.slice(0, 3000)),
        image_urls: bigImgs((u) => /yimg\.jp|paypay/.test(u)) };
    },
    rakuma() {
      const id = (P.match(/\/item\/(\w+)/) || P.match(/\/(\w+)$/) || [])[1];
      return { key: "rakuma-" + id, source: "rakuma",
        title: txt("h1") || meta('meta[property="og:title"]').split("|")[0].trim(),
        detail: txt('[itemprop="description"]') || txt('[class*="description"]') || meta('meta[property="og:description"]'),
        price: parseInt(txt('[itemprop="price"]').replace(/\D/g, "")) ||
          priceFromText(document.body.innerText.slice(0, 3000)),
        image_urls: bigImgs((u) => u.includes("fril")) };
    },
    ebay() {
      const id = (P.match(/\/itm\/(\d+)/) || [])[1];
      let imgs = [...document.querySelectorAll(".ux-image-carousel-item img")]
        .map((im) => im.getAttribute("data-zoom-src") || im.getAttribute("data-src") || im.src).filter(Boolean);
      imgs = [...new Set(imgs.map((u) => u.replace(/s-l\d+/, "s-l1600").replace(/\.webp$/, ".jpg")))];
      const priceTxt = txt(".x-price-primary") || "";
      const jpy = priceTxt.match(/([\d,]+)\s*円/); const usd = priceTxt.match(/\$\s*([\d,.]+)/);
      return { key: "ebay-" + id, source: "ebay",
        title: (txt("h1.x-item-title__mainTitle") || txt("h1")).replace(/\s*\|.*$/, ""),
        detail: "", // eBay説明はiframe(別オリジン)のため対象外。JPテンプレはダッシュボードで適用
        price: jpy ? parseInt(jpy[1].replace(/,/g, "")) : (usd ? Math.round(parseFloat(usd[1].replace(/,/g, "")) * 150) : 0),
        image_urls: imgs };
    },
    etsy() {
      const id = (P.match(/\/listing\/(\d+)/) || [])[1];
      let imgs = bigImgs((u) => u.includes("etsystatic"));
      imgs = [...new Set(imgs.map((u) => u.replace(/il_\d+x\d+/, "il_1588xN").replace(/il_fullxfull/, "il_1588xN")))];
      const pt = txt('[data-appears-component-name*="price"]') || txt('[class*="price"]');
      const usd = (pt || "").match(/\$\s*([\d,.]+)/); const jpy = (pt || "").match(/([\d,]+)\s*円|¥\s*([\d,]+)/);
      return { key: "etsy-" + id, source: "etsy",
        title: txt("h1"),
        detail: txt('[data-id="description-text"]') || meta('meta[property="og:description"]'),
        price: jpy ? parseInt((jpy[1] || jpy[2]).replace(/,/g, "")) : (usd ? Math.round(parseFloat(usd[1].replace(/,/g, "")) * 150) : 0),
        image_urls: imgs };
    },
    baseShop() {
      const id = (P.match(/\/items\/(\d+)/) || [])[1];
      return { key: "baseec-" + id, source: "base",
        title: txt("h1") || meta('meta[property="og:title"]').split("|")[0].trim(),
        detail: txt('[class*="detail"], [class*="description"], .p-detail') || meta('meta[property="og:description"]'),
        price: parseInt(meta('meta[property="product:price:amount"]')) ||
          priceFromText(document.body.innerText.slice(0, 3000)),
        image_urls: bigImgs((u) => /akamaized|base|shop/.test(u)) };
    }
  };

  function pick() {
    if (H === "jp.mercari.com") return EX.mercari();
    if (H.includes("auctions.yahoo.co.jp")) return EX.yahooAuction();
    if (H === "paypayfleamarket.yahoo.co.jp") return EX.paypay();
    if (H.includes("fril.jp")) return EX.rakuma();
    if (H === "www.ebay.com") return EX.ebay();
    if (H === "www.etsy.com") return EX.etsy();
    if (H.endsWith(".base.ec")) return EX.baseShop();
    return null;
  }

  async function doImport(auto) {
    await clhWait(auto ? 2500 : 300); // SPA描画待ち
    const data = pick();
    if (!data || !data.title) {
      clhToast("取込失敗: このページから商品情報を抽出できませんでした", false);
      if (auto) chrome.runtime.sendMessage({ type: "bulk_item_failed" });
      return;
    }
    data.url = location.href.split("?")[0];
    const r = await chrome.runtime.sendMessage({ type: "import_item", data });
    if (r && r.ok)
      clhToast(`📦 ストックに保存しました\n${data.title.slice(0, 40)}\n価格: ¥${data.price.toLocaleString()} / 画像: ${r.saved}/${r.total}枚` +
        (data.source === "ebay" ? "\n※eBayの説明文は取込対象外（ハブで編集/テンプレ適用）" : ""));
    else clhToast("保存エラー: " + (r ? r.error : "no response"), false);
  }

  // 保存ボタン常設
  const btn = document.createElement("button");
  btn.textContent = "📦 ストックに保存";
  btn.style.cssText = `position:fixed;bottom:24px;right:24px;z-index:2147483647;
    background:#0f9d8f;color:#fff;border:none;border-radius:24px;padding:12px 18px;
    font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);font-family:sans-serif`;
  btn.onclick = () => doImport(false);
  document.body.appendChild(btn);

  // ダッシュボードからのURL貼り付け→自動取込
  chrome.storage.local.get("pending_import").then(({ pending_import }) => {
    if (!pending_import) return;
    const want = pending_import.url.split("?")[0].replace(/\/$/, "");
    const here = location.href.split("?")[0].replace(/\/$/, "");
    if (here.startsWith(want) || want.startsWith(here)) {
      chrome.storage.local.remove("pending_import");
      doImport(true);
    }
  });
})();
