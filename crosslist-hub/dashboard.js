const $ = (s) => document.querySelector(s);
const round100 = (n) => Math.round(n / 100) * 100;
const SRC_LABEL = { mercari: "メルカリ", yahoo: "ヤフオク", paypay: "ヤフーフリマ", rakuma: "ラクマ", ebay: "eBay", etsy: "Etsy", base: "BASE" };
const PLATFORMS = [
  { id: "mercari", label: "メルカリ", chip: "mer" },
  { id: "yahoo", label: "ヤフオク", chip: "yah" },
  { id: "paypay", label: "ヤフーフリマ", chip: "pyf" },
  { id: "rakuma", label: "ラクマ", chip: "rkm" },
  { id: "base", label: "BASE", chip: "base" },
  { id: "ebay", label: "eBay draft", chip: "ebay" },
  { id: "etsy", label: "Etsy draft", chip: "etsy" }
];
let editingKey = null;

const GK_TEMPLATE = `ご覧いただきありがとうございます。
当ショップでは高品質レジンによるガレージキットを丁寧に製作・お届けしております。

■ 商品概要
{SCALE_LINE}
カラー：グレー（未塗装）
素材：高品質レジン
状態：未塗装・未組立・未使用（ガレージキット）

■ 商品の状態について
・未塗装・未組立のガレージキットです。
・製造・保管時に生じる細かなスレ、バリ、軽微な歪み等が見られる場合があります。
・海外製ガレージキットの特性上、わずかなバリや気泡が生じる場合がございます。
・ガレージキットにご理解のある方のみお願いいたします。

■ 組み立てにあたって
・本商品は完成品ではありません。塗装・組み立てはご購入者様にてお願いいたします。
・サポートが付属しているため、パーツのやすりがけや微調整が必要となる場合があります。
・初めての方でも、下処理を行うことで美しく仕上げていただけます。

■ ＼ こんなご相談も承ります ／
当ショップでは、お客様のご希望に合わせた以下の対応が可能です。
お気軽にコメント・メッセージよりご相談ください。

◎ 塗装のご相談
塗装済み完成品のご希望。

◎ サイズ変更のご相談
1/6・1/8・1/10など、ご希望のスケールでの製作も承ります。
（サイズにより価格・納期が変動いたします）

◎ 出品リクエスト
「こんなキットが欲しい」というご要望をお寄せください。
製作可能なものは優先的に出品・ご案内いたします。

■ 発送・梱包について
・ご注文より通常2〜4週間ほどお時間を頂いております。

■ ご購入にあたって
・即購入可能、早い者勝ちとなります。
・ご不明な点はお気軽にコメントよりお問い合わせください。
・海外製品の特性上、ご購入後のキャンセル・返品は承っておりません。
・上記をご理解いただいた上でのご購入をお願いいたします。`;

async function cfgGet() { return (await chrome.storage.local.get("cfg")).cfg || {}; }

