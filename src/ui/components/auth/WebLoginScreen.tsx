import React, { useEffect, useState } from 'react';
import {
  getWebSession,
  isWebBrowserMode,
  restoreWebSession,
  subscribeWebSession,
  webLogin,
  webLogout,
  type WebSessionData,
} from '@/lib/web/webElectronBridge';
import { useAppStore } from '@/store/app/appStore';
import useIsMobile from '@/hooks/layout/useIsMobile';

export function WebLoginScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serverHost = typeof window !== 'undefined' ? window.location.host : 'zagi.vn';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await webLogin({ username: username.trim(), password });
      if (!res.success) {
        setError(res.error || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-lg">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-3">
            <span className="text-2xl font-bold text-primary">Z</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight">Zagi Web Online</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Máy chủ: <span className="font-mono text-foreground/80">{serverHost}</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="zagi-web-user" className="block text-xs font-medium text-muted-foreground mb-1.5">
              Tên đăng nhập (Admin / Nhân viên)
            </label>
            <input
              id="zagi-web-user"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nhập tên đăng nhập..."
              className="w-full h-11 rounded-xl border border-input bg-background px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="zagi-web-pass" className="block text-xs font-medium text-muted-foreground mb-1.5">
              Mật khẩu
            </label>
            <div className="relative">
              <input
                id="zagi-web-pass"
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu..."
                className="w-full h-11 rounded-xl border border-input bg-background pl-3.5 pr-14 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                tabIndex={-1}
              >
                {showPass ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 active:scale-[0.99] transition disabled:opacity-60"
          >
            {loading ? 'Đang đăng nhập...' : 'Đăng nhập Zagi'}
          </button>
        </form>

        <div className="mt-5 rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground space-y-1">
          <p>
            <strong className="text-foreground/90">• Quản trị (Admin / Boss):</strong> toàn quyền mọi module &amp; tự động thấy tất cả tài khoản.
          </p>
          <p>
            <strong className="text-foreground/90">• Nhân viên:</strong> chỉ thấy các kênh &amp; module được phân quyền.
          </p>
          <p className="pt-0.5 text-[10.5px] text-muted-foreground/80">
            Cả hai loại tài khoản đều tạo &amp; phân quyền trong <strong className="text-foreground/80">Cài đặt → Nhân viên</strong> trên máy Chủ Zagi.
          </p>
        </div>
      </div>
    </div>
  );
}

function MobileWebBottomBar() {
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const items: Array<{ id: string; label: string; icon: string }> = [
    { id: 'chat', label: 'Chat', icon: '💬' },
    { id: 'crm', label: 'CRM', icon: '👥' },
    { id: 'erp', label: 'ERP', icon: '📋' },
    { id: 'analytics', label: 'Báo cáo', icon: '📊' },
  ];

  return (
    <nav
      aria-label="Điều hướng di động"
      className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-around border-t border-border bg-card/95 backdrop-blur-md px-1 pt-1.5"
      style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }}
    >
      {items.map((item) => {
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveView(item.id as any)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium transition ${
              active ? 'text-primary' : 'text-muted-foreground'
            }`}
          >
            <span className="text-base leading-none" aria-hidden>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => { void webLogout(); }}
        className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium text-muted-foreground hover:text-destructive transition"
      >
        <span className="text-base leading-none" aria-hidden>↪</span>
        <span>Thoát</span>
      </button>
    </nav>
  );
}

/**
 * Wraps <App /> in Web Browser mode: restores saved session or shows WebLoginScreen.
 * In Electron Desktop mode, renders children immediately with zero overhead.
 */
export function WebAuthGate({ children }: { children: React.ReactNode }) {
  const webMode = isWebBrowserMode();
  const isMobile = useIsMobile();
  const [session, setSession] = useState<WebSessionData | null>(() => (webMode ? getWebSession() : null));
  const [checking, setChecking] = useState<boolean>(webMode);

  useEffect(() => {
    if (!webMode) return;
    const unsub = subscribeWebSession(setSession);
    void restoreWebSession().finally(() => setChecking(false));
    return unsub;
  }, [webMode]);

  if (!webMode) return <>{children}</>;

  if (checking) {
    return (
      <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-background text-foreground gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <p className="text-xs text-muted-foreground">Đang kết nối tới máy chủ Zagi...</p>
      </div>
    );
  }

  if (!session) {
    return <WebLoginScreen />;
  }

  return (
    <div className="zagi-web-shell h-[100dvh] w-full overflow-hidden">
      {children}
      {isMobile && <MobileWebBottomBar />}
    </div>
  );
}
