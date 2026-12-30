# Giao diện Iframe, CSP, Theme & Modal

> Các ràng buộc thực tế của `PluginProtocol.ts`, `PluginFrame.tsx`, `webSdk.ts` và `pluginTheme.ts`.

## 1. CSP & Sandbox bắt buộc

- **CSP `script-src 'self'`:** mọi `<script>` inline trong HTML đều bị chặn. Luôn tách JS ra file ngoài (`<script src="page.js" defer></script>`).
- **Không có `allow-modals`:** `window.confirm()`, `window.alert()`, `window.prompt()` luôn bị chặn im lặng (trả về `false`/`undefined`). Bắt buộc dùng **modal HTML ngay trong trang** (xem mẫu `showConfirmDialog` bên dưới).
- **Clipboard bị chặn:** `navigator.clipboard.writeText()` bị từ chối trong iframe sandbox. Dùng `copySafe()` fallback qua `document.execCommand('copy')` + lệnh backend `copyText` (`pbcopy` / `clip` / `xclip`).

## 2. Token Theme Sáng / Tối chính xác (`pluginTheme.ts`)

Chỉ dùng đúng bộ biến `--dp-*` sau đây (tuyệt đối không dùng tên sai `--dp-card`, `--dp-fg`, `--dp-muted`):

```css
:root {
  --bg: var(--dp-bg, #f8fafc);
  --card: var(--dp-surface, #ffffff);
  --surface-2: var(--dp-surface-2, #f1f5f9);
  --fg: var(--dp-text, #0f172a);
  --muted: var(--dp-text-muted, #64748b);
  --border: var(--dp-border, #e2e8f0);
  --accent: var(--dp-accent, #2563eb);
  --accent-text: var(--dp-accent-text, #ffffff);
  --accent-soft: var(--dp-accent-soft, rgba(37, 99, 235, 0.08));
  --ok: var(--dp-success, #16a34a);
  --ok-soft: var(--dp-success-soft, rgba(22, 163, 74, 0.1));
  --warn: var(--dp-warning, #d97706);
  --warn-soft: var(--dp-warning-soft, rgba(217, 119, 6, 0.1));
  --danger: var(--dp-danger, #dc2626);
  --danger-soft: var(--dp-danger-soft, rgba(220, 38, 38, 0.1));
}
html { font-size: var(--dp-font-size, 14px); }
body { background: var(--bg); color: var(--fg); font-family: var(--dp-font, -apple-system, sans-serif); }
```

## 3. Khởi tạo SDK (dùng Callback, không dùng `.then()`)

```js
window.zagi.ready(() => {
  // Đúng: ready nhận callback
  if (window.zagi.ui && window.zagi.ui.onContext) {
    window.zagi.ui.onContext((ctx) => {
      // ctx.accountId, ctx.threadId, ctx.threadName
    });
  }
  window.zagi.backend.call('status').then(renderStatus);
});
```

## 4. Mẫu helper `copySafe()` & `showConfirmDialog()`

```js
async function copySafe(text) {
  const str = String(text || '');
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(str); return true; }
  } catch { /* fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = str; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) return true;
  } catch { /* fallback */ }
  await window.zagi.backend.call('copyText', { text: str });
  return true;
}

function showConfirmDialog(message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirmModal');
    document.getElementById('confirmMessage').textContent = message;
    modal.classList.add('open');
    const done = (ans) => { modal.classList.remove('open'); resolve(ans); };
    document.getElementById('confirmOkBtn').onclick = () => done(true);
    document.getElementById('confirmCancelBtn').onclick = () => done(false);
    modal.onclick = (e) => { if (e.target === modal) done(false); };
  });
}
```

## 5. Phát file media cục bộ trong iframe

Không trỏ `<audio src="/Users/...">` trực tiếp. Tạo command backend `readAudioDataUrl` kiểm tra `isPathInsideDir(filePath, mediaRoot)`, giới hạn dung lượng (≤ 25 MB) và trả về `data:<mime>;base64,...`.
