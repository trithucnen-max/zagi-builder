---
name: zagi-app-builder
description: Tạo, kiểm tra, đóng gói và xuất bản ứng dụng (Plugin / Mini-App) chuẩn Zagi 4 (zagi-plugin.json, iframe SDK, theme --dp-*, local backend bất đồng bộ, Workflow nodes kèm outputs, Public REST routes, tích hợp ERP/CRM/Chat, ẩn/hiện tự động khi bật/tắt plugin). Dùng khi tạo plugin Zagi 4 mới, nâng cấp plugin cũ, thêm panel cạnh khung chat, tạo node Workflow, mở REST API cho n8n/MCP hoặc đăng lên Kho ứng dụng cộng đồng Zagi.
version: 2.0.0
---

# Zagi 4 App Builder Skill (`v2.0.0`)

Quy chuẩn chính xác theo mã nguồn **Zagi 4** để AI Agent thiết kế, lập trình, kiểm thử và xuất bản plugin tương thích 100% ngay từ lần đầu — không vấp lỗi CSP, sandbox, theme tối, timeout 30s hay giới hạn 5 MB.

---

## 1. Tài liệu tham chiếu theo chủ đề

Đọc đúng file cần dùng trước khi viết code:
- **Manifest & quyền:** [references/manifest-and-permissions.md](./references/manifest-and-permissions.md)
- **Giao diện iframe, CSP, theme sáng/tối & modal:** [references/iframe-ui-and-theme.md](./references/iframe-ui-and-theme.md)
- **Backend Node.js, async job, `http.fetch`, bảo mật file:** [references/backend-runtime-patterns.md](./references/backend-runtime-patterns.md)
- **Tích hợp Workflow, REST API, ERP/CRM/Chat & ẩn/hiện UI:** [references/cross-module-integration.md](./references/cross-module-integration.md)
- **Kiểm thử tự động, đóng gói `.zip` & đăng Kho ứng dụng:** [references/testing-and-publishing.md](./references/testing-and-publishing.md)

---

## 2. Cấu trúc thư mục chuẩn

```text
my-zagi-app/
├── zagi-plugin.json   # BẮT BUỘC ở root của repo & root của file .zip
├── package.json       # scripts: test ("node --test test/*.test.js"), pack
├── icon.svg           # Icon vuông hiển thị trên Kho ứng dụng
├── ui/
│   ├── shared.js      # Helper dùng chung: copySafe, escapeHtml, renderMarkdownSafe
│   ├── page.html      # Trang riêng (nếu có ui:pages)
│   ├── page.js        # JS ngoài — CẤM inline <script>
│   ├── chat-panel.html
│   └── chat-panel.js
├── backend/
│   └── index.js       # exports: { activate, commands, nodes, routes }
├── test/
│   └── plugin.test.js # Contract test: manifest, commands, nodes, routes, guards
└── scripts/
    └── pack.mjs       # Đóng gói .zip sạch (bỏ dist/, .data/, .git/, test/)
```

---

## 3. Ba nguyên tắc bắt buộc

1. **Không cài = Không hiện (Zero-Leak Host Integration):** mọi nút, cột thông số, badge hoặc panel gắn vào UI lõi Zagi phải đi qua hook `use<PluginName>.ts` kiểm tra `p.id === PLUGIN_ID && (p.status === 'enabled' || p.enabled === true)`. Khi tắt hoặc gỡ plugin, giao diện lõi không hiện bất kỳ thành phần thừa nào và không phát sinh lỗi console.
2. **1 dữ liệu — dùng được khắp nơi:** mọi tính năng sinh dữ liệu mới nên mở đồng bộ qua:
   - UI plugin (`ui/page.html`, `ui/chat-panel.html`),
   - **Workflow nodes** (`contributes.workflowNodes` kèm `outputs[]` để nối biến `{{ $node.* }}`),
   - **Public REST API** (`contributes.routes` tại `/api/v1/plugins/<pluginId>/*` cho n8n/Zapier/MCP),
   - Phân hệ lõi Zagi (ERP Task HTML `ReactQuill` + Unix ms `due_date`, CRM Note, xoá đồng bộ 2 chiều).
3. **An toàn & tương thích sandbox:** không dùng inline `<script>`, không dùng `window.confirm/alert/prompt`, không gọi thẳng `navigator.clipboard.writeText`, không dùng `spawnSync` cho tác vụ có thể chạy quá 30 giây, và không dùng `ctx.zagi.http.fetch` cho file nhị phân > 5 MB.

---

## 4. Quy trình 6 bước khi xây dựng Plugin

1. **Chốt phạm vi (hỏi nếu mô tả chưa rõ):** plugin chạy ở đâu (Trang riêng / Panel chat / Workflow / REST API / AI Provider), có chạm dữ liệu CRM/ERP/Chat không, `id` reverse-DNS mong muốn.
2. **Khai báo `zagi-plugin.json`:** chỉ xin đúng quyền tối thiểu (nhớ `events:subscribe` nếu gọi `ctx.zagi.events.on`, `workflow:nodes` nếu có `workflowNodes`/`triggers`, `erp:read`/`erp:write` nếu thao tác Task ERP).
3. **Viết backend (`backend/index.js`):** tách logic thuần sang `helpers.js`, dùng `createWriteQueue()` cho thao tác đọc/ghi `storage`, dùng `isPathInsideDir()` cho mọi lệnh đọc/xoá file, dùng async `spawn()` + job nền cho tác vụ AI/CLI dài.
4. **Viết giao diện (`ui/`):** nhúng `<script src="/__zagi/sdk.js"></script>`, dùng callback `window.zagi.ready(() => ...)`, dùng đúng biến theme `--dp-surface`, `--dp-surface-2`, `--dp-text`, `--dp-text-muted`, `--dp-border`, `--dp-accent`.
5. **Viết & chạy test:** `npm test` phải kiểm tra toàn bộ contract của `zagi-plugin.json`, `commands`, `nodes`, `routes` và đường dẫn bảo mật.
6. **Đóng gói & phát hành:** chạy `node scripts/pack.mjs`, tạo GitHub Release tag `vX.Y.Z` đính kèm `.zip`, và thêm entry vào `catalog.json` tại `https://github.com/trithucnen-max/zagi-apps`.

---

## 5. Checklist bắt buộc trước khi xuất bản

- [ ] `zagi-plugin.json` đúng tên, `apiVersion: 1`, `id` reverse-DNS, `shortName` không trùng tên hệ thống.
- [ ] Không có inline `<script>` trong HTML; mọi JS nằm ở file `.js` ngoài.
- [ ] Dùng `window.zagi.ready(() => ...)` (callback), không dùng `.then()`.
- [ ] Không có `window.confirm` / `window.alert` / `window.prompt`; dùng modal HTML trong trang.
- [ ] Mọi nút Copy đi qua `copySafe()` (`execCommand` + backend native clipboard fallback).
- [ ] Giao diện đọc rõ ở **cả chế độ Sáng lẫn Tối** (dùng đúng token `pluginTheme.ts`).
- [ ] Mọi `workflowNodes[].outputs` khớp đúng field object hàm `nodes[type]` trả về.
- [ ] Mọi `contributes.routes` có hàm tương ứng ở `module.exports.routes["METHOD /path"]`.
- [ ] Mọi regex tiếng Việt có dấu dùng Unicode boundary `[^\p{L}\p{N}]` + cờ `/gu` (không dùng `\b`).
- [ ] File binary đi kèm (nếu có) được tự `fs.chmodSync(bin, 0o755)` sau khi giải nén `.zip`.
