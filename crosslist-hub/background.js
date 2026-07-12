// CrossList Hub - service worker
// IndexedDB(拡張オリジン)に商品＋画像blobを保存。取込/一覧/転用のハブ。
const API = "https://api.thebase.in/1";

chrome.action.onClicked.addListener(() =>
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }));

// ---------- IndexedDB ----------
let _db;
function db() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const req = indexedDB.open("clh", 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("items")) d.createObjectStore("items", { keyPath: "key" });
      if (!d.objectStoreNames.contains("images")) d.createObjectStore("images", { keyPath: ["key", "idx"] });
      if (!d.objectStoreNames.contains("backgrounds")) d.createObjectStore("backgrounds", { keyPath: "id" });
    };
    req.onsuccess = () => { _db = req.result; res(_db); };
    req.onerror = () => rej(req.error);
  });
}
function tx(store, mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
    t.onerror = () => rej(t.error);
  }));
}
function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

async function putItem(item) { return tx("items", "readwrite", (s) => s.put(item)); }
async function getItem(key) { const d = await db(); return reqP(d.transaction("items").objectStore("items").get(key)); }
async function allItems() { const d = await db(); return reqP(d.transaction("items").objectStore("items").getAll()); }
async function delItem(key) {
  const d = await db();
  await reqP(d.transaction("items", "readwrite").objectStore("items").delete(key));
  const imgs = d.transaction("images", "readwrite").objectStore("images");
  const range = IDBKeyRange.bound([key, 0], [key, 99]);
  await reqP(imgs.delete(range));
}
async function putImage(rec) { return tx("images", "readwrite", (s) => s.put(rec)); }
async function getImages(key) {
  const d = await db();
  const range = IDBKeyRange.bound([key, 0], [key, 99]);
  return reqP(d.transaction("images").objectStore("images").getAll(range));
}

// ---------- utils ----------
function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result); fr.onerror = rej;
    fr.readAsDataURL(blob);
  });
}
async function makeThumb(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const w = 240, h = Math.round((bmp.height / bmp.width) * 240);
    const cv = new OffscreenCanvas(w, h);
    cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
    return await blobToDataUrl(await cv.convertToBlob({ type: "image/jpeg", quality: 0.7 }));
  } catch (e) { return null; }
}

// ---------- AI背景統一 (Gemini / Nano Banana) ----------
const GEMINI_MODEL = "gemini-2.5-flash-image";
const PRESET_BGS = [
  { id: "preset:gray-studio", label: "グレー作業台", file: "backgrounds/gray-studio.png" },
  { id: "preset:white-studio", label: "白スタジオ", file: "backgrounds/white-studio.png" },
  { id: "preset:wood-desk", label: "木目デスク", file: "backgrounds/wood-desk.png" },
  { id: "preset:black-studio", label: "黒スタジオ", file: "backgrounds/black-studio.png" },
  { id: "preset:stone-podium", label: "石の円形台座", file: "backgrounds/stone-podium.png" },
  { id: "preset:dark-altar", label: "ダーク祭壇", file: "backgrounds/dark-altar.png" },
  { id: "preset:scifi-stage", label: "SFステージ", file: "backgrounds/scifi-stage.png" },
  { id: "preset:zen-wood", label: "和風ウッド", file: "backgrounds/zen-wood.png" }
];
const BG_PROMPT = `Composite task with two input images.
The FIRST image contains the product (subject). The SECOND image is the reference background scene.
Place the product from the first image onto the reference background from the second image.
Rules:
- Keep the product 100% faithful: same shape, colors, textures, markings and details. Do not redesign it.
- Replace the product's original background entirely with the second image's background.
- Keep the reference background's composition, lighting and camera angle as-is.
- Center the product on the display surface / platform area, at a natural size.
- Match the lighting of the reference scene and add a soft, realistic contact shadow under the product.
- Photorealistic result, no added text, no watermark, no extra objects.`;

async function bgGetBlob(bgId) {
  if ((bgId || "").startsWith("preset:")) {
    const p = PRESET_BGS.find((b) => b.id === bgId) || PRESET_BGS[0];
    return await (await fetch(chrome.runtime.getURL(p.file))).blob();
  }
  const d = await db();
  const rec = await reqP(d.transaction("backgrounds").objectStore("backgrounds").get(bgId));
  if (!rec) throw new Error("背景が見つかりません: " + bgId);
  return rec.blob;
}
async function blobToB64(blob) { return (await blobToDataUrl(blob)).split(",")[1]; }

