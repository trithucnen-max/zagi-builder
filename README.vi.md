<div align="center">

# ⚡ Zagi 4

**Phần mềm desktop & Web Online quản lý Zalo, Facebook Messenger, WhatsApp, Instagram & Telegram đa tài khoản**  
CRM · Quét SĐT Anti-Ban · ERP · POS · Workflow 76+ Node · Trợ lý AI · Kho ứng dụng · MCP Server

<p>
  <a href="https://zagi.vn">🌐 zagi.vn</a> &nbsp;|&nbsp;
  <strong>🇻🇳 Tiếng Việt</strong> &nbsp;|&nbsp;
  <a href="./README.md">🇬🇧 English</a> &nbsp;|&nbsp;
  <a href="./docs/HUONG_DAN_SU_DUNG.md">📖 Hướng dẫn sử dụng</a> &nbsp;|&nbsp;
  <a href="./openwiki/README.md">🧠 OpenWiki</a>
</p>

![Version](https://img.shields.io/badge/phiên%20bản-v4.1.2-22c55e?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Surface%20ARM64%20%7C%20macOS%20%7C%20Linux-3b82f6?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-41-47848f?logo=electron&logoColor=white&style=flat-square)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white&style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white&style=flat-square)
![SQLite](https://img.shields.io/badge/SQLite-local--first-003b57?logo=sqlite&logoColor=white&style=flat-square)

</div>

---

## ⬇️ Tải xuống Zagi v4.1.2

> **Phiên bản mới nhất: `v4.1.2`** — [Xem tất cả bản phát hành](https://github.com/trithucnen-max/zagi-builder/releases)

| Nền tảng | Bộ cài | Ghi chú |
|---|---|---|
| 🪟 **Windows 10/11 (x64)** | [Zagi-Setup-4.1.2-x64.exe](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/Zagi-Setup-4.1.2-x64.exe) | NSIS Installer · Tích hợp đủ 4 Go Bridge (FB/WA/IG) |
| 🪟 **Surface / Windows ARM64** | [Zagi-Setup-4.1.2-arm64.exe](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/Zagi-Setup-4.1.2-arm64.exe) | Bản native ARM64 cho Snapdragon / Surface |
| 🍎 **macOS Apple Silicon (M1–M4)** | [Zagi-4.1.2-arm64.dmg](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/Zagi-4.1.2-arm64.dmg) | Đã ký số **BASAN CORPORATION** & công chứng Apple |
| 🍎 **macOS Intel (x64)** | [Zagi-4.1.2.dmg](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/Zagi-4.1.2.dmg) | Đã ký số **BASAN CORPORATION** & công chứng Apple |
| 🐧 **Linux (AppImage / .deb)** | [Zagi-4.1.2.AppImage](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/Zagi-4.1.2.AppImage) · [zagi_4.1.2_amd64.deb](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.1.2/zagi_4.1.2_amd64.deb) | Ubuntu / Debian & mọi distro (`chmod +x`) |

---

## ✨ Tính năng nổi bật trong Zagi 4

- **Chat đa kênh tập trung (5 nền tảng):** Quản lý song song nhiều tài khoản **Zalo**, **Facebook Messenger (hỗ trợ E2EE qua Go Bridge)**, **WhatsApp**, **Instagram** và **Telegram** trong một cửa sổ duy nhất.
- **Zagi Web Online (`https://<tên-miền-của-bạn>`):** Truy cập trực tiếp giao diện Zagi trên trình duyệt máy tính & điện thoại qua Cloudflare Tunnel + cổng `9900`, phân quyền Admin (full quyền) và tài khoản Nhân viên riêng, tối ưu giao diện mobile.
- **CRM & Quét SĐT đa tài khoản Anti-Ban:** Phân bổ trọng số theo % giữa nhiều tài khoản Zalo, tự động giãn cách `90–120 giây`, tự chuyển chế độ Single `60 phút` khi gặp `-216`, tạm nghỉ `3 phút` khi gặp `50004`, tự gắn nhãn, lưu CRM, đẩy chiến dịch nháp và xuất Excel.
- **Quản lý Nhãn Local thống nhất:** Hỗ trợ cả nhãn theo tài khoản và nhãn dùng chung (`global`), chống trùng lặp không phân biệt hoa thường, tự dọn nhãn mồ côi khi xoá tài khoản.
- **Công cụ AI tích hợp:**
  - Trợ lý AI lõi hỗ trợ 8 nền tảng API Key (OpenAI, Gemini, Claude, DeepSeek, Grok, Mistral, 9Router, OpenRouter) + nạp tài liệu PDF/Word/Excel.
  - Gợi ý trả lời, Khung AI nhanh, Chép lời tin nhắn thoại & cuộc gọi ngay trong Zagi.
  - **Workflow 76+ Node** kèm AI Copilot tự vẽ luồng bằng tiếng Việt (`ai.classify`, `ai.generateText`).
  - **Zagi MCP Server (`127.0.0.1:9920`, tên server `zagi`):** 34+ công cụ cho phép Antigravity, Claude Desktop, Cursor điều khiển trực tiếp Zagi.
- **Kho ứng dụng Zagi (`zagi-apps`):** Cài đặt 1-click các plugin cộng đồng (**Zagi Connect AI**, [**Zagi Call Transcriber (tinyasr)**](https://github.com/trithucnen-max/zagi-call-transcriber), **FinTrack**, **Starter Mini-App**) theo chuẩn giao thức `zagi-plugin.json` / `zagi-plugin://` / `@zagi/plugin-sdk`.

---

## 🧩 Kho ứng dụng & Plugin Zagi

- **Kho ứng dụng chính thức:** [github.com/trithucnen-max/zagi-apps](https://github.com/trithucnen-max/zagi-apps)
- **Starter Template cho lập trình viên:** [community/zagi-plugin-starter](./community/zagi-plugin-starter)
- **AI Skill tự động tạo plugin (`zagi-app-builder`):** [community/zagi-app-builder-skill](./community/zagi-app-builder-skill)

---

## 🛠️ Phát triển & Build từ mã nguồn

```bash
# 1. Cài đặt phụ thuộc
npm install

# 2. Chạy môi trường phát triển (cô lập profile Zagi-v4-Dev)
ZAGI_APP_NAME=Zagi-v4-Dev npm run dev

# 3. Chạy kiểm thử (Jest + TypeScript)
npx jest
npx tsc --noEmit -p tsconfig.electron.json && npx tsc --noEmit -p tsconfig.electron.prod.json

# 4. Phát hành trọn gói đa nền tảng (macOS ký số + công chứng Apple + CI Win/Surface/Linux + Landing)
caffeinate -di ./release-all.sh 4.1.2
```

---

## 📚 Tài liệu & Hỗ trợ

- **Hướng dẫn sử dụng đầy đủ:** [docs/HUONG_DAN_SU_DUNG.md](./docs/HUONG_DAN_SU_DUNG.md)
- **Kiến trúc kỹ thuật (OpenWiki cho AI & Dev):** [openwiki/README.md](./openwiki/README.md)
- **Trang chủ chính thức:** [https://zagi.vn](https://zagi.vn)
