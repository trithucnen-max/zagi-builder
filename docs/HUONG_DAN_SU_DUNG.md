# Hướng dẫn sử dụng Zagi 4 (`v4.0.10`)

Tài liệu hướng dẫn tổng hợp toàn bộ quy trình cài đặt, kết nối đa kênh, vận hành **Zagi Web Online**, **Quét SĐT Anti-Ban**, **Nhãn local**, **Hệ sinh thái AI** và **Kho ứng dụng Zagi**.

---

## 1. Cài đặt & Kết nối 5 nền tảng nhắn tin

1. Tải đúng bộ cài cho máy của bạn tại [zagi.vn](https://zagi.vn) hoặc [GitHub Releases](https://github.com/trithucnen-max/zagi-builder/releases):
   - **macOS (M1–M4 / Intel):** Mở file `.dmg` (đã ký số **BASAN CORPORATION** và công chứng Apple), kéo **Zagi** vào `Applications` và mở trực tiếp.
   - **Windows (x64 / Surface ARM64):** Chạy file `Zagi-Setup-4.0.10-*.exe`.
   - **Linux:** Chạy `.AppImage` (`chmod +x`) hoặc cài gói `.deb`.
2. Vào **Cài đặt → Tài khoản** để đăng nhập:
   - **Zalo cá nhân:** Quét mã QR trực tiếp.
   - **Facebook cá nhân (E2EE), WhatsApp, Instagram:** Đăng nhập trực tiếp nhờ bộ 4 Go Bridge tích hợp sẵn trong bản cài đặt `v4.0.10`.
   - **Telegram:** Đăng nhập bằng số điện thoại / mã QR.

---

## 2. Truy cập Zagi Web Online (`https://<tên-miền-của-bạn>`) trên máy tính & điện thoại

Tính năng này cho phép Admin và nhân viên mở trực tiếp giao diện Zagi từ bất kỳ trình duyệt nào (Chrome, Safari trên iPhone/Android) mà không cần cài phần mềm trên máy phụ.

### Bước 1: Bật máy chủ trên máy chủ Zagi (máy Boss)
1. Mở **Zagi Desktop (`v4.0.10`)** trên máy chính.
2. Vào **Cài đặt → Nhân viên** → bật **Máy chủ nhân viên** (cổng mặc định `9900`).
3. Bật **Cloudflare Tunnel** trong **Cài đặt → Kết nối từ xa / Cloud** để định tuyến tên miền `https://<tên-miền-của-bạn>` về `http://127.0.0.1:9900`.

### Bước 2: Đăng nhập trên trình duyệt / điện thoại
1. Mở trình duyệt và truy cập `https://<tên-miền-của-bạn>`.
2. Đăng nhập bằng:
   - **Tài khoản Admin:** Toàn quyền quản trị, xem đủ mọi kênh, CRM, báo cáo và cài đặt.
   - **Tài khoản Nhân viên:** Chỉ nhìn thấy các tài khoản/hội thoại được phân quyền trong *Cài đặt → Nhân viên*.
3. Trên màn hình điện thoại, Zagi tự động chuyển sang giao diện gọn với **thanh điều hướng dưới cùng (Mobile Bottom Bar)** để chuyển nhanh giữa Chat, CRM, Công việc và Cài đặt.

> **Lưu ý khi gặp lỗi `502 Bad Gateway`:** Kiểm tra lại máy chủ Zagi đã mở chưa và mục **Máy chủ nhân viên (cổng 9900)** trong *Cài đặt → Nhân viên* đã ở trạng thái **Đang bật** chưa.

---

## 3. Quản lý Nhãn Local (`Cài đặt → Hội thoại → Nhãn`)

- Tab **Local** hiển thị đầy đủ cả **nhãn gắn theo từng tài khoản** lẫn **nhãn dùng chung (Global)** hoặc nhãn cũ kế thừa từ cơ sở dữ liệu trước.
- Bạn có thể lọc theo từng tài khoản hoặc chọn **Tất cả tài khoản** để chỉnh sửa màu sắc, đổi tên hoặc xoá dứt điểm các nhãn không còn dùng.
- Zagi tự động chống trùng tên nhãn (không phân biệt chữ hoa/thường) và dọn sạch liên kết nhãn khi xoá tài khoản.

---

## 4. Quét SĐT đa tài khoản Anti-Ban (`CRM → Quét SĐT`)

1. Bấm **Tạo đợt quét mới**, nhập danh sách số điện thoại (dán trực tiếp hoặc tải file `.csv` / `.txt`).
2. Chọn 1 hoặc nhiều tài khoản Zalo và phân bổ **tỷ lệ % chia tải** (ví dụ Nick A `50%`, Nick B `30%`, Nick C `20%`).
3. Tuỳ chọn tự động **gắn nhãn**, **cập nhật tên gợi nhớ (alias)**, **bỏ qua số đã có trong CRM** hoặc **kích hoạt Workflow**.
4. **Cơ chế bảo vệ tài khoản (Anti-Ban):**
   - Chỉ chạy 1 đợt quét tại một thời điểm (các đợt sau tự xếp hàng đợi).
   - Giãn cách `90–120 giây` mỗi lượt quét theo từng tài khoản.
   - Tự chuyển sang quét đơn `60 phút` nếu Zalo trả mã `-216`, tạm nghỉ `3 phút` nếu gặp cảnh báo `50004` và tự khôi phục theo khung giờ / sang ngày mới.
5. Sau khi quét xong, bấm **Tạo chiến dịch nháp** để đưa danh sách tìm thấy vào CRM Marketing, hoặc **Xuất Excel** chọn cột tuỳ ý.

---

## 5. Hệ sinh thái AI & Zagi MCP Server

1. **Trợ lý AI lõi (`Tích hợp → Trợ lý AI`):**
   - Hỗ trợ 8 nền tảng API Key (OpenAI, Gemini, Claude, DeepSeek, Grok, Mistral, 9Router, OpenRouter) hoặc dùng gói AI cá nhân thông qua plugin **Zagi Connect AI**.
   - Nạp tài liệu sản phẩm (`PDF`, `Word`, `Excel`, `TXT`, `CSV`) và gán **Trợ lý mặc định** + **Trợ lý dự phòng**.
2. **AI trong Khung Chat & Workflow:**
   - Gợi ý trả lời nhanh, Khung AI tóm tắt/viết lại, gỡ băng tin nhắn thoại.
   - Trong **Công cụ → Workflow**, dùng **AI Copilot** gõ tiếng Việt để tự vẽ luồng tự động kèm node `ai.classify` và `ai.generateText`.
3. **Zagi MCP Server (`Cài đặt → MCP`):**
   - Chạy cục bộ tại `http://127.0.0.1:9920/mcp` (tên server: `zagi`) với **34+ công cụ** (đọc/tìm tin nhắn, soạn trả lời nháp, gắn nhãn, tạo chiến dịch, tạo đợt quét SĐT, quản lý ERP Task & Lịch).
   - Bấm **Kết nối tự động** để gắn trực tiếp vào Antigravity, Claude Desktop, Cursor hoặc Windsurf.

> Tài liệu chuyên sâu riêng về AI có sẵn bản Word tại `docs/Huong_dan_su_dung_AI_trong_Zagi_4.docx`.

---

## 6. Kho ứng dụng Zagi (`Công cụ → Ứng dụng, API & Webhook`)

- Cài đặt 1-click các ứng dụng cộng đồng từ [trithucnen-max/zagi-apps](https://github.com/trithucnen-max/zagi-apps):
  - **Zagi Connect AI (`v0.3.1`):** Kết nối gói ChatGPT/Claude/Antigravity sẵn có & chạy Bot CSKH đọc thư mục dự án.
  - **FinTrack (`v0.2.1`):** Quản lý thu chi, tài chính ngay trong Zagi.
  - **Starter Mini-App:** Mẫu ứng dụng khởi đầu cho lập trình viên.
- Tự phát triển plugin mới bằng bộ mẫu tại `community/zagi-plugin-starter` và AI Skill `community/zagi-app-builder-skill`.