async function render() {
  const r = await chrome.runtime.sendMessage({ type: "list_items" });
  if (!r.ok) { $("#status").textContent = "エラー: " + r.error; return; }
  const q = $("#search").value.trim().toLowerCase();
  let st = r.items.length + "件ストック中";
  const bs = await chrome.runtime.sendMessage({ type: "bulk_status" });
  if (bs.ok && bs.bulk) st += ` ｜ 一括取込中 ${bs.bulk.done + bs.bulk.fail}/${bs.bulk.urls.length}（失敗${bs.bulk.fail}）`;
  else if (bs.ok && bs.result && Date.now() - bs.result.at < 120000)
    st += ` ｜ 一括取込完了: ${bs.result.done}/${bs.result.total}件（失敗${bs.result.fail}）`;
  const { sb_last } = await chrome.storage.local.get("sb_last");
  if (sb_last) st += " ｜ ☁" + new Date(sb_last.at).toLocaleTimeString("ja-JP", {hour:"2-digit",minute:"2-digit"});
  $("#status").textContent = st;
  const grid = $("#grid");
  grid.innerHTML = "";
  for (const it of r.items) {
    if (q && !it.title.toLowerCase().includes(q)) continue;
    const card = document.createElement("div");
    card.className = "card";
    const chips = PLATFORMS.map((p) =>
      `<span class="chip ${it.listed && it.listed[p.id] ? "on" : ""}" data-p="${p.id}" title="${p.label} 出品済み切替">${p.chip}${it.listed && it.listed[p.id] ? "✓" : ""}</span>`).join("");
    card.innerHTML = `
      <div class="thumbwrap">
        <img class="thumb" src="${it.thumb || ""}" loading="lazy">
        <span class="src">${SRC_LABEL[it.source] || it.source}</span>
      </div>
      <div class="body">
        <div class="title"></div>
        <div class="meta"><span>¥${(it.price || 0).toLocaleString()}</span><span>画像${it.image_count}</span><span>${it.bg_done ? "🎨✓" : ""}</span>
          <button class="btn-edit" style="margin-left:auto">編集</button></div>
        <div class="chips">${chips}</div>
        <div class="btns">
          <button data-x="mercari">メルカリ</button>
          <button data-x="yahoo">ヤフオク</button>
          <button data-x="paypay">ヤフーフリマ</button>
          <button data-x="rakuma">ラクマ</button>
          <button data-x="base">BASE下書き</button>
          <button data-x="ebay">eBay下書き</button>
        </div>
        <div class="rowbtns"><button data-x="etsy">Etsy下書き</button><button class="btn-bg">🎨背景</button><button class="btn-dl">画像DL</button></div>
      </div>`;
    card.querySelector(".title").textContent = it.title;
    card.querySelector(".btn-edit").onclick = () => openEdit(it.key);
    card.querySelector(".btn-bg").onclick = () => openBg(it.key, it.title);
    card.querySelector(".btn-dl").onclick = async () => {
      const rr = await chrome.runtime.sendMessage({ type: "download_images", key: it.key });
      alert(rr.ok ? `画像${rr.count}枚を ダウンロード/crosslist/${it.key}/ に保存中` : "エラー: " + rr.error);
    };
    card.querySelectorAll(".chip").forEach((ch) => {
      ch.onclick = async () => {
        const p = ch.dataset.p;
        const on = !ch.classList.contains("on");
        await chrome.runtime.sendMessage({ type: "set_listed", key: it.key, platform: p, val: on });
        render();
      };
    });
    card.querySelectorAll("[data-x]").forEach((b) => { b.onclick = () => exportTo(it.key, b.dataset.x); });
    grid.appendChild(card);
  }
}

async function exportTo(key, platform) {
  const cfg = await cfgGet();
  const { item } = await chrome.runtime.sendMessage({ type: "get_item", key });
  if (!item) return alert("item not found");

  if (platform === "base") {
    if (!confirm(`BASEに非公開（下書き）で登録します:\n${item.title}\n¥${round100(item.price * (cfg.mul_base ?? 1)).toLocaleString()}`)) return;
    const r = await chrome.runtime.sendMessage({ type: "export_base", key });
    alert(r.ok
      ? `BASE登録完了（非公開）\n画像 ${r.imgOk}枚OK / ${r.imgFail}枚失敗\n${r.note || ""}\n管理画面: ${r.admin}`
      : "エラー: " + r.error);
    render();
    return;
  }
  if (platform === "ebay" || platform === "etsy") {
    const usd = (item.price * (cfg.mul_ebay ?? 1)) / (cfg.jpy_usd ?? 150);
    const usdPrice = (Math.ceil(usd) - 0.01).toFixed(2);
    const scale = (item.title.match(/1\/\d+|\d+mm/) || [""])[0];
    const enTitle = `${scale ? scale.replace("/", ":") + " " : ""}${item.title.replace(/ガレージキット|未塗装|高品質|ミニチュア/g, "").trim()} UNPAINTED High Quality Garage Kit`;
    const etsyWarn = platform === "etsy"
      ? "\n\n!! ETSY POLICY: handmade/vintage/craft supply のみ出品可。仕入れ転売はポリシー違反。自作キットとして出品できる場合のみ使用 !!" : "";
    const draft = `=== ${platform.toUpperCase()} DRAFT ===${etsyWarn}

[TITLE] (キャラ名は公式英語表記に直すこと)
${enTitle}

[PRICE]
US $${usdPrice} (JPY ${item.price.toLocaleString()} x ${cfg.mul_ebay ?? 1} / rate ${cfg.jpy_usd ?? 150})

[DESCRIPTION]
Thank you for viewing!
We produce high-quality resin garage kits with care.

- Scale: ${scale || "see title"}
- Color: Gray (unpainted)
- Material: High-quality resin
- Condition: Unpainted, unassembled, unused (garage kit)

About this kit:
- This is an unpainted and unassembled garage kit, not a finished figure.
- Minor scratches, flash, or small warping may exist from manufacturing/storage.
- Small air bubbles or seam lines may be present, typical for resin garage kits.
- Please purchase only if you understand the nature of garage kits.

Assembly:
- Painting and assembly are required by the buyer.
- Supports are included; parts may need sanding and minor adjustment.

Custom requests (message us!):
- Painted/finished version available on request.
- Other scales (1/6, 1/8, 1/10 etc.) available (price/lead time vary).
- Listing requests welcome.

Shipping:
- Ships in 2-4 weeks after order (made to order).
- Careful packaging.

Notes:
- No cancellation/returns after purchase. Thank you for understanding!`;
    await navigator.clipboard.writeText(draft);
    const rr = await chrome.runtime.sendMessage({ type: "download_images", key });
    await chrome.runtime.sendMessage({ type: "set_listed", key, platform, val: true });
    alert(`英語下書きをクリップボードにコピーしました。\n画像${rr.count ?? 0}枚を ダウンロード/crosslist/${key}/ に保存中。\n※タイトルのキャラ名は英語表記に直してください${platform === "etsy" ? "\n※Etsyはハンドメイドポリシーに注意" : ""}`);
    render();
    return;
  }
  // 国内フォーム自動入力系
  const mul = cfg["mul_" + platform] ?? 1;
  const pending = { platform, key, created: Date.now(),
    title: item.title, detail: item.detail, price: round100(item.price * mul) };
  await chrome.storage.local.set({ pending });
  const urls = {
    mercari: "https://jp.mercari.com/sell/create",
    yahoo: "https://auctions.yahoo.co.jp/sell/jp/show/submit",
    paypay: "https://paypayfleamarket.yahoo.co.jp/sell",
    rakuma: "https://fril.jp/sell"
  };
  chrome.tabs.create({ url: urls[platform] });
}

