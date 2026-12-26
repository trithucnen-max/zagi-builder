import React from 'react';
import { Button } from '@/components/ui';
import type { PhoneScanAccountLimitStatus, PhoneScanOverallStats } from '../../../../shared/crm/phoneScanTypes';

interface ScanStatsTabProps {
  stats: PhoneScanOverallStats | null;
  accountLimits: PhoneScanAccountLimitStatus[];
  onRefresh: () => void;
  onClearCooldown: (accountId: string) => void;
}

export default function ScanStatsTab({ stats, accountLimits, onRefresh, onClearCooldown }: ScanStatsTabProps) {
  const kpis = [
    { label: 'Tổng đợt quét', value: stats?.totalBatches ?? 0, sub: `${stats?.activeBatches ?? 0} đang chạy · ${stats?.queuedBatches ?? 0} chờ` },
    { label: 'Tổng SĐT', value: stats?.totalPhones ?? 0, sub: `${stats?.pendingPhones ?? 0} đang chờ quét` },
    { label: 'Tìm thấy Zalo', value: stats?.foundPhones ?? 0, sub: `Tỷ lệ ${stats?.foundRate ?? 0}%`, accent: 'text-emerald-500' },
    { label: 'Không thấy / Lỗi', value: (stats?.notFoundPhones ?? 0) + (stats?.errorPhones ?? 0), sub: `${stats?.notFoundPhones ?? 0} không thấy · ${stats?.errorPhones ?? 0} lỗi`, accent: 'text-amber-500' },
  ];

  return (
    <div className="p-5 space-y-5 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Thống kê & Hạn mức chống khoá (Anti-Ban)</h3>
          <p className="text-xs text-muted-foreground">
            Chuẩn an toàn: 5 số/request · giãn 90–120s/nick · tự chuyển Single 60 phút khi chạm -216 · nghỉ 3 phút khi gặp 50004
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh}>
          Làm mới
        </Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="p-4 rounded-lg border border-border bg-card">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={`text-2xl font-bold mt-1 ${k.accent || 'text-foreground'}`}>
              {k.value.toLocaleString('vi-VN')}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Per-account Quota & Anti-Ban status */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Trạng thái hạn mức từng tài khoản Zalo</span>
          <span className="text-[11px] text-muted-foreground">{accountLimits.length} tài khoản</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Tài khoản</th>
                <th className="text-left px-4 py-2 font-medium">Kết nối</th>
                <th className="text-left px-4 py-2 font-medium">Hôm nay</th>
                <th className="text-left px-4 py-2 font-medium">1 giờ qua</th>
                <th className="text-left px-4 py-2 font-medium">Chế độ API</th>
                <th className="text-left px-4 py-2 font-medium">Trạng thái</th>
                <th className="text-right px-4 py-2 font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accountLimits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                    Chưa có tài khoản Zalo nào đang kích hoạt.
                  </td>
                </tr>
              ) : (
                accountLimits.map((acc) => (
                  <tr key={acc.accountId} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-medium text-foreground">{acc.displayName}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 ${acc.online ? 'text-emerald-500' : 'text-muted-foreground'}`}>
                        <span className={`w-2 h-2 rounded-full ${acc.online ? 'bg-emerald-500' : 'bg-muted-foreground/50'}`} />
                        {acc.online ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {acc.todayScanned} / {acc.dailyLimit}
                    </td>
                    <td className="px-4 py-2.5">
                      {acc.hourlyScanned} / {acc.hourlyLimit}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        acc.bulkMode === 'bulk'
                          ? 'bg-blue-500/15 text-blue-500'
                          : 'bg-amber-500/15 text-amber-500'
                      }`}>
                        {acc.bulkMode === 'bulk' ? 'Bulk (5 số)' : 'Single (1 số)'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {acc.pausedUntil ? (
                        <span className="text-amber-500">
                          Nghỉ đến {new Date(acc.pausedUntil).toLocaleTimeString('vi-VN')} ({acc.pauseReason || 'cooldown'})
                        </span>
                      ) : (
                        <span className="text-emerald-500">Sẵn sàng</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {acc.pausedUntil && (
                        <Button variant="outline" size="sm" onClick={() => onClearCooldown(acc.accountId)}>
                          Mở khoá ngay
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Breakdown by account */}
      {stats && stats.byAccount.length > 0 && (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b border-border text-xs font-semibold text-foreground">
            Hiệu quả quét theo tài khoản
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Tài khoản ID</th>
                  <th className="text-right px-4 py-2 font-medium">Đã quét</th>
                  <th className="text-right px-4 py-2 font-medium">Tìm thấy</th>
                  <th className="text-right px-4 py-2 font-medium">Không thấy</th>
                  <th className="text-right px-4 py-2 font-medium">Lỗi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {stats.byAccount.map((row) => (
                  <tr key={row.accountId} className="hover:bg-muted/30">
                    <td className="px-4 py-2 font-medium">{row.accountId}</td>
                    <td className="px-4 py-2 text-right">{row.scanned}</td>
                    <td className="px-4 py-2 text-right text-emerald-500 font-medium">{row.found}</td>
                    <td className="px-4 py-2 text-right text-muted-foreground">{row.notFound}</td>
                    <td className="px-4 py-2 text-right text-red-500">{row.error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
