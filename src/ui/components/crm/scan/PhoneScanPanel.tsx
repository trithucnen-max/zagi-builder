import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccountStore } from '@/store/accounts/accountStore';
import { useAppStore } from '@/store/app/appStore';
import { useCRMStore } from '@/store/crm/crmStore';
import ipc from '@/lib/ipc';
import { Button } from '@/components/ui';
import CreateScanBatchModal from './CreateScanBatchModal';
import ScanResultTable from './ScanResultTable';
import ExportExcelColumnModal from './ExportExcelColumnModal';
import ScanStatsTab from './ScanStatsTab';
import ScanHistoryTab from './ScanHistoryTab';
import type {
  CreatePhoneScanBatchInput,
  PhoneScanAccountLimitStatus,
  PhoneScanBatch,
  PhoneScanItem,
  PhoneScanOverallStats,
} from '../../../../shared/crm/phoneScanTypes';

interface PhoneScanPanelProps {
  localLabels: Array<{ id: number; name: string; color?: string }>;
  onCampaignCreated?: () => void;
}

type SubTab = 'queue' | 'stats' | 'history';

const PAGE_SIZE = 50;

export default function PhoneScanPanel({ localLabels, onCampaignCreated }: PhoneScanPanelProps) {
  const { accounts, activeAccountId } = useAccountStore();
  const { showNotification } = useAppStore();
  const crmStore = useCRMStore();

  const [subTab, setSubTab] = useState<SubTab>('queue');
  const [batches, setBatches] = useState<PhoneScanBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [items, setItems] = useState<PhoneScanItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loadingItems, setLoadingItems] = useState(false);

  const [stats, setStats] = useState<PhoneScanOverallStats | null>(null);
  const [accountLimits, setAccountLimits] = useState<PhoneScanAccountLimitStatus[]>([]);
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string }>>([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportItems, setExportItems] = useState<PhoneScanItem[]>([]);

  const zaloAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !a.channel || a.channel === 'zalo')
        .map((a) => ({ accountId: String(a.zalo_id), displayName: a.display_name || a.phone || String(a.zalo_id) })),
    [accounts]
  );

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) || null,
    [batches, selectedBatchId]
  );

  const loadBatchesAndStats = useCallback(async () => {
    try {
      const [batchesRes, statsRes, limitRes] = await Promise.all([
        ipc.crm?.getPhoneScanBatches?.(),
        ipc.crm?.getPhoneScanOverallStats?.(),
        ipc.crm?.getPhoneScanLimitStatus?.(),
      ]);
      if (batchesRes?.success) {
        const list = (batchesRes.batches || []) as PhoneScanBatch[];
        setBatches(list);
        setSelectedBatchId((prev) => (prev && list.some((b) => b.id === prev) ? prev : list[0]?.id ?? null));
      }
      if (statsRes?.success && statsRes.stats) setStats(statsRes.stats);
      if (limitRes?.success) setAccountLimits(limitRes.accounts || []);
    } catch {}
  }, []);

  const loadItems = useCallback(async () => {
    if (!selectedBatchId) {
      setItems([]);
      setTotalItems(0);
      return;
    }
    setLoadingItems(true);
    try {
      const res = await ipc.crm?.getPhoneScanItems?.({
        batchId: selectedBatchId,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        status: statusFilter,
        search,
      });
      if (res?.success) {
        setItems(res.items || []);
        setTotalItems(res.total || 0);
      }
    } finally {
      setLoadingItems(false);
    }
  }, [selectedBatchId, page, statusFilter, search]);

  useEffect(() => {
    loadBatchesAndStats();
    // Best-effort load workflows for CreateScanBatchModal
    (window as any).electronAPI?.workflow?.list?.().then((res: any) => {
      const list = Array.isArray(res) ? res : res?.workflows || [];
      setWorkflows(list.map((w: any) => ({ id: String(w.id), name: String(w.name || w.id) })));
    }).catch(() => {});
  }, [loadBatchesAndStats]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  // Realtime updates from main process PhoneScanService
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (!api?.on) return;
    const unsub = api.on('crm:phoneScanUpdate', () => {
      loadBatchesAndStats();
      loadItems();
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [loadBatchesAndStats, loadItems]);

  const handleCreateBatch = async (input: CreatePhoneScanBatchInput): Promise<{ ok: boolean; error?: string }> => {
    const createFn = ipc.crm?.createPhoneScanBatch;
    if (typeof createFn !== 'function') {
      const msg = 'Tiến trình Electron chưa nạp bản build mới (preload/IPC). Vui lòng tắt và mở lại Zagi-v4-Dev (npm run dev).';
      showNotification(msg, 'error');
      return { ok: false, error: msg };
    }
    const res = await createFn(input);
    if (res?.success) {
      showNotification(
        `Đã tạo đợt quét (${res.totalInserted} số${res.duplicateCount ? `, bỏ trùng ${res.duplicateCount}` : ''})`,
        'success'
      );
      if (res.batchId) setSelectedBatchId(res.batchId);
      setPage(0);
      await loadBatchesAndStats();
      return { ok: true };
    } else {
      const msg = res?.error || 'Không tạo được đợt quét';
      showNotification(msg, 'error');
      return { ok: false, error: msg };
    }
  };

  const handleToggleBatchStatus = async (batch: PhoneScanBatch) => {
    const nextStatus = batch.status === 'active' || batch.status === 'queued' ? 'paused' : 'active';
    const res = await ipc.crm?.updatePhoneScanBatchStatus?.({ batchId: batch.id, status: nextStatus });
    if (res?.success) {
      await loadBatchesAndStats();
    } else {
      showNotification(res?.error || 'Cập nhật trạng thái thất bại', 'error');
    }
  };

  const handleDeleteBatch = async (batchId: number) => {
    const res = await ipc.crm?.deletePhoneScanBatch?.({ batchId });
    if (res?.success) {
      showNotification('Đã xoá đợt quét', 'info');
      await loadBatchesAndStats();
    }
  };

  const handleOpenExport = async () => {
    if (!selectedBatch) return;
    const res = await ipc.crm?.getPhoneScanItems?.({
      batchId: selectedBatch.id,
      limit: 500,
      offset: 0,
      status: statusFilter,
      search,
    });
    setExportItems(res?.items || items);
    setShowExportModal(true);
  };

  const handleCreateDraftCampaign = async (batch: PhoneScanBatch) => {
    const ownerAccountId = activeAccountId || zaloAccounts[0]?.accountId;
    if (!ownerAccountId) {
      showNotification('Vui lòng chọn một tài khoản Zalo trước khi tạo chiến dịch.', 'warning');
      return;
    }
    const res = await ipc.crm?.createDraftCampaignFromPhoneScan?.({
      batchId: batch.id,
      ownerAccountId,
    });
    if (res?.success) {
      showNotification(`Đã tạo chiến dịch nháp "${res.name}" (${res.contactsAdded} liên hệ)`, 'success');
      onCampaignCreated?.();
      crmStore.setTab('campaigns');
    } else {
      showNotification(res?.error || 'Không tạo được chiến dịch nháp', 'error');
    }
  };

  const handleClearCooldown = async (accountId: string) => {
    const res = await ipc.crm?.clearPhoneScanAccountCooldown?.({ accountId });
    if (res?.success) {
      showNotification('Đã xoá thời gian nghỉ của tài khoản', 'success');
      await loadBatchesAndStats();
    }
  };

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Sub-header */}
      <div className="px-5 py-2.5 border-b border-border bg-card flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-muted rounded-md p-0.5">
          {([
            ['queue', 'Quét & Hàng đợi'],
            ['stats', 'Thống kê & Quota'],
            ['history', 'Lịch sử quét'],
          ] as Array<[SubTab, string]>).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                subTab === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => ipc.crm?.startPhoneScanImmediate?.()}>
            Quét ngay
          </Button>
          <Button size="sm" onClick={() => setShowCreateModal(true)}>
            + Tạo đợt quét SĐT
          </Button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-hidden">
        {subTab === 'queue' && (
          <div className="flex h-full">
            {/* Left: Batch queue */}
            <div className="w-80 border-r border-border bg-card flex flex-col">
              <div className="px-3 py-2 border-b border-border text-xs font-semibold text-muted-foreground flex justify-between">
                <span>Hàng đợi đợt quét ({batches.length})</span>
                <span>1 đợt chạy / lúc</span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border">
                {batches.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    Chưa có đợt quét nào. Nhấn &ldquo;+ Tạo đợt quét SĐT&rdquo; để bắt đầu.
                  </div>
                ) : (
                  batches.map((b) => {
                    const active = b.id === selectedBatchId;
                    const pct = b.total_count > 0 ? Math.round((b.scanned_count / b.total_count) * 100) : 100;
                    return (
                      <div
                        key={b.id}
                        onClick={() => {
                          setSelectedBatchId(b.id);
                          setPage(0);
                        }}
                        className={`p-3 cursor-pointer transition-colors ${
                          active ? 'bg-blue-500/10 border-l-2 border-l-blue-500' : 'hover:bg-muted/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground truncate">{b.name}</span>
                          <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                            {b.status}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-muted rounded-full mt-2 overflow-hidden">
                          <div className="h-full bg-blue-500 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1.5">
                          <span>
                            {b.scanned_count}/{b.total_count} ·{' '}
                            <span className="text-emerald-500">{b.found_count} có Zalo</span>
                          </span>
                          <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                            {b.status !== 'completed' && (
                              <button
                                onClick={() => handleToggleBatchStatus(b)}
                                className="px-1.5 py-0.5 rounded border border-border hover:bg-muted text-[10px]"
                              >
                                {b.status === 'active' || b.status === 'queued' ? 'Tạm dừng' : 'Chạy'}
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteBatch(b.id)}
                              className="px-1.5 py-0.5 rounded border border-border hover:bg-red-500/10 text-red-500 text-[10px]"
                            >
                              Xoá
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Selected batch results */}
            <div className="flex-1 overflow-hidden">
              {selectedBatch ? (
                <ScanResultTable
                  batch={selectedBatch}
                  items={items}
                  total={totalItems}
                  page={page}
                  pageSize={PAGE_SIZE}
                  statusFilter={statusFilter}
                  search={search}
                  loading={loadingItems}
                  onStatusFilterChange={(st) => {
                    setStatusFilter(st);
                    setPage(0);
                  }}
                  onSearchChange={(q) => {
                    setSearch(q);
                    setPage(0);
                  }}
                  onPageChange={setPage}
                  onExportClick={handleOpenExport}
                  onCreateCampaignClick={() => handleCreateDraftCampaign(selectedBatch)}
                />
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  Chọn một đợt quét bên trái để xem chi tiết kết quả.
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'stats' && (
          <ScanStatsTab
            stats={stats}
            accountLimits={accountLimits}
            onRefresh={loadBatchesAndStats}
            onClearCooldown={handleClearCooldown}
          />
        )}

        {subTab === 'history' && (
          <ScanHistoryTab
            batches={batches}
            onSelectBatch={(id) => {
              setSelectedBatchId(id);
              setSubTab('queue');
              setPage(0);
            }}
            onCreateCampaign={handleCreateDraftCampaign}
            onDeleteBatch={handleDeleteBatch}
          />
        )}
      </div>

      {/* Modals */}
      <CreateScanBatchModal
        open={showCreateModal}
        accounts={zaloAccounts}
        localLabels={localLabels}
        workflows={workflows}
        onClose={() => setShowCreateModal(false)}
        onSubmit={handleCreateBatch}
      />

      {selectedBatch && (
        <ExportExcelColumnModal
          open={showExportModal}
          batchName={selectedBatch.name}
          items={exportItems}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}
