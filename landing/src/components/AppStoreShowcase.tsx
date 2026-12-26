import React from 'react';

const APPS = [
  {
    name: 'Zagi Connect AI',
    version: 'v0.3.0',
    category: 'AI',
    summary:
      'Dùng ChatGPT, Claude Code hoặc Google Antigravity bạn đã có làm trợ lý AI cho toàn bộ Zagi — không cần mua API key riêng.',
    repoUrl: 'https://github.com/trithucnen-max/local-ai-zagi-app',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    name: 'FinTrack',
    version: 'v0.2.0',
    category: 'Tài chính',
    summary:
      'Theo dõi thu chi, ngân sách, đầu tư và ghi chi tiêu tự động từ nhóm Zalo (chữ, ghi âm, ảnh hoá đơn) ngay trong Zagi.',
    repoUrl: 'https://github.com/trithucnen-max/fintrack-zagi-app',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    name: 'Zagi Starter Mini-App',
    version: 'v2.0.0',
    category: 'Mẫu phát triển',
    summary:
      'Bộ khung chuẩn Zagi 4 gồm trang riêng, panel cạnh khung chat và node Workflow — clone về mở bằng AI là tạo được plugin ngay.',
    repoUrl: 'https://github.com/trithucnen-max/zagi-plugin-starter',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
];

export default function AppStoreShowcase() {
  return (
    <section id="app-store" className="py-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-3xl mx-auto mb-12 aos-element">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 mb-4">
            Kho ứng dụng cộng đồng Zagi
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            Mở rộng Zagi bằng 1 cú nhấp chuột — hoặc tự tạo ứng dụng bằng AI
          </h2>
          <p className="mt-4 text-base text-slate-600">
            Cài trực tiếp mini-app vào trang riêng, panel cạnh khung chat hoặc node Workflow từ kho mã nguồn mở{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-sm">zagi-apps</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          {APPS.map((app) => (
            <a
              key={app.name}
              href={app.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group block p-6 rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all no-underline"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${app.badgeClass}`}>
                  {app.category}
                </span>
                <span className="text-xs font-mono text-slate-500">{app.version}</span>
              </div>
              <h3 className="text-lg font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                {app.name}
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{app.summary}</p>
              <div className="mt-4 text-xs font-semibold text-blue-600 group-hover:underline">
                Xem mã nguồn &amp; cài trong Zagi →
              </div>
            </a>
          ))}
        </div>

        <div className="rounded-2xl bg-slate-900 text-white p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="text-xs uppercase tracking-wider font-semibold text-blue-400 mb-1">
              Dành cho lập trình viên &amp; cộng đồng Vibe-Coding
            </div>
            <h3 className="text-xl font-bold">
              Tự tạo Plugin Zagi 4 trong 10 phút với AI Skill <code className="text-blue-300">zagi-app-builder</code>
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              Clone Starter Template kèm sẵn chuẩn <code className="text-slate-100">zagi-plugin.json</code> và{' '}
              <code className="text-slate-100">zagi.*</code> SDK, nhờ Antigravity / Claude Code / Cursor viết tính năng
              rồi gửi Pull Request vào <code className="text-slate-100">trithucnen-max/zagi-apps</code> để mọi người dùng Zagi cài đặt 1 chạm.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 flex-shrink-0">
            <a
              href="https://github.com/trithucnen-max/zagi-apps"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold no-underline transition-colors"
            >
              Khám phá Kho zagi-apps
            </a>
            <a
              href="https://github.com/trithucnen-max/zagi-plugin-starter/blob/main/.agents/skills/zagi-app-builder/SKILL.md"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-semibold no-underline transition-colors border border-white/20"
            >
              Lấy AI Skill zagi-app-builder
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
