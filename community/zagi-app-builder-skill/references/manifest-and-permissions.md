# Manifest & Quyền (`zagi-plugin.json`)

> Quy tắc kiểm duyệt thực tế trong `src/services/plugins/manifest.ts` của Zagi 4.

## 1. Các trường bắt buộc

- `id`: chữ thường, reverse-DNS tối thiểu 2 đoạn (`^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$`).
  - **Đoạn cuối (`shortName`) cấm trùng:** `trigger`, `action`, `logic`, `output`, `data`, `ai`, `notify`, `sheets`, `payment`, `integration`, `crm`, `erp`, `zalo`, `fb`, `facebook`, `tg`, `tgbot`, `telegram`, `workflow`, `api`, `plugin`, `plugins`, `system`, `deplao`, `sapo`, `pancake`, `nhanh`, `kiotviet`, `haravan`, `casso`, `sepay`, `viettelpost`, `jt`.
- `name`: tên hiển thị của ứng dụng.
- `version`: Semver (`1.0.0`). Tag GitHub Release phải có tiền tố `v` (`v1.0.0`).
- `apiVersion`: luôn là `1`.
- `minZagiVersion`: `"4.0.0"`.
- `runtime`: `"web"` (chỉ iframe), `"local"` (có Node.js worker), hoặc `"remote"` (server ngoài).

## 2. Danh sách `permissions` thường dùng

| Nhóm | Quyền | Dùng khi |
|---|---|---|
| Giao diện | `ui:pages`, `ui:chat-panel`, `ui:composer`, `ui:microphone` | Trang riêng, panel cạnh chat, nút composer, mic |
| Lưu trữ & nền | `storage`, `schedules`, `network`, `system:programs` | `zagi.storage`/`secrets`, cron, `http.fetch`, chạy CLI cục bộ |
| Sự kiện | `events:subscribe`, `events:emit` | Bắt buộc có `events:subscribe` khi gọi `ctx.zagi.events.on(...)` |
| Mở rộng sâu | `workflow:nodes`, `ai:provide`, `cloudflare:workers` | Đăng ký node/trigger Workflow, AI Provider cục bộ, D1/Workers |
| Phạm vi Zagi API | `accounts:read`, `chat:read`, `chat:send`, `chat:manage`, `media:read`, `crm:read`, `crm:write`, `erp:read`, `erp:write` | Gọi `ctx.zagi.call('<operationId>', params)` |

**Cấm tuyệt đối:** `admin`, `plugins:manage`, `employees:manage`, `settings:write`.

## 3. Quy tắc `contributes`

- **`workflowNodes`**: cần quyền `workflow:nodes`, `runtime` là `local` hoặc `remote`.
  - `type`: bắt buộc bắt đầu bằng `<shortName>.` và **không** chứa `.trigger.`.
  - `outputs`: mảng tối đa 50 phần tử `{ name, label }`; `name` chỉ gồm chữ, số, `_`.
- **`triggers`**: `type` phải có dạng `<shortName>.trigger.<ten>`.
- **`routes`**: mảng `{ method, path, scope }`.
  - `method`: `GET | POST | PUT | PATCH | DELETE`.
  - `path`: bắt đầu bằng `/`, không chứa `..`.
  - `scope`: scope API hợp lệ hoặc `"any"`.
  - Tự động mount tại `/api/v1/plugins/<pluginId><path>`.
- **`settings.schema`**:
  - `"x-secret": true` cho API key / token.
  - `"x-template": true` cho trường hỗ trợ biểu thức `{{ $node.* }}` / `{{ $trigger.* }}`.
  - `"x-widget": "account" | "thread" | "label" | "assistant"` để dùng bộ chọn sẵn của Zagi.
