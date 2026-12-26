---
name: zagi-app-builder
description: Tạo, kiểm tra, đóng gói và đăng ứng dụng (Plugin / Mini-App) cho Kho ứng dụng Zagi 4 (deplao-plugin.json, UI iframe SDK, local backend, Workflow nodes, AI provider, Cloudflare Workers). Dùng khi người dùng muốn tạo plugin Zagi 4, viết mini-app chạy trong Zagi, thêm panel cạnh khung chat, tạo node workflow mới, hoặc đăng app lên Kho ứng dụng cộng đồng Zagi.
version: 1.0.0
---

# Zagi 4 App Builder Skill (`zagi-app-builder`)

Kỹ năng chuẩn giúp AI Agent (Antigravity, Claude Code, Cursor) thiết kế, lập trình, kiểm tra hợp lệ và đóng gói ứng dụng chạy bên trong **Zagi 4** từ mô tả tự nhiên của người dùng.

---

## 1. Cấu trúc tối thiểu của một Zagi 4 Plugin

```text
my-zagi-app/
├── deplao-plugin.json   # BẮT BUỘC ở thư mục gốc (tên tệp phải là deplao-plugin.json)
├── ui/
│   ├── page.html        # Trang riêng (nếu khai báo ui:pages)
│   └── chat-panel.html  # Panel cạnh khung chat (nếu khai báo ui:chat-panel)
├── backend/
│   └── index.js         # Backend Node.js cục bộ (nếu runtime = "local")
└── scripts/
    └── pack.mjs         # Đóng gói .zip cho GitHub Release
```

> **Bộ mẫu tham khảo chuẩn:** `community/zagi-plugin-starter/` trong repo Zagi 4.

---

## 2. Quy chuẩn tệp `deplao-plugin.json` (BẮT BUỘC tuân thủ)

1. **`id`**: Reverse-DNS chữ thường, tối thiểu 2 đoạn (`^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$`), ví dụ: `io.github.<username>.<shortName>` hoặc `vn.<company>.<shortName>`.
   - **Cấm trùng tên hệ thống ở đoạn cuối (`shortName`):** `trigger`, `action`, `logic`, `output`, `data`, `ai`, `notify`, `sheets`, `payment`, `integration`, `crm`, `erp`, `zalo`, `fb`, `facebook`, `tg`, `tgbot`, `telegram`, `workflow`, `api`, `plugin`, `plugins`, `system`, `deplao`, `sapo`, `pancake`, `nhanh`, `kiotviet`, `haravan`, `casso`, `sepay`, `viettelpost`, `jt`.
2. **`apiVersion`**: luôn là `1`.
3. **`runtime`**:
   - `"web"`: chỉ có giao diện HTML/CSS/JS trong iframe.
   - `"local"`: có thêm backend Node.js chạy trong worker cô lập (cần `backend.entry`).
   - `"remote"`: kết nối server ngoài (cần `remote.baseUrl`).
4. **Quyền (`permissions`) — chỉ xin đúng quyền cần dùng:**
   - Giao diện: `ui:pages`, `ui:chat-panel`, `ui:composer`, `ui:microphone`
   - Dữ liệu & nền: `storage`, `schedules`, `network`, `events:emit`
   - Mở rộng sâu: `workflow:nodes`, `ai:provide`, `cloudflare:workers`, `system:programs`
   - Phạm vi API Zagi: `accounts:read`, `chat:read`, `chat:send`, `chat:manage`, `crm:read`, `crm:write`, `media:read`, `erp:read`, `erp:write`...
   - **Cấm tuyệt đối:** `admin`, `plugins:manage`, `employees:manage`, `settings:write`.
5. **Quy tắc tiền tố Workflow node / trigger:**
   - Nếu `id` là `io.github.user.spa` → `shortName` là `spa` → mọi `workflowNodes[].type` và `triggers[].type` **phải bắt đầu bằng `spa.`** (VD `spa.bookAppointment`).
