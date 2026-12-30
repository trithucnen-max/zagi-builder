# Kiểm thử, Đóng gói & Xuất bản lên Kho ứng dụng Zagi

## 1. Test contract tối thiểu (`test/plugin.test.js`)

Dùng `node:test` (không cần cài thêm thư viện):
- Kiểm tra `zagi-plugin.json`: `apiVersion === 1`, `id` reverse-DNS hợp lệ, không chứa quyền cấm (`admin`, `plugins:manage`, `employees:manage`, `settings:write`).
- Nếu có `ctx.zagi.events.on` trong `activate`, bắt buộc có `events:subscribe` trong `permissions`.
- Kiểm tra mọi `workflowNodes[].type` bắt đầu bằng `<shortName>.`, có `outputs[]` và có hàm `plugin.nodes[type]`.
- Kiểm tra mọi `contributes.routes` có hàm `plugin.routes["METHOD /path"]`.
- Kiểm tra hàm đọc/xoá file từ chối đường dẫn ngoài thư mục cho phép (`isPathInsideDir`).
- Kiểm tra logic tách/tổng hợp tiếng Việt với dấu thanh đầy đủ.

Chạy test:
```bash
node --test "test/*.test.js"
```

## 2. Đóng gói `.zip` (`scripts/pack.mjs`)

- File `zagi-plugin.json` **phải nằm ở root của `.zip`**.
- Loại trừ hoàn toàn: `.git/`, `dist/`, `.data/`, `test/`, `node_modules/`, `native/*/target/`, `.DS_Store`.
- Đảm bảo `.gitignore` chặn các thư mục build/model nặng trước khi đẩy GitHub.

## 3. Xuất bản lên GitHub & Kho ứng dụng Zagi (`trithucnen-max/zagi-apps`)

1. Đẩy code lên repo công khai GitHub (nhánh `main`).
2. Tạo tag Semver `vX.Y.Z` và tạo **GitHub Release** đính kèm đúng 1 file `.zip`:
   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   gh release create v1.0.0 dist/my-zagi-app-1.0.0.zip --title "My Zagi App v1.0.0"
   ```
3. Thêm entry vào `catalog.json` tại `https://github.com/trithucnen-max/zagi-apps` (các trường bắt buộc: `id`, `name`, `repo`, `summary`, `author`, `category`, `icon` trên `raw.githubusercontent.com`).
4. **Lưu ý cache:** `PluginStore.ts` của Zagi cache danh mục `15 phút` (`CATALOG_TTL_MS`). Có thể cài ngay không chờ cache bằng **⋯ → Cài từ link GitHub…** (`owner/repo`).
5. Với plugin lõi muốn luôn hiện kể cả khi offline, thêm entry vào `BUNDLED_CATALOG` trong `src/shared/plugins/pluginCatalog.ts` của `zagi-v4`.