async function geminiCompose(subjectBlob, bgBlob, apiKey, extra, basePrompt) {
  const body = JSON.stringify({
    contents: [{ parts: [
      { text: (basePrompt || BG_PROMPT) + (extra ? "\nAdditional instructions: " + extra : "") },
      { inline_data: { mime_type: subjectBlob.type || "image/jpeg", data: await blobToB64(subjectBlob) } },
      { inline_data: { mime_type: bgBlob.type || "image/png", data: await blobToB64(bgBlob) } }
    ] }],
    generationConfig: { imageConfig: { aspectRatio: "1:1" } }
  });
  let lastErr;
  for (let a = 0; a < 3; a++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      { method: "POST", headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" }, body });
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error("Gemini HTTP " + res.status + "（レート制限/サーバーエラー）");
      await new Promise((r) => setTimeout(r, 2000 * 2 ** a));
      continue;
    }
    if (!res.ok) throw new Error("Gemini HTTP " + res.status + ": " + (await res.text()).slice(0, 200));
    const j = await res.json();
    const part = ((j.candidates || [])[0]?.content?.parts || []).find((p) => p.inlineData?.data);
    if (!part) throw new Error("Geminiが画像を返しませんでした (finishReason: " + ((j.candidates || [])[0]?.finishReason || "?") + ")");
    return await (await fetch("data:" + (part.inlineData.mimeType || "image/png") + ";base64," + part.inlineData.data)).blob();
  }
  throw lastErr;
}

// 1画像に背景統一を適用。合成画像がそのidxに入り、元画像は末尾に退避（20枚未満の場合）
async function bgApplyOne(key, idx, bgId, extra) {
  const cfg = await getCfg();
  if (!cfg.gemini_key) throw new Error("⚙設定でGemini APIキーを入力してください");
  const recs = await getImages(key);
  const rec = recs.find((r) => r.idx === idx);
  if (!rec) throw new Error("画像がありません: " + key + "/" + idx);
  const useBg = bgId || cfg.bg_default || PRESET_BGS[0].id;
  const outBlob = await geminiCompose(rec.blob, await bgGetBlob(useBg), cfg.gemini_key, extra, cfg.bg_prompt);
  if (!rec.bg_applied && recs.length < 20) {
    const maxIdx = Math.max(...recs.map((r) => r.idx));
    await putImage({ key, idx: maxIdx + 1, blob: rec.blob, type: rec.type, src_url: rec.src_url, orig_of: idx });
  }
  await putImage({ key, idx, blob: outBlob, type: outBlob.type || "image/png", src_url: rec.src_url, bg_applied: useBg });
  const it = await getItem(key);
  if (it) {
    it.image_count = (await getImages(key)).length;
    it.img_rev = (it.img_rev || 0) + 1;
    it.bg_done = true;
    it.updated = Date.now();
    if (idx === 0) it.thumb = await makeThumb(outBlob);
    await putItem(it);
    sbOnChange(it);
  }
  return { ok: true };
}

// テキストプロンプトから新規背景をAI生成 → カスタム背景として保存
async function bgGenerate(prompt, label) {
  const cfg = await getCfg();
  if (!cfg.gemini_key) throw new Error("⚙設定でGemini APIキーを入力してください");
  const body = JSON.stringify({
    contents: [{ parts: [{ text:
      "Photorealistic empty product-photography background scene: " + prompt +
      "\nThe scene must contain a clear empty display surface in the foreground, ready for a product." +
      " No people, no text, no watermark. Square 1:1." }] }],
    generationConfig: { imageConfig: { aspectRatio: "1:1" } }
  });
  let lastErr;
  for (let a = 0; a < 3; a++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      { method: "POST", headers: { "x-goog-api-key": cfg.gemini_key, "Content-Type": "application/json" }, body });
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error("Gemini HTTP " + res.status);
      await new Promise((r) => setTimeout(r, 2000 * 2 ** a));
      continue;
    }
    if (!res.ok) throw new Error("Gemini HTTP " + res.status + ": " + (await res.text()).slice(0, 200));
    const j = await res.json();
    const part = ((j.candidates || [])[0]?.content?.parts || []).find((p) => p.inlineData?.data);
    if (!part) throw new Error("Geminiが画像を返しませんでした");
    const blob = await (await fetch("data:" + (part.inlineData.mimeType || "image/png") + ";base64," + part.inlineData.data)).blob();
    const id = "custom:" + Date.now();
    const thumb = await makeThumb(blob);
    await tx("backgrounds", "readwrite", (s) => s.put({ id, label: label || prompt.slice(0, 20), blob, thumb, prompt, created: Date.now() }));
    return { id, thumb };
  }
  throw lastErr;
}

