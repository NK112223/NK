// 出品フォーム自動入力 共通部品
async function clhGetPending(platform) {
  const { pending } = await chrome.storage.local.get("pending");
  if (!pending || pending.platform !== platform) return null;
  if (Date.now() - pending.created > 10 * 60 * 1000) return null;
  return pending;
}
async function clhClearPending() { await chrome.storage.local.remove("pending"); }

function clhSetValue(el, value) {
  if (!el) return false;
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value); else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function clhFindField(selectorList, textHints, tag) {
  for (const sel of selectorList) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  for (const el of document.querySelectorAll(tag || "input, textarea")) {
    const hay = (el.placeholder || "") + (el.name || "") + (el.getAttribute("aria-label") || "");
    if (textHints.some((h) => hay.includes(h))) return el;
    const lab = el.labels && el.labels[0] ? el.labels[0].textContent : "";
    if (textHints.some((h) => lab.includes(h))) return el;
  }
  return null;
}

async function clhInjectImages(key, fileInput, max = 20) {
  if (!fileInput) return 0;
  const r = await chrome.runtime.sendMessage({ type: "get_images", key });
  if (!r.ok) return 0;
  const dt = new DataTransfer();
  r.images.slice(0, max).forEach((d, i) => {
    if (!d.ok) return;
    const bin = atob(d.dataUrl.split(",")[1]);
    const arr = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) arr[j] = bin.charCodeAt(j);
    const ext = (d.type.split("/")[1] || "jpeg").replace("jpeg", "jpg");
    dt.items.add(new File([arr], `photo_${String(i + 1).padStart(2, "0")}.${ext}`, { type: d.type }));
  });
  if (!dt.files.length) return 0;
  fileInput.files = dt.files;
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  return dt.files.length;
}

async function clhMarkListed(key, platform) {
  await chrome.runtime.sendMessage({ type: "set_listed", key, platform, val: true });
}