// --- 編集 ---
async function openEdit(key) {
  const { item } = await chrome.runtime.sendMessage({ type: "get_item", key });
  editingKey = key;
  $("#ed_title").value = item.title;
  $("#ed_price").value = item.price;
  $("#ed_detail").value = item.detail;
  $("#ed_source").value = (SRC_LABEL[item.source] || item.source) + " / " + key;
  $("#dlgEdit").showModal();
}
$("#btnSaveEdit").onclick = async () => {
  await chrome.runtime.sendMessage({ type: "update_item", key: editingKey, patch: {
    title: $("#ed_title").value, price: parseInt($("#ed_price").value) || 0, detail: $("#ed_detail").value } });
  $("#dlgEdit").close(); render();
};
$("#btnTemplate").onclick = () => {
  const scale = ($("#ed_title").value.match(/1\/\d+|1:\d+|\d+mm/) || [""])[0].replace(":", "/");
  const line = scale.includes("mm") ? "サイズ：" + scale : "スケール：" + (scale || "商品タイトル参照");
  $("#ed_detail").value = GK_TEMPLATE.replace("{SCALE_LINE}", line);
};
$("#btnDelete").onclick = async () => {
  if (!confirm("このストックを削除しますか？（画像も消えます）")) return;
  await chrome.runtime.sendMessage({ type: "delete_item", key: editingKey });
  $("#dlgEdit").close(); render();
};
$("#btnCloseEdit").onclick = () => $("#dlgEdit").close();

// --- AI背景統一 ---
let bgKey = null, bgSelBg = null;

async function bgRenderChoices(container, selected, withDelete) {
  const r = await chrome.runtime.sendMessage({ type: "bg_list" });
  if (!r.ok) { container.innerHTML = "読込エラー"; return []; }
  container.innerHTML = "";
  for (const b of r.backgrounds) {
    const d = document.createElement("div");
    d.className = "bgopt" + (b.id === selected ? " sel" : "");
    d.dataset.id = b.id;
    d.innerHTML = `<img src="${b.url}"><div class="lb">${b.label}</div>` +
      (withDelete && b.custom ? `<button class="del" title="削除">✗</button>` : "");
    container.appendChild(d);
  }
  return r.backgrounds;
}