// 取込直後の自動背景統一（設定 bg_auto_count 枚、既定1枚）
async function bgAutoProcess(key) {
  const cfg = await getCfg();
  const n = Math.min(parseInt(cfg.bg_auto_count ?? 1) || 0, 3);
  if (!cfg.gemini_key || n <= 0) return 0;
  let done = 0;
  for (let i = 0; i < n; i++) {
    try { await bgApplyOne(key, i, cfg.bg_default); done++; }
    catch (e) { console.warn("bgAutoProcess", key, i, e); break; }
  }
  return done;
}

// ---------- 取込 ----------
async function importItem(data) {
  const key = data.key;
  let saved = 0, thumb = null;
  const urls = (data.image_urls || []).slice(0, 20);
  for (let i = 0; i < urls.length; i++) {
    try {
      const r = await fetch(urls[i]);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      if (blob.size < 500) throw new Error("too small");
      await putImage({ key, idx: i, blob, type: blob.type || "image/jpeg", src_url: urls[i] });
      if (!thumb) thumb = await makeThumb(blob);
      saved++;
    } catch (e) { /* 個別失敗はスキップ */ }
  }
  const item = {
    key, source: data.source, source_url: data.url,
    title: data.title || "", detail: data.detail || "",
    price: Math.round(data.price || 0), image_urls: urls, image_count: saved,
    thumb, listed: data.listed || {}, created: Date.now(), updated: Date.now()
  };
  await putItem(item);
  sbOnChange(item);
  const bgDone = await bgAutoProcess(key).catch(() => 0);
  return { saved, total: urls.length, bgDone };
}

