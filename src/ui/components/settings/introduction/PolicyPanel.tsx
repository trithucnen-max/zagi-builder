import React from 'react';
import { BulletList, Card, Paragraph, SectionTitle } from './introUi';
import { tr } from '../../../../shared/i18n';
import { trx } from '@/lib/i18n/trx';

export function PolicyPanel() {
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>{tr('1. Quyền riêng tư & Dữ liệu')}</SectionTitle>
        <BulletList items={[
          tr('<strong class="text-foreground">Dữ liệu lưu cục bộ trên máy bạn</strong>: tin nhắn, danh bạ, nhãn và cài đặt nằm trong cơ sở dữ liệu SQLite trên máy bạn. Zagi không thu thập nội dung trò chuyện.'),
          tr('<strong class="text-foreground">Không chia sẻ với bên thứ 3</strong>: Zagi không tích hợp bất kỳ SDK thu thập dữ liệu, analytics hay quảng cáo của bên thứ 3.'),
          tr('<strong class="text-foreground">Phiên đăng nhập</strong>: Cookie phiên được mã hóa cục bộ và chỉ dùng để duy trì kết nối từ máy bạn.'),
          tr('<strong class="text-foreground">Tin nhắn tự xoá trên Zalo</strong>: khi hội thoại bật "Tự xoá tin nhắn", Zalo xoá tin trên các thiết bị Zalo nhưng Zagi <em>vẫn giữ</em> bản đã lưu trên máy bạn (và trong bản sao lưu nếu có).'),
          tr('<strong class="text-foreground">Đám mây và Public API là tuỳ chọn, mặc định tắt</strong>: lưu media, sao lưu dữ liệu lên Cloudflare R2 hoặc Google Drive chỉ chạy khi bạn tự kết nối tài khoản Cloudflare / Google <em>của chính bạn</em> và bật tính năng (bản sao lưu cơ sở dữ liệu được mã hoá ngay trên máy trước khi tải lên). Public API chạy ngay trên máy bạn và chỉ gọi được bằng API key do bạn tạo.'),
          tr('<strong class="text-foreground">Kết nối AI Agent (MCP) là tuỳ chọn, mặc định tắt</strong>: khi bạn bật và nối một AI agent (Claude, Cursor…), agent đó đọc nội dung chat bạn cho phép rồi gửi tới nhà cung cấp AI <em>do bạn chọn</em>, theo điều khoản của nhà cung cấp đó; Zagi không gửi gì về máy chủ của chúng tôi. Mỗi agent có token riêng, thu hồi được một chạm; nhật ký chỉ ghi AI đã gọi công cụ nào, không lưu nội dung tin nhắn.'),
        ]} />
      </Card>

      <Card>
        <SectionTitle>{tr('2. Yêu cầu vận hành 24/7')}</SectionTitle>
        <Paragraph>
          {trx('Để các tính năng Tự động hoá (Workflow, nhắn tin theo lịch, nhận tin nhắn thời gian thực) hoạt động liên tục, ứng dụng cần được <0>để chạy nền 24/7</0> trên máy tính. Người dùng chịu trách nhiệm đảm bảo máy tính có nguồn điện ổn định và kết nối Internet. Việc tắt máy hoặc ngắt kết nối Internet sẽ làm gián đoạn các automation đang chạy.', { 0: <strong className="text-foreground font-semibold" /> })}
        </Paragraph>
      </Card>

      <Card>
        <SectionTitle>{tr('3. Tuyên bố miễn trách nhiệm')}</SectionTitle>
        <BulletList items={[
          tr('Zagi là công cụ hỗ trợ. Người dùng <strong class="text-foreground">hoàn toàn chịu trách nhiệm</strong> về cách sử dụng phần mềm và tuân thủ pháp luật hiện hành.'),
          tr('Kết nối Zalo, Facebook (gồm Facebook Page), WhatsApp và Instagram <strong class="text-foreground">không phải cách chính thức</strong> của các nền tảng này. Họ có thể bắt xác minh, hạn chế hoặc khoá tài khoản, kể cả tài khoản Messenger quản trị Page. Chúng tôi không chịu trách nhiệm khi điều đó xảy ra.'),
          tr('Dữ liệu lưu trên máy bạn là trách nhiệm của bạn. Hãy sao lưu định kỳ để tránh mất mát.'),
          tr('Phần mềm được cung cấp "nguyên trạng" (as-is). Chúng tôi không đảm bảo phần mềm hoạt động hoàn toàn không có lỗi trong mọi môi trường.'),
          tr('<strong class="text-foreground">Giấy phép</strong>: Zagi phát triển trên nền mã nguồn mở (PolyForm Shield 1.0.0). Phần kết nối Facebook Page, Messenger và Instagram theo AGPL-3.0, WhatsApp dùng thư viện MPL-2.0, Zalo và Telegram dùng thư viện MIT. Danh sách đầy đủ nằm trong thư mục licenses của app và tệp THIRD_PARTY_NOTICES.md.'),
        ]} />
      </Card>

      <Card>
        <SectionTitle>{tr('4. Hỗ trợ kỹ thuật')}</SectionTitle>
        <BulletList items={[
          tr('Cần hỗ trợ cài đặt, kích hoạt bản quyền hoặc báo lỗi: vui lòng liên hệ trực tiếp đội ngũ hỗ trợ kỹ thuật Basancorp.'),
        ]} />
      </Card>
    </div>
  );
}

export default PolicyPanel;