async function openBg(key, title) {
  bgKey = key;
  const cfg = await cfgGet();
  bgSelBg = cfg.bg_default || "preset:gray-studio";
  $("#bg_title").textContent = title;
  $("#bg_extra").value = "";
  $("#bgStatus").textContent = "";
  $("#btnBgRun").disabled = false;
  await bgRenderChoices($("#bgChoices"), bgSelBg, false);
  $("#bgChoices").onclick = (e) => {
    const opt = e.target.closest(".bgopt");
    if (!opt) return;
    bgSelBg = opt.dataset.id;
    $("#bgChoices").querySelectorAll(".bgopt").forEach((x) => x.classList.toggle("sel", x.dataset.id === bgSelBg));
  };
  const imgs = await chrome.runtime.sendMessage({ type: "get_images", key });
  const box = $("#bgImgs");
  box.innerHTML = "";
  (imgs.images || []).forEach((im) => {
    const d = document.createElement("div");
    d.className = "bgimg" + (im.idx === 0 && im.orig_of === null ? " sel" : "");
    d.dataset.idx = im.idx;
    const tag = im.bg_applied ? "🎨済" : (im.orig_of !== null ? `元#${im.orig_of + 1}` : `#${im.idx + 1}`);
    d.innerHTML = `<img src="${im.dataUrl}"><span class="tag">${tag}</span><span class="ck">${im.idx === 0 && im.orig_of === null ? "✓" : ""}</span>`;
    d.onclick = () => {
      d.classList.toggle("sel");
      d.querySelector(".ck").textContent = d.classList.contains("sel") ? "✓" : "";
    };
    box.appendChild(d);
  });
  $("#dlgBg").showModal();
}

$("#btnBgRun").onclick = async () => {
  const idxs = [...$("#bgImgs").querySelectorAll(".bgimg.sel")].map((d) => parseInt(d.dataset.idx));
  if (!idxs.length) return alert("処理する画像を選択してください");
  const extra = $("#bg_extra").value.trim();
  $("#btnBgRun").disabled = true;
  let ok = 0, fail = 0, lastErr = "";
  for (let i = 0; i < idxs.length; i++) {
    $("#bgStatus").textContent = `処理中 ${i + 1}/${idxs.length}（画像#${idxs[i] + 1}）... 10〜30秒かかります`;
    const r = await chrome.runtime.sendMessage({ type: "bg_apply_one", key: bgKey, idx: idxs[i], bgId: bgSelBg, extra });
    if (r && r.ok) ok++; else { fail++; lastErr = r ? r.error : "応答なし"; }
  }
  $("#bgStatus").textContent = `完了: 成功${ok}枚 / 失敗${fail}枚` +
    (fail ? `\nエラー: ${lastErr}` : "。元画像は末尾に退避されています。");
  $("#btnBgRun").disabled = false;
  render();
};
$("#btnCloseBg").onclick = () => $("#dlgBg").close();

