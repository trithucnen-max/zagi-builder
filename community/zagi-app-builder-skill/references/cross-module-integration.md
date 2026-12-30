# Tích hợp liên phân hệ (Workflow, REST API, ERP, CRM, Chat)

## 1. Nguyên tắc "Không cài = Không hiện" trên UI lõi Zagi

Mọi tích hợp vào giao diện lõi Zagi (ví dụ `CallAnalyticsTab`, `CallRecordingRow`, menu CRM/ERP) phải đi qua một hook riêng tại `src/ui/hooks/plugins/use<PluginName>.ts`:

```ts
export function useMyPlugin() {
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    let alive = true;
    (ipc.plugins as any)?.list?.().then((res: any) => {
      if (!alive) return;
      const list = res?.plugins || (Array.isArray(res) ? res : []);
      setInstalled(Boolean(list.find((p: any) => p.id === PLUGIN_ID && (p.status === 'enabled' || p.enabled === true))));
    }).catch(() => alive && setInstalled(false));
    return () => { alive = false; };
  }, []);
  // ...
  return { installed, ... };
}
```

- Khi `installed === false`: **ẩn toàn bộ nút bấm, cột thông số, badge và panel con**.

## 2. Kết nối **Workflow** (`nodes` + `outputs`)

Mỗi hành động xử lý dữ liệu nên xuất thành 1 node riêng trong `zagi-plugin.json` và `backend/index.js`:

```js
module.exports = {
  nodes: {
    'myshort.doWork': async (cfg, _run, ctx) => {
      // Mọi key trả về phải khớp tên đã khai báo trong contributes.workflowNodes[].outputs
      return { ok: true, text: '...', dueDateMs: 1767225600000 };
    },
  },
};
```

## 3. Kết nối **Public REST API** (`routes` → n8n / Zapier / MCP)

Khai báo `contributes.routes` trong `zagi-plugin.json` và export `routes` trong `backend/index.js`:

```js
const routes = {
  'GET /status': async (_req, ctx) => commands.status({}, ctx),
  'POST /run': async (req, ctx) => commands.run(req.body || {}, ctx),
};
module.exports = { activate, commands, nodes, routes };
```

Tất cả route tự động mount tại `/api/v1/plugins/<pluginId><path>`, kế thừa xác thực API key (`zgk_*`), phân quyền scope và giới hạn body 1 MB của Zagi.

## 4. Hợp đồng dữ liệu phân hệ Zagi

- **ERP Task (`createErpTask`):**
  - `priority`: bắt buộc một trong `low | normal | high | urgent` (không dùng `medium`).
  - `due_date`: **Unix timestamp (mili-giây)** (ví dụ `1767225600000`).
  - `description`: trình soạn thảo **ReactQuill (HTML)** — xuất `<h3>`, `<blockquote>`, `<ul><li>`, `<a href="file://...">`, `<span style="background-color:...;color:...">` thay vì plain-text `\n\n`.
  - **Tiêu đề task:** lấy đúng đầu việc cụ thể, tránh lấy tiêu đề chung (`Tóm tắt chính`).
- **CRM Note (`createCrmNote`):** giữ dưới `9.900` ký tự, kèm tiêu đề nguồn và thời lượng.
- **Tra tên khách từ file ghi âm (`call.recording`):** `searchMessages` không đánh chỉ mục `msg_type = 'call.recording'`. Tách `accountId` từ `media/<accountId>/calls/...` và `startedAt` từ `call_<callId>_<startedAt>.webm`, sau đó fallback `listConversations({ type: 'user' })` → `listMessages` theo khung giờ `startedAt`. Lấy tên chủ máy qua `getAccount({ accountId })`.
- **Xoá đồng bộ 2 chiều:** nếu plugin gắn với tài nguyên gốc trong Zagi (ghi âm, tin nhắn, file), khi xoá từ 1 phía phải dọn cả file đĩa, `history` plugin và bản ghi DB.
