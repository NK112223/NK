// トースト・待機ユーティリティ（取込/入力の両方で使用）
function clhToast(msg, ok = true, ms = 12000) {
  const d = document.createElement("div");
  d.textContent = msg;
  d.style.cssText = `position:fixed;top:16px;right:16px;z-index:2147483647;max-width:380px;
    background:${ok ? "#0f9d8f" : "#dc2626"};color:#fff;padding:12px 16px;border-radius:10px;
    font-size:13px;line-height:1.5;box-shadow:0 4px 14px rgba(0,0,0,.3);white-space:pre-wrap;
    font-family:sans-serif`;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function clhWait(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function clhWaitFor(fn, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = fn();
    if (v) return v;
    await clhWait(500);
  }
  return null;
}
