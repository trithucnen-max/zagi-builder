import React, { useMemo, useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import type { CreatePhoneScanBatchInput, PhoneScanPhoneInput } from '../../../../shared/crm/phoneScanTypes';

interface AccountOption {
  accountId: string;
  displayName: string;
}

interface LabelOption {
  id: number;
  name: string;
  color?: string;
}

interface WorkflowOption {
  id: string;
  name: string;
}

interface CreateScanBatchModalProps {
  open: boolean;
  accounts: AccountOption[];
  localLabels: LabelOption[];
  workflows: WorkflowOption[];
  onClose: () => void;
  onSubmit: (input: CreatePhoneScanBatchInput) => Promise<{ ok: boolean; error?: string }>;
}

function parsePhonesText(raw: string): PhoneScanPhoneInput[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const result: PhoneScanPhoneInput[] = [];
  for (const line of lines) {
    // Support "0901234567, Nguyen Van A" or "0901234567\tNguyen Van A" or plain phone
    const parts = line.split(/[,\t;]+/).map((p) => p.trim());
    const phoneCandidate = parts.find((p) => /\d{8,15}/.test(p.replace(/[\s.\-+()]/g, '')));
    if (!phoneCandidate) continue;
    const nameCandidate = parts.find((p) => p !== phoneCandidate && p.length > 0) || null;
    result.push({ phone: phoneCandidate, realName: nameCandidate, fullNameRaw: nameCandidate });
  }
  return result;
}

export default function CreateScanBatchModal({
  open,
  accounts,
  localLabels,
  workflows,
  onClose,
  onSubmit,
}: CreateScanBatchModalProps) {
  const [name, setName] = useState(`Đợt quét ${new Date().toLocaleDateString('vi-VN')}`);
  const [rawPhones, setRawPhones] = useState('');
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    accounts.forEach((a) => {
      init[a.accountId] = Math.round(100 / Math.max(1, accounts.length));
    });
    return init;
  });
  const [dailyLimit, setDailyLimit] = useState(100);
  const [hourlyLimit, setHourlyLimit] = useState(30);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [skipCrmExisting, setSkipCrmExisting] = useState(true);
  const [updateZaloAlias, setUpdateZaloAlias] = useState(false);
  const [autoWorkflowId, setAutoWorkflowId] = useState('');
  const [startImmediately, setStartImmediately] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedPhones = useMemo(() => parsePhonesText(rawPhones), [rawPhones]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawPhones((prev) => (prev ? `${prev}\n${text}` : text));
    e.target.value = '';
  };

  const toggleAccount = (accountId: string) => {
    setSelectedAccounts((prev) => {
      const next = { ...prev };
      if (accountId in next) delete next[accountId];
      else next[accountId] = 50;
      return next;
    });
  };

  const toggleTag = (id: number) => {
    setSelectedTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async () => {
    if (!name.trim() || parsedPhones.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const assignedEntries = Object.entries(selectedAccounts).filter(([, w]) => w > 0);
      const assignedAccountId =
        assignedEntries.length > 0
          ? assignedEntries.map(([id, w]) => `${id}:${w}`).join(',')
          : null;

      const res = await onSubmit({
        name: name.trim(),
        channel: 'zalo',
        assignedAccountId,
        autoTagIds: selectedTagIds,
        dailyLimit,
        hourlyLimit,
        skipCrmExisting,
        updateZaloAlias,
        autoWorkflowId: autoWorkflowId || null,
        status: startImmediately ? 'active' : 'paused',
        phones: parsedPhones,
      });
      if (res.ok) {
        onClose();
      } else {
        setErrorMsg(res.error || 'Không tạo được đợt quét.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Đã xảy ra lỗi khi tạo đợt quét.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <div className="p-5 max-w-2xl w-full max-h-[88vh] overflow-y-auto bg-card text-foreground rounded-lg border border-border space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Tạo đợt quét SĐT mới</h3>
          <p className="text-xs text-muted-foreground">
            Nhập danh sách số điện thoại hoặc tải file CSV/TXT. Hệ thống tự lọc trùng và áp dụng giãn cách chống khoá.
          </p>
        </div>

        {/* Batch name */}
        <div>
          <label className="block text-xs font-medium mb-1">Tên đợt quét</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-1.5 text-xs rounded-md border border-border bg-background"
            placeholder="VD: Khách tiềm năng tháng 12"
          />
        </div>

        {/* Phone input + file upload */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium">
              Danh sách SĐT ({parsedPhones.length} số hợp lệ)
            </label>
            <label className="text-xs text-blue-500 hover:underline cursor-pointer">
              + Tải file .csv / .txt
              <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          <textarea
            rows={5}
            value={rawPhones}
            onChange={(e) => setRawPhones(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-md border border-border bg-background"
            placeholder={'0901234567\n0987654321, Nguyễn Văn A\n84912345678'}
          />
        </div>

        {/* Account weights */}
        {accounts.length > 0 && (
          <div>
            <label className="block text-xs font-medium mb-1.5">
              Tài khoản Zalo tham gia & tỷ lệ chia tải (%)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {accounts.map((acc) => {
                const checked = acc.accountId in selectedAccounts;
                return (
                  <div
                    key={acc.accountId}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-border text-xs"
                  >
                    <label className="flex items-center gap-2 cursor-pointer truncate">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAccount(acc.accountId)}
                      />
                      <span className="truncate">{acc.displayName}</span>
                    </label>
                    {checked && (
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={selectedAccounts[acc.accountId]}
                        onChange={(e) =>
                          setSelectedAccounts((prev) => ({
                            ...prev,
                            [acc.accountId]: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-16 px-2 py-0.5 text-right rounded border border-border bg-background"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Limits */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Giới hạn / ngày / nick</label>
            <input
              type="number"
              min={1}
              max={500}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(Math.max(1, Number(e.target.value) || 100))}
              className="w-full px-3 py-1.5 text-xs rounded-md border border-border bg-background"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Giới hạn / giờ / nick</label>
            <input
              type="number"
              min={1}
              max={100}
              value={hourlyLimit}
              onChange={(e) => setHourlyLimit(Math.max(1, Number(e.target.value) || 30))}
              className="w-full px-3 py-1.5 text-xs rounded-md border border-border bg-background"
            />
          </div>
        </div>

        {/* Auto-tags */}
        {localLabels.length > 0 && (
          <div>
            <label className="block text-xs font-medium mb-1.5">Tự động gắn nhãn khi tìm thấy</label>
            <div className="flex flex-wrap gap-1.5">
              {localLabels.map((lbl) => {
                const active = selectedTagIds.includes(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() => toggleTag(lbl.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    {lbl.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Workflow */}
        {workflows.length > 0 && (
          <div>
            <label className="block text-xs font-medium mb-1">Kích hoạt Workflow khi tìm thấy (tuỳ chọn)</label>
            <select
              value={autoWorkflowId}
              onChange={(e) => setAutoWorkflowId(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-md border border-border bg-background"
            >
              <option value="">-- Không chạy workflow --</option>
              {workflows.map((wf) => (
                <option key={wf.id} value={wf.id}>
                  {wf.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Options */}
        <div className="space-y-1.5 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipCrmExisting}
              onChange={(e) => setSkipCrmExisting(e.target.checked)}
            />
            <span>Bỏ qua các SĐT đã có sẵn trong danh bạ CRM</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={updateZaloAlias}
              onChange={(e) => setUpdateZaloAlias(e.target.checked)}
            />
            <span>Tự đổi tên gợi nhớ theo mẫu &lt;Tên đợt&gt; - &lt;Tên Zalo&gt; - &lt;SĐT&gt;</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={startImmediately}
              onChange={(e) => setStartImmediately(e.target.checked)}
            />
            <span>Bắt đầu quét ngay (nếu đang có đợt chạy sẽ tự xếp vào hàng đợi)</span>
          </label>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-500">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Huỷ
          </Button>
          <Button size="sm" onClick={handleCreate} disabled={submitting || !name.trim() || parsedPhones.length === 0}>
            {submitting ? 'Đang tạo...' : `Tạo đợt quét (${parsedPhones.length} số)`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