// ---------- BASE ----------
async function getCfg() { return (await chrome.storage.local.get("cfg")).cfg || {}; }
async function baseToken() {
  const cfg = await getCfg();
  if (!cfg.client_id || !cfg.client_secret || !cfg.refresh_token)
    throw new Error("設定でBASE認証情報を入力してください");
  const body = new URLSearchParams({ grant_type: "refresh_token",
    client_id: cfg.client_id, client_secret: cfg.client_secret, refresh_token: cfg.refresh_token });
  const j = await (await fetch(API + "/oauth/token", { method: "POST", body })).json();
  if (!j.access_token) throw new Error("BASEトークン更新失敗: " + JSON.stringify(j).slice(0, 150));
  if (j.refresh_token && j.refresh_token !== cfg.refresh_token) {
    cfg.refresh_token = j.refresh_token; await chrome.storage.local.set({ cfg });
  }
  return j.access_token;
}
async function basePost(token, path, data) {
  const r = await fetch(API + path, { method: "POST",
    headers: { Authorization: "Bearer " + token }, body: new URLSearchParams(data) });
  return r.json();
}
async function exportBase(key) {
  const it = await getItem(key);
  if (!it) throw new Error("item not found");
  const cfg = await getCfg();
  const token = await baseToken();
  // 既存identifier照合
  const existing = await (await fetch(API + "/items?limit=100", { headers: { Authorization: "Bearer " + token } })).json();
  if ((existing.items || []).some((x) => x.identifier === it.key))
    return { ok: false, error: "既にBASEに同じidentifierの商品があります: " + it.key };
  const price = Math.round((it.price * (cfg.mul_base ?? 1)) / 100) * 100;
  const title = it.title.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "");
  const detail = it.detail.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "");
  const r = await basePost(token, "/items/add",
    { title, detail, price, stock: 1, visible: 0, identifier: it.key });
  if (!r.item) return { ok: false, error: "items/add失敗: " + JSON.stringify(r).slice(0, 200) };
  const itemId = r.item.item_id;
  let imgOk = 0, imgFail = 0;
  let expUrls = it.image_urls;
  if (sbCfgOk(cfg)) {
    const n = (await getImages(key)).length;
    if (n) { await sbUploadImages(key); expUrls = Array.from({ length: Math.min(n, 20) }, (_, i) => sbImgUrl(cfg, key, i)); }
  }
  for (let i = 0; i < Math.min(expUrls.length, 20); i++) {
    let u = expUrls[i];
    let rr = await basePost(token, "/items/add_image", { item_id: itemId, image_no: i + 1, image_url: u });
    if (!rr.item && u.includes("?"))
      rr = await basePost(token, "/items/add_image", { item_id: itemId, image_no: i + 1, image_url: u.split("?")[0] });
    rr.item ? imgOk++ : imgFail++;
  }
  it.listed.base = true; await putItem(it);
  return { ok: true, item_id: itemId, imgOk, imgFail,
    admin: "https://admin.thebase.in/shop_admin/items/edit/" + itemId,
    note: imgFail ? "画像" + imgFail + "枚は元CDNから取得不可。管理画面から手動追加してください" : "" };
}
async function syncBase() {
  const token = await baseToken();
  let n = 0;
  for (let offset = 0; offset < 3000; offset += 100) {
    const j = await (await fetch(`${API}/items?limit=100&offset=${offset}`,
      { headers: { Authorization: "Bearer " + token } })).json();
    const items = j.items || [];
    for (const b of items) {
      const key = b.identifier || "base-" + b.item_id;
      if (await getItem(key)) continue; // 取込済みはスキップ
      const urls = [];
      for (let i = 1; i <= 20; i++) if (b["img" + i + "_origin"]) urls.push(b["img" + i + "_origin"]);
      await importItem({ key, source: "base", url: "https://admin.thebase.in/shop_admin/items/edit/" + b.item_id,
        title: b.title, detail: b.detail || "", price: b.price, image_urls: urls,
        listed: { base: true } });
      n++;
    }
    if (items.length < 100) break;
  }
  return n;
}

// ---------- 一括取込キュー ----------
async function bulkGet() { return (await chrome.storage.local.get("bulk")).bulk; }
async function bulkSet(b) { return b ? chrome.storage.local.set({ bulk: b }) : chrome.storage.local.remove("bulk"); }

async function bulkStart(urls, tabId) {
  await bulkSet({ urls, idx: 0, tabId, done: 0, fail: 0, started: Date.now() });
  await bulkNext();
  return urls.length;
}
async function bulkNext() {
  const b = await bulkGet();
  if (!b) return;
  if (b.idx >= b.urls.length) {
    await bulkSet(null);
    await chrome.storage.local.set({ bulk_result:
      { done: b.done, fail: b.fail, total: b.urls.length, at: Date.now() } });
    try { chrome.tabs.update(b.tabId, { url: chrome.runtime.getURL("dashboard.html") }); } catch (e) {}
    return;
  }
  const url = b.urls[b.idx];
  b.idx++;
  await bulkSet(b);
  await chrome.storage.local.set({ pending_import: { url, created: Date.now() } });
  setTimeout(() => { try { chrome.tabs.update(b.tabId, { url }); } catch (e) {} }, 1200);
}
async function bulkStep(success, senderTabId) {
  const b = await bulkGet();
  if (!b || (senderTabId && b.tabId !== senderTabId)) return false;
  success ? b.done++ : b.fail++;
  await bulkSet(b);
  await bulkNext();
  return true;
}


// ---------- Supabaseクラウド同期 ----------
function sbCfgOk(cfg) { return !!(cfg.sb_url && cfg.sb_key); }
function sbH(cfg, extra) { return Object.assign({ apikey: cfg.sb_key, Authorization: "Bearer " + cfg.sb_key }, extra || {}); }
function sbImgUrl(cfg, key, idx) { return cfg.sb_url + "/storage/v1/object/public/images/" + encodeURIComponent(key) + "/" + idx + ".jpg"; }

