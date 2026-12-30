# Backend Runtime Patterns (`backend/index.js`)

> Mẫu chuẩn tránh lỗi timeout 30s, giới hạn 5 MB, race condition và mất quyền thực thi binary.

## 1. Timeout 30 giây & tác vụ nền (`startJob` / `getJob`)

Zagi ngắt lệnh `backend.call` sau **30 giây** (`"Ứng dụng không trả lời composer.command sau 30 giây"`). Với tác vụ AI/CLI dài:
- **Không dùng `spawnSync()`** (khoá event loop của worker).
- Dùng **`childProcess.spawn()` bất đồng bộ** + đăng ký job nền trả về `{ ok: true, jobId }` trong < 5 ms, UI poll `getJob({ jobId })` mỗi `1.500ms`.

```js
const asyncJobs = new Map();

function createAsyncJob(runner) {
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rec = { jobId, status: 'running', startedAt: Date.now(), result: null, error: '' };
  asyncJobs.set(jobId, rec);
  if (asyncJobs.size > 50) asyncJobs.delete(asyncJobs.keys().next().value);
  Promise.resolve().then(runner)
    .then(r => { rec.status = 'done'; rec.result = r; })
    .catch(e => { rec.status = 'error'; rec.error = String(e?.message || e); });
  return { ok: true, jobId, status: 'running' };
}
```

## 2. `ctx.zagi.http.fetch` vs `globalThis.fetch`

Trong `PluginApiBridge.ts`:
- `ctx.zagi.http.fetch(url, init)` trả object **`{ status, url, headers, truncated, text | base64 }`** (KHÔNG có `.ok` hay `.arrayBuffer()`).
- Có trần cứng **`HTTP_MAX_BYTES = 5 MB`**.
- **Quy tắc:** dùng `globalThis.fetch` gốc của Node.js khi tải model/file nhị phân > 5 MB. Nếu hỗ trợ cả hai, kiểm tra `status >= 200 && status < 300` và đọc `arrayBuffer()` hoặc `Buffer.from(res.base64, 'base64')`.

## 3. Chống mất dữ liệu khi ghi đồng thời (`createWriteQueue`)

```js
function createWriteQueue() {
  let tail = Promise.resolve();
  return function enqueue(fn) {
    const run = tail.then(fn, fn);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
}
```

Luôn bọc thao tác đọc–sửa–ghi `ctx.zagi.storage` (như `history`, `speakerLabels`) trong cùng 1 hàng đợi. Ngoài ra luôn kiểm tra `ctx?.zagi?.storage?.get` tồn tại trong helper dùng chung để dễ mock trong unit test.

## 4. An toàn đường dẫn & binary đi kèm

- Kiểm tra ranh giới thư mục trước khi đọc/xoá file:
  ```js
  function isPathInsideDir(targetPath, baseDir) {
    const t = path.resolve(String(targetPath || ''));
    const b = path.resolve(String(baseDir || ''));
    return t === b || t.startsWith(b + path.sep);
  }
  ```
- File `.zip` làm mất cờ `+x` khi giải nén → trên macOS/Linux luôn chạy `fs.chmodSync(binPath, 0o755)` trước khi spawn binary đi kèm (`bin/*`).

## 5. Regex tiếng Việt an toàn

JavaScript `\b` không coi ký tự có dấu (`á`, `ồ`, `ư`…) là `\w`. Luôn dùng Unicode boundary:

```js
const re = /(^|[^\p{L}\p{N}])(báo giá|hợp đồng|chuyển khoản|khẩn|huỷ)(?=$|[^\p{L}\p{N}])/giu;
```
