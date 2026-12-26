# Kho Ứng Dụng Cộng Đồng Zagi (`trithucnen-max/zagi-apps`)

Kho danh mục ứng dụng chính thức cho **Zagi 4**. Mọi ứng dụng liệt kê trong `catalog.json` sẽ tự động hiển thị trong mục **Ứng dụng → Kho ứng dụng** của Zagi 4.

## Cách đóng góp ứng dụng lên Kho Zagi

1. Tạo một repository GitHub công khai chứa plugin của bạn (khởi tạo nhanh từ `community/zagi-plugin-starter`).
2. Đóng gói file `.zip` chứa `deplao-plugin.json` ở thư mục gốc của file zip (`node scripts/pack.mjs`).
3. Tạo **GitHub Release** (tag theo chuẩn Semver, ví dụ `v1.0.0`) và đính kèm file `.zip`.
4. Fork repo `trithucnen-max/zagi-apps`, thêm thông tin ứng dụng của bạn vào mảng `apps` trong `catalog.json` và gửi **Pull Request**.

## Quy chuẩn duyệt ứng dụng
- `id` theo định dạng reverse-DNS (VD: `vn.tencongty.tenapp` hoặc `io.github.<user>.<tenapp>`), phần cuối không trùng tên hệ thống (`zalo`, `crm`, `ai`, `workflow`...).
- Chỉ yêu cầu các quyền (`permissions`) thực sự cần thiết.
- Không chứa mã độc, không thu thập dữ liệu khách hàng trái phép.
