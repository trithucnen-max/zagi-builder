import React, { useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import type { PhoneScanItem } from '../../../../shared/crm/phoneScanTypes';

export interface ExportColumnDef {
  key: string;
  label: string;
  defaultChecked: boolean;
  getValue: (item: PhoneScanItem) => string;
}

const STATUS_LABELS: Record<string, string> = {
  found: 'Tìm thấy',
  not_found: 'Không tìm thấy',
  pending: 'Đang chờ',
  scanning: 'Đang quét',
  error: 'Lỗi',
};

export const EXPORT_COLUMNS: ExportColumnDef[] = [
  { key: 'phone', label: 'SĐT gốc', defaultChecked: true, getValue: (it) => it.phone || '' },
  { key: 'phone_normalized', label: 'SĐT chuẩn hoá', defaultChecked: true, getValue: (it) => it.phone_normalized || '' },
  { key: 'status', label: 'Trạng thái', defaultChecked: true, getValue: (it) => STATUS_LABELS[it.status] || it.status },
  { key: 'contact_uid', label: 'Zalo UID', defaultChecked: true, getValue: (it) => it.contact_uid || '' },
  { key: 'contact_name', label: 'Tên Zalo', defaultChecked: true, getValue: (it) => it.contact_name || '' },
  { key: 'real_name', label: 'Tên thật (file)', defaultChecked: false, getValue: (it) => it.real_name || '' },
  { key: 'scanned_by_account_id', label: 'Tài khoản quét', defaultChecked: false, getValue: (it) => it.scanned_by_account_id || '' },
  {
    key: 'scanned_at',
    label: 'Thời gian quét',
    defaultChecked: true,
    getValue: (it) => (it.scanned_at ? new Date(it.scanned_at).toLocaleString('vi-VN') : ''),
  },
  { key: 'error_msg', label: 'Ghi chú / Lỗi', defaultChecked: true, getValue: (it) => it.error_msg || '' },
];

function escapeCsvCell(val: string): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

interface ExportExcelColumnModalProps {
  open: boolean;
  batchName: string;
  items: PhoneScanItem[];
  onClose: () => void;
}

export default function ExportExcelColumnModal({ open, batchName, items, onClose }: ExportExcelColumnModalProps) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(EXPORT_COLUMNS.filter((c) => c.defaultChecked).map((c) => c.key))
  );

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = () => {
    const cols = EXPORT_COLUMNS.filter((c) => selected.has(c.key));
    if (cols.length === 0) return;

    const header = cols.map((c) => escapeCsvCell(c.label)).join(',');
    const rows = items.map((item) => cols.map((c) => escapeCsvCell(c.getValue(item))).join(','));
    const csv = '\uFEFF' + [header, ...rows].join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (batchName || 'phone_scan').replace(/[^\w\u00C0-\u1EF9-]+/g, '_');
    a.href = url;
    a.download = `${safeName}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onClose();
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <div className="p-5 max-w-md w-full bg-card text-foreground rounded-lg border border-border">
        <h3 className="text-sm font-semibold mb-1">Xuất Excel / CSV (chọn cột)</h3>
        <p className="text-xs text-muted-foreground mb-4">
          Đợt quét: <span className="font-medium text-foreground">{batchName}</span> ({items.length} dòng)
        </p>

        <div className="grid grid-cols-2 gap-2 mb-5">
          {EXPORT_COLUMNS.map((col) => (
            <label
              key={col.key}
              className="flex items-center gap-2 text-xs p-2 rounded border border-border hover:bg-muted/50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={selected.has(col.key)}
                onChange={() => toggle(col.key)}
                className="rounded border-border"
              />
              <span>{col.label}</span>
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Huỷ
          </Button>
          <Button size="sm" onClick={handleExport} disabled={selected.size === 0 || items.length === 0}>
            Tải file (.csv)
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