6. **Cài đặt & bí mật (`contributes.settings.schema`):**
   - Dùng `"x-secret": true` cho API key / mã bản quyền (Zagi tự mã hoá, không hiển thị lại).
   - Dùng `"x-template": true` cho ô nhận biến Workflow `{{ $trigger... }}`.
   - Dùng `"x-widget": "account" | "thread" | "label" | "assistant"` để dùng bộ chọn sẵn của Zagi.

---

## 3. Lập trình Giao diện (UI iframe SDK)

- **Không cần cài npm package** cho UI thuần: chỉ cần thêm `<script src="/__deplao/sdk.js"></script>` vào `<head>`.
- **Đồng bộ theme Sáng/Tối & cỡ chữ:**
  ```css
  html { font-size: var(--dp-font-size, 15px); }
  body { background: var(--dp-bg, #fff); color: var(--dp-fg, #111); }
  ```
- **Gọi lệnh backend & nhận ngữ cảnh chat đang mở:**
  ```js
  window.deplao.ready().then(async () => {
    const res = await window.deplao.backend.call('myCommand', { foo: 'bar' });
    // Trong chatPanel: lắng nghe khi người dùng đổi hội thoại
    window.deplao.ui.onContext((ctx) => {
      console.log(ctx.accountId, ctx.threadId, ctx.threadName);
    });
  });
  ```

---

## 4. Lập trình Backend cục bộ (`backend/index.js`)

```js
module.exports = {
  async activate({ deplao, settings }) {
    // Khởi tạo khi plugin bật
  },
  commands: {
    async myCommand(params, { deplao, settings }) {
      const saved = await deplao.storage.get('key');
      await deplao.ui.notify({ title: 'Thành công', body: 'Đã xử lý xong', level: 'info' });
      return { ok: true, saved };
    },
  },
  nodes: {
    'myshort.doWork': async (cfg, run, { deplao }) => {
      return { result: 'done' };
    },
  },
};
```

Các tiện ích sẵn có trên `ctx.deplao`:
- `storage.get/set/delete/list` (quyền `storage`)
- `secrets.get/set/delete` (mã hoá cục bộ, quyền `storage`)
- `ui.notify({ title, body, level })` (tối đa 1 lần / 5 giây)
- `http.fetch(url, init)` (quyền `network`)
- `cloudflare.status / d1 / workers` (quyền `cloudflare:workers`)
- `chat.*`, `crm.*`, `erp.*` (theo đúng API scopes đã duyệt)

---

## 5. Quy trình làm việc cho AI Agent khi người dùng nhờ tạo Plugin

1. **Hỏi rõ 3 ý trước khi viết code** (nếu người dùng mô tả ngắn):
   - Ứng dụng xuất hiện ở đâu? (*Trang riêng / Panel cạnh chat / Node Workflow / Nguồn AI*)
   - Có cần gọi API ngoài hay lưu dữ liệu cục bộ?
   - Tên & tiền tố `id` mong muốn (VD `io.github.<user>.<tenapp>`).
2. **Sinh đủ cấu trúc file** theo mục 1 & 2, đảm bảo `deplao-plugin.json` không vi phạm bất kỳ quy tắc tên/quyền nào.
3. **Hướng dẫn người dùng test ngay** trong Zagi 4:
   - Mở **Ứng dụng, API & Webhook → Phát triển ứng dụng** → chọn thư mục plugin.
4. **Đóng gói phát hành lên Kho ứng dụng Zagi:**
   - Chạy `node scripts/pack.mjs` để tạo `.zip` (có `deplao-plugin.json` ngay ở root của file zip).
   - Tạo GitHub Release (tag Semver như `v1.0.0`) và đính kèm `.zip`.
   - Mở Pull Request thêm entry vào `catalog.json` tại `https://github.com/trithucnen-max/zagi-apps`.
