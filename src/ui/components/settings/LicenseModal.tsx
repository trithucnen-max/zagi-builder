import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/store/app/appStore';

interface LicenseModalProps {
  onClose?: () => void;
  inline?: boolean;
}

function maskKey(key: string) {
  if (!key) return '';
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 6)} •••• •••• ${key.slice(-4)}`;
}

function getProgressPercentage(license: any) {
  if (license.isLifetime) return 100;
  const daysLeft = license.daysLeft ?? 0;
  if (daysLeft <= 0) return 0;
  let maxDays = 14;
  if (license.plan?.includes('6m')) maxDays = 183;
  else if (license.plan?.includes('12m')) maxDays = 365;
  return Math.min(100, Math.max(0, (daysLeft / maxDays) * 100));
}

function getProgressColor(license: any) {
  if (license.isLifetime) return 'bg-emerald-500';
  const daysLeft = license.daysLeft ?? 0;
  if (daysLeft <= 5) return 'bg-rose-500';
  if (daysLeft <= 15) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function formatDate(dateStr: string) {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    return dateStr;
  }
}

export default function LicenseModal({ onClose, inline = false }: LicenseModalProps) {
  const { showNotification } = useAppStore();
  const [licenseInfo, setLicenseInfo] = useState<any>(null);
  const [loadingLicense, setLoadingLicense] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Inline activation / trial form state
  const [authTab, setAuthTab] = useState<'activate' | 'trial'>('activate');
  const [emailInput, setEmailInput] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadLicense = () => {
    setLoadingLicense(true);
    if (window.licenseAPI) {
      window.licenseAPI.get().then((res: any) => {
        setLicenseInfo(res);
        setLoadingLicense(false);
      }).catch(() => {
        setLoadingLicense(false);
      });
    } else {
      setLoadingLicense(false);
    }
  };

  useEffect(() => {
    loadLicense();
  }, []);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!emailInput.trim() || !keyInput.trim()) {
      setFormError('Vui lòng nhập đầy đủ Email và Mã bản quyền.');
      return;
    }
    if (!window.licenseAPI?.verify) {
      setFormError('Không tìm thấy licenseAPI (hãy khởi động lại ứng dụng).');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await window.licenseAPI.verify(emailInput.trim(), keyInput.trim());
      if (res?.valid || res?.success) {
        showNotification('Kích hoạt bản quyền Zagi thành công!', 'success');
        loadLicense();
      } else {
        setFormError(res?.error || res?.message || 'Mã bản quyền hoặc Email không hợp lệ.');
      }
    } catch (err: any) {
      setFormError(err?.message || 'Lỗi kết nối Supabase khi xác thực bản quyền.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!emailInput.trim()) {
      setFormError('Vui lòng nhập Email để đăng ký dùng thử.');
      return;
    }
    if (!window.licenseAPI?.register) {
      setFormError('Không tìm thấy licenseAPI.');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await window.licenseAPI.register({
        email: emailInput.trim(),
        fullName: fullNameInput.trim(),
        phone: phoneInput.trim(),
        plan: 'trial',
      });
      if (res?.success) {
        showNotification('Đăng ký dùng thử 14 ngày thành công!', 'success');
        loadLicense();
      } else {
        setFormError(res?.error || 'Không thể đăng ký dùng thử.');
      }
    } catch (err: any) {
      setFormError(err?.message || 'Lỗi kết nối Supabase khi đăng ký.');
    } finally {
      setSubmitting(false);
    }
  };

  const cardContent = (
    <div
      className={inline
        ? 'bg-card border border-border rounded-2xl w-full overflow-hidden'
        : 'bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden'}
      onClick={e => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2.5">
          <span className="text-lg">🔐</span>
          <h2 className="text-sm font-semibold text-foreground">Quản lý bản quyền Zagi</h2>
        </div>
        {!inline && onClose && (
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {/* Content */}
      <div className={inline ? 'p-5 space-y-4' : 'p-5 space-y-4 overflow-y-auto max-h-[70vh]'}>
        {loadingLicense ? (
          <div className="flex items-center gap-2 py-8 justify-center">
            <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-muted-foreground">Đang tải thông tin bản quyền...</p>
          </div>
        ) : !licenseInfo ? (
          <div className="space-y-4">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 flex gap-3 items-start">
              <span className="text-lg mt-0.5">🔑</span>
              <div>
                <p className="text-sm font-semibold text-foreground">Thiết bị chưa kích hoạt bản quyền</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Nhập Email và Mã bản quyền Basancorp (kết nối trực tiếp Supabase) để kích hoạt ngay, hoặc đăng ký dùng thử 14 ngày miễn phí.
                </p>
              </div>
            </div>

            <div className="flex gap-1.5 bg-muted/60 p-1 rounded-xl">
              <button type="button" onClick={() => { setAuthTab('activate'); setFormError(''); }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authTab === 'activate' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
                }`}>
                Kích hoạt bằng mã Key
              </button>
              <button type="button" onClick={() => { setAuthTab('trial'); setFormError(''); }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authTab === 'trial' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
                }`}>
                Đăng ký dùng thử 14 ngày
              </button>
            </div>

            {formError && (
              <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                {formError}
              </div>
            )}

            {authTab === 'activate' ? (
              <form onSubmit={handleActivate} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Email đăng ký</label>
                    <input type="email" value={emailInput} onChange={e => setEmailInput(e.target.value)}
                      placeholder="ban@basancorp.com"
                      className="w-full bg-card border border-input rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Mã bản quyền (License Key)</label>
                    <input type="text" value={keyInput} onChange={e => setKeyInput(e.target.value)}
                      placeholder="ZAGI-XXXX-YYYY-ZZZZ"
                      className="w-full bg-card border border-input rounded-lg px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-blue-500" />
                  </div>
                </div>
                <button type="submit" disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer">
                  {submitting ? 'Đang xác thực trên Supabase...' : 'Kích hoạt bản quyền'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterTrial} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Email *</label>
                    <input type="email" value={emailInput} onChange={e => setEmailInput(e.target.value)}
                      placeholder="email@domain.com"
                      className="w-full bg-card border border-input rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Họ và tên</label>
                    <input type="text" value={fullNameInput} onChange={e => setFullNameInput(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="w-full bg-card border border-input rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Số điện thoại</label>
                    <input type="text" value={phoneInput} onChange={e => setPhoneInput(e.target.value)}
                      placeholder="09xxxxxxxx"
                      className="w-full bg-card border border-input rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-blue-500" />
                  </div>
                </div>
                <button type="submit" disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer">
                  {submitting ? 'Đang đăng ký trên Supabase...' : 'Đăng ký dùng thử 14 ngày'}
                </button>
              </form>
            )}
          </div>
        ) : (
              <div className="space-y-5">
                {licenseInfo.isEmployeeMode && (
                  <div className="bg-blue-950/40 border border-blue-500/30 rounded-xl p-3.5 flex items-center gap-3">
                    <span className="text-xl">💻</span>
                    <div>
                      <p className="text-xs font-semibold text-blue-300">Chế độ Máy Nhân Viên (Remote Client)</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Bản quyền của ứng dụng được quản lý trực tiếp bởi máy BOSS.</p>
                    </div>
                  </div>
                )}
                {/* License Info Card */}
                <div className="bg-card border border-border rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Trạng thái kích hoạt</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Thông tin chi tiết về giấy phép sử dụng</p>
                    </div>
                    <span className={`text-xs px-3 py-1 rounded-full font-medium ${
                      licenseInfo.status === 'active'
                        ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-500/20'
                        : 'bg-rose-950/60 text-rose-400 border border-rose-500/20'
                    }`}>
                      {licenseInfo.status === 'active' ? 'Đang hoạt động' : 'Hết hạn'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Email đăng ký</p>
                      <p className="text-sm text-foreground font-medium mt-0.5">{licenseInfo.email}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Họ và tên</p>
                      <p className="text-sm text-foreground font-medium mt-0.5">{licenseInfo.fullName || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Số điện thoại</p>
                      <p className="text-sm text-foreground font-medium mt-0.5">{licenseInfo.phone || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Gói bản quyền</p>
                      <p className="text-sm text-blue-400 font-semibold mt-0.5">
                        {licenseInfo.isLifetime ? '✨ Vĩnh viễn' :
                         licenseInfo.plan === 'trial' ? 'Dùng thử 14 ngày' :
                         licenseInfo.plan === '6m' ? 'Gói 6 tháng' :
                         licenseInfo.plan === '12m' ? 'Gói 1 năm' : licenseInfo.plan}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-border pt-3">
                    <p className="text-xs text-muted-foreground">Khóa kích hoạt (License Key)</p>
                    <div className="flex items-center gap-2 mt-1">
                      <code className="flex-1 text-xs bg-muted text-foreground font-mono px-3 py-2 rounded-lg border border-border tracking-wider select-all">
                        {showKey ? licenseInfo.licenseKey : maskKey(licenseInfo.licenseKey)}
                      </code>
                      <button
                        onClick={() => setShowKey(!showKey)}
                        className="p-2 text-muted-foreground hover:text-foreground bg-muted/40 hover:bg-muted rounded-lg transition-colors border border-border"
                        title={showKey ? 'Ẩn khóa' : 'Hiện khóa'}
                      >
                        {showKey ? '👁️' : '🕶️'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Progress Bar & Warnings */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground font-medium">Thời hạn sử dụng</span>
                    <span className={`font-mono font-semibold ${
                      licenseInfo.isLifetime ? 'text-emerald-400' :
                      (licenseInfo.daysLeft ?? 0) <= 5 ? 'text-rose-400 animate-pulse' :
                      (licenseInfo.daysLeft ?? 0) <= 15 ? 'text-amber-400' : 'text-emerald-400'
                    }`}>
                      {licenseInfo.isLifetime ? 'Không giới hạn' :
                       (licenseInfo.daysLeft ?? 0) < 0 ? 'Đã hết hạn' :
                       (licenseInfo.daysLeft ?? 0) === 0 ? 'Hết hạn hôm nay' : `Còn ${licenseInfo.daysLeft} ngày`}
                    </span>
                  </div>

                  <div className="h-2.5 w-full bg-muted rounded-full overflow-hidden border border-border">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${getProgressColor(licenseInfo)}`}
                      style={{ width: `${getProgressPercentage(licenseInfo)}%` }}
                    />
                  </div>

                  {!licenseInfo.isLifetime && licenseInfo.expiryDate && (
                    <p className="text-[11px] text-muted-foreground">
                      Ngày hết hạn: <span className="text-muted-foreground font-medium">{formatDate(licenseInfo.expiryDate)}</span>
                    </p>
                  )}
                </div>

                {/* Danger Zone */}
                <div className="border-t border-border pt-4 mt-2">
                  <p className="text-xs font-semibold text-red-400/90 mb-2">Vùng nguy hiểm</p>
                  <div className="flex items-center justify-between p-3.5 bg-red-950/10 border border-red-500/20 rounded-xl">
                    <div className="flex-1 pr-4">
                      <p className="text-xs font-medium text-foreground/80">Đăng xuất bản quyền</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                        Xóa khóa kích hoạt hiện tại, toàn bộ dữ liệu cơ sở dữ liệu cục bộ và bộ nhớ cache. Sau khi đăng xuất, ứng dụng sẽ tự động đóng và mở lại cửa sổ kích hoạt bản quyền.
                      </p>
                    </div>
                    <button
                      onClick={() => setShowLogoutModal(true)}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg transition-colors flex-shrink-0"
                    >
                      Đăng xuất
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
  );

  return (
    <>
      {inline ? (
        cardContent
      ) : (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[9000] flex items-center justify-center p-4"
          onClick={onClose}
        >
          {cardContent}
        </div>
      )}

      {/* Logout confirm modal */}
      {showLogoutModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-[9999] p-4"
          onClick={() => setShowLogoutModal(false)}
        >
          <div
            className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🔐</span>
              <h3 className="text-base font-semibold text-foreground">Đăng xuất bản quyền</h3>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Bạn muốn xử lý dữ liệu hiện tại (tin nhắn, tài khoản chat và CRM) như thế nào sau khi đăng xuất bản quyền?
            </p>
            <div className="space-y-2.5 pt-2">
              <button
                onClick={async () => {
                  setShowLogoutModal(false);
                  try {
                    await window.licenseAPI.logout({ clearData: false });
                  } catch (err: any) {
                    showNotification('Không thể đăng xuất bản quyền: ' + err.message, 'error');
                  }
                }}
                className="w-full py-2.5 px-4 bg-muted hover:bg-accent text-foreground font-semibold rounded-xl border border-border transition-colors text-xs text-center"
              >
                💾 Chỉ đăng xuất (Giữ lại dữ liệu)
              </button>
              <button
                onClick={async () => {
                  setShowLogoutModal(false);
                  try {
                    await window.licenseAPI.logout({ clearData: true });
                  } catch (err: any) {
                    showNotification('Không thể đăng xuất bản quyền: ' + err.message, 'error');
                  }
                }}
                className="w-full py-2.5 px-4 bg-red-950/40 hover:bg-red-900/40 text-red-400 hover:text-red-300 font-semibold rounded-xl border border-red-500/30 transition-colors text-xs text-center"
              >
                🗑️ Đăng xuất &amp; Xóa sạch dữ liệu (Cảnh báo nguy hiểm)
              </button>
              <button
                onClick={() => setShowLogoutModal(false)}
                className="w-full py-2 px-4 bg-transparent hover:bg-gray-750 text-muted-foreground hover:text-foreground/80 transition-colors text-[10px] text-center"
              >
                Hủy bỏ
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