async function sbPushItem(it) {
  const cfg = await getCfg(); if (!sbCfgOk(cfg)) return;
  const data = Object.assign({}, it); delete data.thumb;
  await fetch(cfg.sb_url + "/rest/v1/items?on_conflict=key", { method: "POST",
    headers: sbH(cfg, { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" }),
    body: JSON.stringify([{ key: it.key, data, updated: it.updated || it.created || Date.now() }]) });
}
async function sbUploadImages(key) {
  const cfg = await getCfg(); if (!sbCfgOk(cfg)) return 0;
  const recs = await getImages(key); let n = 0;
  for (const r of recs) {
    try {
      const res = await fetch(cfg.sb_url + "/storage/v1/object/images/" + encodeURIComponent(key) + "/" + r.idx + ".jpg",
        { method: "POST", headers: sbH(cfg, { "Content-Type": r.type || "image/jpeg", "x-upsert": "true" }), body: r.blob });
      if (res.ok) n++;
    } catch (e) {}
  }
  return n;
}
async function sbDeleteRemote(key) {
  const cfg = await getCfg(); if (!sbCfgOk(cfg)) return;
  try { await fetch(cfg.sb_url + "/rest/v1/items?key=eq." + encodeURIComponent(key), { method: "DELETE", headers: sbH(cfg) }); } catch (e) {}
  for (let i = 0; i < 20; i++)
    fetch(cfg.sb_url + "/storage/v1/object/images/" + encodeURIComponent(key) + "/" + i + ".jpg",
      { method: "DELETE", headers: sbH(cfg) }).catch(() => {});
}
function sbOnChange(it) { (async () => { try { await sbPushItem(it); await sbUploadImages(it.key); } catch (e) {} })(); }

async function sbSync() {
  const cfg = await getCfg(); if (!sbCfgOk(cfg)) return { ok: false, error: "Supabase未設定（⚙設定にURLとanonキーを入力）" };
  let rows;
  try {
    rows = await (await fetch(cfg.sb_url + "/rest/v1/items?select=key,data,updated", { headers: sbH(cfg) })).json();
  } catch (e) { return { ok: false, error: "接続失敗: " + e }; }
  if (!Array.isArray(rows)) return { ok: false, error: "取得失敗: " + JSON.stringify(rows).slice(0, 150) };
  let pulled = 0, pushed = 0;
  const remote = {};
  for (const row of rows) {
    remote[row.key] = row.updated || 0;
    const loc = await getItem(row.key);
    if (!loc || (row.updated || 0) > (loc.updated || loc.created || 0)) {
      // 画像世代(img_rev)が変わっていたらローカル画像を破棄して再取得（背景統一の伝播）
      const imgRevChanged = !!loc && (row.data.img_rev || 0) !== (loc.img_rev || 0);
      const it = Object.assign({}, loc || {}, row.data, { updated: row.updated });
      await putItem(it); pulled++;
      if (imgRevChanged) {
        const d = await db();
        await reqP(d.transaction("images", "readwrite").objectStore("images")
          .delete(IDBKeyRange.bound([row.key, 0], [row.key, 99])));
      }
      const have = (await getImages(row.key)).length;
      const want = row.data.image_count || 0;
      const rev = row.data.img_rev || 0;
      for (let i = have; i < want; i++) {
        try {
          const r = await fetch(sbImgUrl(cfg, row.key, i) + "?r=" + rev);
          if (!r.ok) break;
          const blob = await r.blob();
          if (blob.size < 500) break;
          await putImage({ key: row.key, idx: i, blob, type: blob.type || "image/jpeg", src_url: sbImgUrl(cfg, row.key, i) });
        } catch (e) { break; }
      }
      const it2 = await getItem(row.key);
      if (it2 && (!it2.thumb || imgRevChanged)) {
        const im = await getImages(row.key);
        if (im[0]) { it2.thumb = await makeThumb(im[0].blob); await putItem(it2); }
      }
    }
  }
  for (const it of await allItems()) {
    if ((it.updated || it.created || 1) > (remote[it.key] || 0)) {
      try { await sbPushItem(it); await sbUploadImages(it.key); pushed++; } catch (e) {}
    }
  }
  await chrome.storage.local.set({ sb_last: { at: Date.now(), pulled, pushed } });
  return { ok: true, pulled, pushed };
}
try {
  chrome.alarms.create("sbsync", { periodInMinutes: 2 });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === "sbsync") sbSync(); });
} catch (e) {}