// --- 取込 ---
const SHOP_RE = [
  /etsy\.com\/(?:[a-z-]+\/)?shop\//,
  /auctions\.yahoo\.co\.jp\/(seller|openuser)\//,
  /jp\.mercari\.com\/user\/profile\//,
  /ebay\.com\/(sch|str)\//
];
$("#btnImport").onclick = async () => {
  const url = $("#impUrl").value.trim();
  if (!/^https:\/\//.test(url)) return alert("商品URLまたはショップURLを貼り付けてください");
  if (SHOP_RE.some((re) => re.test(url))) {
    await chrome.storage.local.set({ pending_bulk: { url, created: Date.now() } });
  } else {
    await chrome.storage.local.set({ pending_import: { url, created: Date.now() } });
  }
  chrome.tabs.create({ url, active: true });
  $("#impUrl").value = "";
};
$("#btnSbSync").onclick = async () => {
  $("#btnSbSync").disabled = true; $("#btnSbSync").textContent = "同期中...";
  const r = await chrome.runtime.sendMessage({ type: "sb_sync" });
  $("#btnSbSync").disabled = false; $("#btnSbSync").textContent = "☁ クラウド同期";
  if (!r.ok) alert("クラウド同期エラー: " + r.error);
  else alert(`クラウド同期完了\n受信(pull): ${r.pulled}件 / 送信(push): ${r.pushed}件`);
  render();
};
$("#btnSyncBase").onclick = async () => {
  $("#btnSyncBase").disabled = true; $("#status").textContent = "BASE同期中...";
  const r = await chrome.runtime.sendMessage({ type: "sync_base" });
  $("#btnSyncBase").disabled = false;
  if (!r.ok) alert("同期エラー: " + r.error);
  else alert("BASEから新規 " + r.count + " 件を取り込みました");
  render();
};

// --- 設定 ---
async function bgRefreshMgr(cfg) {
  const list = await bgRenderChoices($("#bgMgr"), null, true);
  const sel = $("#cfg_bg_default");
  sel.innerHTML = "";
  for (const b of list) {
    const o = document.createElement("option");
    o.value = b.id; o.textContent = b.label;
    sel.appendChild(o);
  }
  sel.value = cfg.bg_default && list.some((b) => b.id === cfg.bg_default) ? cfg.bg_default : (list[0] ? list[0].id : "");
  $("#bgMgr").onclick = async (e) => {
    if (e.target.classList.contains("del")) {
      const id = e.target.closest(".bgopt").dataset.id;
      if (!confirm("この背景を削除しますか？")) return;
      await chrome.runtime.sendMessage({ type: "bg_del", id });
      await bgRefreshMgr(await cfgGet());
    }
  };
}
async function loadCfgToForm() {
  const cfg = await cfgGet();
  for (const k of ["client_id", "client_secret", "refresh_token", "sb_url", "sb_key", "gemini_key"])
    $("#cfg_" + k).value = cfg[k] || "";
  for (const k of ["mercari", "yahoo", "paypay", "rakuma", "base", "ebay"])
    $("#cfg_mul_" + k).value = cfg["mul_" + k] ?? 1.0;
  $("#cfg_jpy_usd").value = cfg.jpy_usd ?? 150;
  $("#cfg_bg_auto_count").value = String(cfg.bg_auto_count ?? 1);
  $("#cfg_bg_prompt").value = cfg.bg_prompt || "";
  await bgRefreshMgr(cfg);
}
$("#btnBgPromptReset").onclick = async () => {
  const r = await chrome.runtime.sendMessage({ type: "bg_default_prompt" });
  if (r.ok) $("#cfg_bg_prompt").value = r.prompt;
};
$("#bgFile").onchange = async () => {
  const f = $("#bgFile").files[0];
  if (!f) return;
  const dataUrl = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f); });
  const r = await chrome.runtime.sendMessage({ type: "bg_add", dataUrl, label: f.name.replace(/\.[^.]+$/, "") });
  if (!r.ok) alert("追加エラー: " + r.error);
  $("#bgFile").value = "";
  await bgRefreshMgr(await cfgGet());
};
$("#btnBgGen").onclick = async () => {
  const prompt = $("#bgGenPrompt").value.trim();
  if (!prompt) return alert("背景のイメージを入力してください（例: 桜の花びらが舞う和風の展示台）");
  $("#btnBgGen").disabled = true; $("#btnBgGen").textContent = "生成中...";
  const r = await chrome.runtime.sendMessage({ type: "bg_generate", prompt, label: prompt.slice(0, 16) });
  $("#btnBgGen").disabled = false; $("#btnBgGen").textContent = "🎨 生成して追加";
  if (!r.ok) return alert("生成エラー: " + r.error);
  $("#bgGenPrompt").value = "";
  await bgRefreshMgr(await cfgGet());
};
$("#btnSettings").onclick = async () => { await loadCfgToForm(); $("#dlgSettings").showModal(); };
$("#btnSaveSettings").onclick = async () => {
  const cfg = await cfgGet();
  for (const k of ["client_id", "client_secret", "refresh_token", "sb_url", "sb_key", "gemini_key"])
    cfg[k] = $("#cfg_" + k).value.trim().replace(/\/$/, "");
  for (const k of ["mercari", "yahoo", "paypay", "rakuma", "base", "ebay"])
    cfg["mul_" + k] = parseFloat($("#cfg_mul_" + k).value) || 1;
  cfg.jpy_usd = parseFloat($("#cfg_jpy_usd").value) || 150;
  cfg.bg_auto_count = parseInt($("#cfg_bg_auto_count").value) || 0;
  cfg.bg_default = $("#cfg_bg_default").value;
  cfg.bg_prompt = $("#cfg_bg_prompt").value.trim();
  await chrome.storage.local.set({ cfg });
  $("#dlgSettings").close();
};
$("#btnCloseSettings").onclick = () => $("#dlgSettings").close();
$("#search").oninput = render;

// ストレージ変化（取込完了）で自動リフレッシュ
chrome.storage.onChanged.addListener((ch) => { if (!ch.pending && !ch.pending_import) return; });
setInterval(render, 8000);
render();
