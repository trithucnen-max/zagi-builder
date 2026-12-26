import React from 'react';
import { Button } from '@/components/ui';
import type { PhoneScanBatch } from '../../../../shared/crm/phoneScanTypes';

interface ScanHistoryTabProps {
  batches: PhoneScanBatch[];
  onSelectBatch: (batchId: number) => void;
  onCreateCampaign: (batch: PhoneScanBatch) => void;
  onDeleteBatch: (batchId: number) => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'Đang chạy', cls: 'bg-emerald-500/15 text-emerald-500' },
  queued: { label: 'Hàng đợi', cls: 'bg-blue-500/15 text-blue-500' },
  paused: { label: 'Tạm dừng', cls: 'bg-amber-500/15 text-amber-500' },
  completed: { label: 'Hoàn thành', cls: 'bg-muted text-muted-foreground' },
};

export default function ScanHistoryTab({
  batches,
  onSelectBatch,
  onCreateCampaign,
  onDeleteBatch,
}: ScanHistoryTabProps) {
  return (
    <div className="p-5 overflow-y-auto h-full">
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Lịch sử toàn bộ các đợt quét SĐT</span>
          <span className="text-[11px] text-muted-foreground">{batches.length} đợt</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2 font-medium">Tên đợt</th>
                <th className="text-left px-4 py-2 font-medium">Trạng thái</th>
                <th className="text-right px-4 py-2 font-medium">Tiến độ</th>
                <th className="text-right px-4 py-2 font-medium">Tìm thấy</th>
                <th className="text-right px-4 py-2 font-medium">Không thấy</th>
                <th className="text-right px-4 py-2 font-medium">Lỗi</th>
                <th className="text-left px-4 py-2 font-medium">Ngày tạo</th>
                <th className="text-right px-4 py-2 font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    Chưa có đợt quét nào.
                  </td>
                </tr>
              ) : (
                batches.map((b) => {
                  const badge = STATUS_BADGE[b.status] || STATUS_BADGE.completed;
                  const pct = b.total_count > 0 ? Math.round((b.scanned_count / b.total_count) * 100) : 100;
                  return (
                    <tr key={b.id} className="hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        <button className="hover:underline text-left" onClick={() => onSelectBatch(b.id)}>
                          {b.name}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {b.scanned_count}/{b.total_count} ({pct}%)
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-500 font-medium">{b.found_count}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{b.not_found_count}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">{b.error_count}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {new Date(b.created_at).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-1.5">
                        <Button variant="outline" size="sm" onClick={() => onSelectBatch(b.id)}>
                          Xem
                        </Button>
                        {b.found_count > 0 && (
                          <Button variant="outline" size="sm" onClick={() => onCreateCampaign(b)}>
                            Tạo chiến dịch nháp
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" className="text-red-500" onClick={() => onDeleteBatch(b.id)}>
                          Xoá
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