// ---------- messages ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg.type) {
        case "import_item": {
          const res = await importItem(msg.data);
          sendResponse({ ok: true, ...res });
          bulkStep(true, sender.tab && sender.tab.id);
          break;
        }
        case "bulk_start":
          sendResponse({ ok: true, count: await bulkStart(msg.urls, sender.tab.id) }); break;
        case "bulk_item_failed":
          sendResponse({ ok: await bulkStep(false, sender.tab && sender.tab.id) }); break;
        case "bulk_status": {
          const b = await bulkGet();
          const { bulk_result } = await chrome.storage.local.get("bulk_result");
          sendResponse({ ok: true, bulk: b || null, result: bulk_result || null }); break;
        }
        case "list_items": {
          const items = await allItems();
          items.sort((a, b) => b.created - a.created);
          sendResponse({ ok: true, items: items.map(({ thumb, key, source, title, price, image_count, listed, created, source_url, bg_done }) =>
            ({ thumb, key, source, title, price, image_count, listed, created, source_url, bg_done })) });
          break;
        }
        case "get_item": sendResponse({ ok: true, item: await getItem(msg.key) }); break;
        case "update_item": {
          const it = await getItem(msg.key); Object.assign(it, msg.patch, { updated: Date.now() });
          await putItem(it); sbOnChange(it); sendResponse({ ok: true }); break;
        }
        case "delete_item": await delItem(msg.key); sbDeleteRemote(msg.key); sendResponse({ ok: true }); break;
        case "sb_sync": sendResponse(await sbSync()); break;
        case "get_images": {
          const recs = await getImages(msg.key);
          const images = [];
          for (const r of recs) images.push({ ok: true, idx: r.idx, dataUrl: await blobToDataUrl(r.blob), type: r.type, bg_applied: r.bg_applied || null, orig_of: r.orig_of ?? null });
          sendResponse({ ok: true, images });
          break;
        }
        case "bg_list": {
          const d = await db();
          const customs = await reqP(d.transaction("backgrounds").objectStore("backgrounds").getAll());
          const backgrounds = PRESET_BGS.map((p) => ({ id: p.id, label: p.label, url: chrome.runtime.getURL(p.file) }));
          for (const c of customs.sort((a, b) => (a.created || 0) - (b.created || 0)))
            backgrounds.push({ id: c.id, label: c.label, url: c.thumb || await blobToDataUrl(c.blob), custom: true });
          sendResponse({ ok: true, backgrounds });
          break;
        }
        case "bg_add": {
          const blob = await (await fetch(msg.dataUrl)).blob();
          const id = "custom:" + Date.now();
          const thumb = await makeThumb(blob);
          await tx("backgrounds", "readwrite", (s) => s.put({ id, label: msg.label || "カスタム背景", blob, thumb, created: Date.now() }));
          sendResponse({ ok: true, id });
          break;
        }
        case "bg_generate": sendResponse({ ok: true, ...(await bgGenerate(msg.prompt, msg.label)) }); break;
        case "bg_del": {
          await tx("backgrounds", "readwrite", (s) => s.delete(msg.id));
          sendResponse({ ok: true });
          break;
        }
        case "bg_apply_one": sendResponse(await bgApplyOne(msg.key, msg.idx, msg.bgId, msg.extra)); break;
        case "bg_default_prompt": sendResponse({ ok: true, prompt: BG_PROMPT }); break;
        case "download_images": {
          const recs = await getImages(msg.key);
          let n = 0;
          for (const r of recs) {
            const ext = (r.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
            await chrome.downloads.download({ url: await blobToDataUrl(r.blob),
              filename: `crosslist/${msg.key}/${String(r.idx + 1).padStart(2, "0")}.${ext}` });
            n++;
          }
          sendResponse({ ok: true, count: n });
          break;
        }
        case "export_base": sendResponse(await exportBase(msg.key)); break;
        case "sync_base": sendResponse({ ok: true, count: await syncBase() }); break;
        case "set_listed": {
          const it = await getItem(msg.key);
          it.listed[msg.platform] = msg.val; it.updated = Date.now(); await putItem(it);
          sbOnChange(it); sendResponse({ ok: true }); break;
        }
        default: sendResponse({ ok: false, error: "unknown: " + msg.type });
      }
    } catch (e) { sendResponse({ ok: false, error: String(e) }); }
  })();
  return true;
});
