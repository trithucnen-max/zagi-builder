# Zagi 4 Plugin Starter Template

Bộ khung mẫu chính thức giúp lập trình viên và thành viên cộng đồng tạo nhanh ứng dụng (Mini-App / Plugin) chạy trực tiếp bên trong **Zagi 4**.

## Cấu trúc thư mục

```text
zagi-plugin-starter/
├── deplao-plugin.json   # Tệp khai báo ứng dụng, quyền và điểm mở rộng
├── backend/
│   └── index.js         # Backend cục bộ (commands, workflow nodes, storage)
├── ui/
│   ├── page.html        # Trang độc lập trên menu Zagi (ui:pages)
│   └── chat-panel.html  # Panel hiển thị ngay cạnh khung chat (ui:chat-panel)
└── scripts/
    └── pack.mjs         # Đóng gói file .zip để cài đặt hoặc đăng GitHub Release
```

## Chạy thử ngay trong Zagi 4 (30 giây)

1. Mở **Zagi 4 → Ứng dụng, API & Webhook → Phát triển ứng dụng**.
2. Chọn thư mục `zagi-plugin-starter` để cài ở chế độ phát triển (Dev mode).
3. Xem trang mới ở menu bên trái (**Starter App**) và mở bất kỳ đoạn chat nào để thấy panel **Ghi chú nhanh**.

## Đóng gói & đăng lên Kho ứng dụng cộng đồng Zagi

```bash
node scripts/pack.mjs
```

1. Tạo **GitHub Release** (VD tag `v1.0.0`) trên repo của bạn và tải tệp `.zip` trong `dist/` lên.
2. Mở Pull Request thêm ứng dụng của bạn vào `catalog.json` tại `https://github.com/trithucnen-max/zagi-apps`.
