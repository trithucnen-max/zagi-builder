import React from 'react';
import { Button } from '@/components/ui';
import type { PhoneScanBatch, PhoneScanItem } from '../../../../shared/crm/phoneScanTypes';

interface ScanResultTableProps {
  batch: PhoneScanBatch;
  items: PhoneScanItem[];
  total: number;
  page: number;
  pageSize: number;
  statusFilter: string;
  search: string;
  loading: boolean;
  onStatusFilterChange: (status: string) => void;
  onSearchChange: (search: string) => void;
  onPageChange: (page: number) => void;
  onExportClick: () => void;
  onCreateCampaignClick: () => void;
}

const ITEM_STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  found: { label: 'Tìm thấy', cls: 'bg-emerald-500/15 text-emerald-500' },
  not_found: { label: 'Không thấy', cls: 'bg-muted text-muted-foreground' },
  pending: { label: 'Chờ quét', cls: 'bg-blue-500/15 text-blue-500' },
  scanning: { label: 'Đang quét', cls: 'bg-amber-500/15 text-amber-500' },
  error: { label: 'Lỗi', cls: 'bg-red-500/15 text-red-500' },
};

export default function ScanResultTable({
  batch,
  items,
  total,
  page,
  pageSize,
  statusFilter,
  search,
  loading,
  onStatusFilterChange,
  onSearchChange,
  onPageChange,
  onExportClick,
  onCreateCampaignClick,
}: ScanResultTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pct = batch.total_count > 0 ? Math.round((batch.scanned_count / batch.total_count) * 100) : 0;

  return (
    <div className="flex flex-col h-full">
      {/* Batch header & actions */}
      <div className="px-4 py-3 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-foreground">{batch.name}</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            Tiến độ: {batch.scanned_count}/{batch.total_count} ({pct}%) ·{' '}
            <span className="text-emerald-500 font-medium">{batch.found_count} tìm thấy</span> ·{' '}
            <span>{batch.not_found_count} không thấy</span> ·{' '}
            <span className="text-red-500">{batch.error_count} lỗi</span>
            {batch.duplicate_count > 0 ? ` · bỏ trùng ${batch.duplicate_count}` : ''}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onExportClick} disabled={batch.total_count === 0}>
            Xuất Excel
          </Button>
          <Button size="sm" onClick={onCreateCampaignClick} disabled={batch.found_count === 0}>
            Tạo chiến dịch nháp ({batch.found_count})
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="px-4 py-2 border-b border-border flex flex-wrap items-center gap-2 bg-muted/20">
        {(['all', 'found', 'not_found', 'pending', 'error'] as const).map((st) => (
          <button
            key={st}
            onClick={() => onStatusFilterChange(st)}
            className={`px-2.5 py-1 rounded text-xs transition-colors ${
              statusFilter === st
                ? 'bg-blue-600 text-white'
                : 'bg-background text-muted-foreground border border-border hover:text-foreground'
            }`}
          >
            {st === 'all' ? 'Tất cả' : ITEM_STATUS_STYLE[st]?.label || st}
          </button>
        ))}
        <div className="flex-1" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Tìm SĐT hoặc tên..."
          className="px-2.5 py-1 text-xs rounded border border-border bg-background w-52"
        />
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground sticky top-0">
            <tr>
              <th className="text-left px-3 py-2 font-medium">SĐT</th>
              <th className="text-left px-3 py-2 font-medium">Trạng thái</th>
              <th className="text-left px-3 py-2 font-medium">Tên Zalo / UID</th>
              <th className="text-left px-3 py-2 font-medium">Ghi chú</th>
              <th className="text-left px-3 py-2 font-medium">Thời gian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  Không có dòng nào phù hợp bộ lọc.
                </td>
              </tr>
            ) : (
              items.map((it) => {
                const badge = ITEM_STATUS_STYLE[it.status] || ITEM_STATUS_STYLE.pending;
                return (
                  <tr key={it.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono">{it.phone}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {it.contact_uid ? (
                        <div>
                          <div className="font-medium text-foreground">{it.contact_name || it.real_name || '—'}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{it.contact_uid}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground max-w-xs truncate" title={it.error_msg || ''}>
                      {it.error_msg || '—'}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {it.scanned_at ? new Date(it.scanned_at).toLocaleTimeString('vi-VN') : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="px-4 py-2 border-t border-border bg-card flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Tổng {total.toLocaleString('vi-VN')} dòng · Trang {page + 1}/{totalPages}
        </span>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
            Trước
          </Button>
          <Button variant="outline" size="sm" disabled={page + 1 >= totalPages} onClick={() => onPageChange(page + 1)}>
            Sau
          </Button>
        </div>
      </div>
    </div>
  );
}
