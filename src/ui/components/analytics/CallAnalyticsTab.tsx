import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { useAccountStore } from '@/store/accounts/accountStore';
import { useAppStore } from '@/store/app/appStore';
import { useCallTranscriber, type TranscriberEntry } from '@/hooks/plugins/useCallTranscriber';
import ipc from '@/lib/ipc';
import { toLocalMediaUrl } from '@/lib/media/localMedia';
import { csvLine } from '@/lib/app/csvExport';
import UnifiedLabelPickerModal, { type LoadedLabelOption } from '../crm/modals/UnifiedLabelPickerModal';
import { ConfirmDialog } from '../common/ConfirmDialog';

// ── Types ──────────────────────────────────────────────────────────────────────
interface CallTotals {
  total: number;
  answered: number;
  missed: number;
  inbound: number;
  outbound: number;
  totalDuration: number;
}

interface ContactCallRow {
  threadId: string;
  contactName: string;
  avatar: string;
  total: number;
  answered: number;
  missed: number;
  inbound: number;
  outbound: number;
  totalDuration: number;
  recordingCount: number;
}

interface DayCallRow {
  day: string;
  total: number;
  answered: number;
  missed: number;
  inbound: number;
  outbound: number;
  totalDuration: number;
  recordingCount: number;
}

interface CallRecordingItem {
  msgId: string;
  ownerZaloId: string;
  threadId: string;
  contactName: string;
  avatar: string;
  callId: number;
  role: 'caller' | 'callee';
  video: boolean;
  durationSec: number;
  startedAt: number;
  endedAt: number;
  filePath: string;
  fileExists: boolean;
  fileSizeBytes: number;
  transcript: string;
}

interface RecordingStats {
  count: number;
  totalDurationSec: number;
  totalBytes: number;
  callerCount: number;
  calleeCount: number;
  videoCount: number;
}

interface CallReportData {
  byContact: ContactCallRow[];
  byDay: DayCallRow[];
  totals: CallTotals;
  recordings: CallRecordingItem[];
  recordingStats: RecordingStats;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function fmtDuration(secs: number): string {
  if (!secs || secs <= 0) return '0s';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) return `${h}g ${m}p`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fmtDay(dayStr: string): string {
  const parts = dayStr.split('-');
  if (parts.length < 3) return dayStr;
  return `${parts[2]}/${parts[1]}`;
}

function fmtDateTime(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function KPICard({
  icon, label, value, sub, accent = 'blue',
}: {
  icon: string; label: string; value: string | number; sub?: string;
  accent?: 'blue' | 'green' | 'red' | 'amber' | 'violet';
}) {
  const styles = {
    blue:   'border-blue-500/25 bg-blue-500/5',
    green:  'border-emerald-500/25 bg-emerald-500/5',
    red:    'border-rose-500/25 bg-rose-500/5',
    amber:  'border-amber-500/25 bg-amber-500/5',
    violet: 'border-violet-500/30 bg-violet-500/8',
  };
  return (
    <div className={`rounded-xl border p-4 flex flex-col gap-1 bg-card ${styles[accent]} shadow-2xs`}>
      <div className="flex items-center gap-2">
        <span className="text-base">{icon}</span>
        <span className="text-xs text-muted-foreground font-medium">{label}</span>
      </div>
      <span className="text-2xl font-bold text-foreground">{value}</span>
      {sub && <span className="text-[11px] text-muted-foreground">{sub}</span>}
    </div>
  );
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-xl text-xs">
      <p className="text-foreground font-semibold mb-1">{label}</p>
      {payload.map((p: any) => (
        <p key={p.name} style={{ color: p.color }}>
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
interface CallAnalyticsTabProps {
  sinceTs: number;
  untilTs: number;
  zaloIds?: string[];
  refreshKey?: number;
}

export default function CallAnalyticsTab({ sinceTs, untilTs, zaloIds, refreshKey }: CallAnalyticsTabProps) {
  const accounts = useAccountStore(s => s.accounts);
  const allLabelsMap = useAppStore(s => s.labels);
  const showNotification = useAppStore(s => s.showNotification);

  const selectedAccountId = useMemo(() => {
    if (!zaloIds || zaloIds.length === 0 || zaloIds.length > 1) return 'all';
    return zaloIds[0];
  }, [zaloIds]);

  const [data, setData] = useState<CallReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [subTab, setSubTab] = useState<'recordings' | 'contacts'>('recordings');

  // Recording filters
  const [recSearch, setRecSearch] = useState('');
  const [recRoleFilter, setRecRoleFilter] = useState<'all' | 'caller' | 'callee'>('all');
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const recordingsSectionRef = React.useRef<HTMLDivElement>(null);

  // Zagi Call Transcriber (tinyasr) plugin integration — hidden when plugin not installed
  const transcriber = useCallTranscriber();
  const hasTranscriber = transcriber.installed;
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteRecTarget, setDeleteRecTarget] = useState<CallRecordingItem | null>(null);
  const [transcripts, setTranscripts] = useState<Record<string, TranscriberEntry>>({});
  // Transcript & summary blocks start collapsed by default so the recording list stays compact
  const [expandedTranscripts, setExpandedTranscripts] = useState<Record<string, boolean>>({});
  const [expandedSummaries, setExpandedSummaries] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!hasTranscriber || !data?.recordings?.length) return;
    let alive = true;
    for (const rec of data.recordings) {
      if (!rec.filePath || transcripts[rec.msgId]) continue;
      void transcriber.getCached(rec.filePath).then((entry) => {
        if (alive && entry) {
          setTranscripts(prev => (prev[rec.msgId] ? prev : { ...prev, [rec.msgId]: entry }));
        }
      });
    }
    return () => { alive = false; };
  }, [hasTranscriber, data?.recordings, transcriber.getCached]);

  const handleTranscribe = useCallback(async (rec: CallRecordingItem) => {
    if (!rec.filePath) return;
    setBusyKey(`tr:${rec.msgId}`);
    try {
      const entry = await transcriber.transcribe(rec.filePath, rec.contactName || 'Khách hàng');
      setTranscripts(prev => ({ ...prev, [rec.msgId]: entry }));
      setExpandedTranscripts(prev => ({ ...prev, [rec.msgId]: true }));
      showNotification(`Đã chép lời (${entry.elapsedSec}s · ${entry.realtimeFactor}× realtime)`, 'success');
    } catch (err: any) {
      showNotification(err?.message || 'Chép lời thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [transcriber.transcribe, showNotification]);

  const handleRefine = useCallback(async (rec: CallRecordingItem) => {
    const cur = transcripts[rec.msgId]?.text || rec.transcript;
    if (!cur) {
      showNotification('Hãy bấm "Chép lời" trước khi chuẩn hoá.', 'info');
      return;
    }
    setBusyKey(`ref:${rec.msgId}`);
    try {
      const res = await transcriber.refineTranscript(rec.filePath, cur);
      if (res?.mode === 'prompt_only') {
        showNotification('Chưa có AI cục bộ/API Key để chuẩn hoá bản chép lời.', 'info');
        return;
      }
      setTranscripts(prev => ({
        ...prev,
        [rec.msgId]: { ...prev[rec.msgId], text: res?.transcript || cur },
      }));
      setExpandedTranscripts(prev => ({ ...prev, [rec.msgId]: true }));
      showNotification(`Đã chuẩn hoá chép lời bằng ${res?.model || 'AI'}`, 'success');
    } catch (err: any) {
      showNotification(err?.message || 'Chuẩn hoá thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [transcriber.refineTranscript, transcripts, showNotification]);

  const handleSummarize = useCallback(async (rec: CallRecordingItem) => {
    const cur = transcripts[rec.msgId]?.text || rec.transcript;
    if (!cur) {
      showNotification('Hãy bấm "Chép lời" trước khi tóm tắt.', 'info');
      return;
    }
    setBusyKey(`sum:${rec.msgId}`);
    try {
      const res = await transcriber.summarize(rec.filePath, cur);
      const summary = res?.mode === 'prompt_only' ? res.promptText : res?.summary;
      setTranscripts(prev => ({
        ...prev,
        [rec.msgId]: { ...prev[rec.msgId], text: cur, summary, summaryModel: res?.model },
      }));
      setExpandedSummaries(prev => ({ ...prev, [rec.msgId]: true }));
      showNotification(
        res?.mode === 'prompt_only'
          ? 'Chưa có AI cục bộ/API Key — đã tạo prompt sẵn bên dưới!'
          : `Đã tóm tắt bằng ${res?.model || 'AI'}`,
        'success'
      );
    } catch (err: any) {
      showNotification(err?.message || 'Tóm tắt thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [transcriber.summarize, transcripts, showNotification]);

  const handleSaveCrm = useCallback(async (rec: CallRecordingItem) => {
    const cur = transcripts[rec.msgId];
    const text = cur?.text || rec.transcript;
    if (!text || !rec.ownerZaloId || !rec.threadId) return;
    setBusyKey(`crm:${rec.msgId}`);
    try {
      await transcriber.saveCrmNote({
        accountId: rec.ownerZaloId,
        contactId: rec.threadId,
        fileName: `${rec.contactName || 'Cuộc gọi'}`,
        transcript: text,
        summary: cur?.summary && !cur.summary.startsWith('Bạn là trợ lý') ? cur.summary : '',
        durationSec: Math.round(rec.durationSec || 0),
      });
      showNotification('Đã lưu vào Ghi chú CRM của khách!', 'success');
    } catch (err: any) {
      showNotification(err?.message || 'Lưu Ghi chú CRM thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [transcriber.saveCrmNote, transcripts, showNotification]);

  const handleCreateTask = useCallback(async (rec: CallRecordingItem) => {
    const cur = transcripts[rec.msgId];
    const text = cur?.text || rec.transcript;
    if (!text) {
      showNotification('Hãy bấm "Chép lời" trước khi tạo Task.', 'info');
      return;
    }
    setBusyKey(`task:${rec.msgId}`);
    try {
      const res = await transcriber.createTask({
        fileName: `${rec.contactName || 'Cuộc gọi'}`,
        filePath: rec.filePath,
        durationSec: Math.round(rec.durationSec || 0),
        transcript: text,
        summary: cur?.summary && !cur.summary.startsWith('Bạn là trợ lý') ? cur.summary : '',
      });
      showNotification(`Đã tạo Task ERP: "${res?.payload?.title || ''}"`, 'success');
    } catch (err: any) {
      showNotification(err?.message || 'Tạo Task thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [transcriber.createTask, transcripts, showNotification]);

  const handleRevealFile = useCallback(async (rec: CallRecordingItem) => {
    if (!rec.filePath) return;
    try {
      const fn = ipc.file?.showItemInFolder;
      if (fn) {
        const res = await fn(rec.filePath);
        if (res && typeof res === 'object' && res.success === false) {
          throw new Error(res.error || 'Không mở được thư mục.');
        }
        return;
      }
      await ipc.shell?.openPath?.(rec.filePath);
    } catch (err: any) {
      showNotification(err?.message || 'Không mở được thư mục chứa file ghi âm', 'error');
    }
  }, [showNotification]);

  const handleDeleteRecording = useCallback((rec: CallRecordingItem) => {
    setDeleteRecTarget(rec);
  }, []);

  const confirmDeleteRecording = useCallback(async () => {
    const rec = deleteRecTarget;
    if (!rec) return;
    setDeleteRecTarget(null);
    setBusyKey(`del:${rec.msgId}`);
    try {
      await ipc.db?.deleteMessages?.({
        zaloId: rec.ownerZaloId,
        threadId: rec.threadId,
        msgIds: [rec.msgId],
      });
      if (hasTranscriber && rec.filePath) {
        await transcriber.deleteRecordings([rec.filePath], true).catch(() => null);
      }
      setData(prev => prev ? {
        ...prev,
        recordings: prev.recordings.filter(r => r.msgId !== rec.msgId),
        recordingStats: {
          ...prev.recordingStats,
          count: Math.max(0, prev.recordingStats.count - 1),
          totalDurationSec: Math.max(0, prev.recordingStats.totalDurationSec - (rec.durationSec || 0)),
          totalBytes: Math.max(0, prev.recordingStats.totalBytes - (rec.fileSizeBytes || 0)),
        },
      } : prev);
      setTranscripts(prev => {
        if (!prev[rec.msgId]) return prev;
        const next = { ...prev };
        delete next[rec.msgId];
        return next;
      });
      if (playingMsgId === rec.msgId) setPlayingMsgId(null);
      showNotification('Đã xoá đồng bộ bản ghi âm, file âm thanh và bản chép lời.', 'success');
    } catch (err: any) {
      showNotification(err?.message || 'Xoá bản ghi âm thất bại', 'error');
    } finally {
      setBusyKey(null);
    }
  }, [deleteRecTarget, hasTranscriber, transcriber.deleteRecordings, playingMsgId, showNotification]);

  // Label filters
  const [localLabels, setLocalLabels] = useState<any[]>([]);
  const [selectedLocalLabelIds, setSelectedLocalLabelIds] = useState<number[]>([]);
  const [selectedZaloLabelIds, setSelectedZaloLabelIds] = useState<number[]>([]);
  const [showLabelPickerModal, setShowLabelPickerModal] = useState(false);

  // Contact table pagination
  const [contactSearch, setContactSearch] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 30;

  useEffect(() => {
    ipc.db?.getLocalLabels({ zaloId: selectedAccountId === 'all' ? undefined : selectedAccountId })
      .then((res: any) => {
        if (res?.success && res.labels) setLocalLabels(res.labels);
      })
      .catch(() => {});
  }, [selectedAccountId]);

  const availableZaloLabels = useMemo(() => {
    if (selectedAccountId !== 'all') return allLabelsMap[selectedAccountId] || [];
    return Object.values(allLabelsMap).flat();
  }, [allLabelsMap, selectedAccountId]);

  const selectedZaloLabelThreadIds = useMemo(() => {
    const ids = new Set<string>();
    for (const lid of selectedZaloLabelIds) {
      const label = availableZaloLabels.find((l: any) => l.id === lid);
      for (const tid of (label?.conversations || [])) ids.add(tid);
    }
    return Array.from(ids);
  }, [selectedZaloLabelIds, availableZaloLabels]);

  const unifiedLabelOptions: LoadedLabelOption[] = useMemo(() => {
    const localOpts: LoadedLabelOption[] = (localLabels || []).map((l: any) => ({
      value: `local:${l.id}`,
      label: `${l.emoji || '🏷️'} ${l.name} (Local)`,
      source: 'local',
      color: l.color || '#14b8a6',
      textColor: l.text_color || l.textColor || '#ffffff',
      emoji: l.emoji || '🏷️',
      name: l.name,
      pageIds: l.page_ids ? String(l.page_ids).split(',').filter(Boolean) : [],
    }));
    const zaloOpts: LoadedLabelOption[] = (availableZaloLabels || []).map((l: any) => ({
      value: `zalo:${l.zalo_id || l.pageId || selectedAccountId}:${l.id}`,
      label: `${l.emoji || '🏷️'} ${l.text || l.name} (Zalo)`,
      source: 'zalo',
      color: l.color || '#3b82f6',
      textColor: '#ffffff',
      emoji: l.emoji || '🏷️',
      name: l.text || l.name,
      pageId: l.zalo_id || l.pageId || selectedAccountId,
    }));
    return [...localOpts, ...zaloOpts];
  }, [localLabels, availableZaloLabels, selectedAccountId]);

  const selectedUnifiedValues = useMemo(() => {
    const lv = selectedLocalLabelIds.map(id => `local:${id}`);
    const zv = selectedZaloLabelIds.map(id => {
      const opt = unifiedLabelOptions.find(o => o.source === 'zalo' && o.value.endsWith(`:${id}`));
      return opt ? opt.value : `zalo:${selectedAccountId}:${id}`;
    });
    return [...lv, ...zv];
  }, [selectedLocalLabelIds, selectedZaloLabelIds, unifiedLabelOptions, selectedAccountId]);

  const handleUnifiedLabelChange = (vals: string[]) => {
    const nextLocal: number[] = [];
    const nextZalo: number[] = [];
    for (const v of vals) {
      if (v.startsWith('local:')) {
        const id = Number(v.split(':')[1]);
        if (!isNaN(id)) nextLocal.push(id);
      } else if (v.startsWith('zalo:')) {
        const parts = v.split(':');
        const id = Number(parts[parts.length - 1]);
        if (!isNaN(id)) nextZalo.push(id);
      }
    }
    setSelectedLocalLabelIds(nextLocal);
    setSelectedZaloLabelIds(nextZalo);
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const zaloThreadIds = selectedZaloLabelIds.length > 0 ? selectedZaloLabelThreadIds : undefined;
      const res = await ipc.db?.getCallReport({
        zaloId: selectedAccountId,
        fromTs: sinceTs,
        toTs: untilTs,
        localLabelIds: selectedLocalLabelIds.length > 0 ? selectedLocalLabelIds : undefined,
        zaloLabelThreadIds: zaloThreadIds,
      });
      if (res?.success) {
        setData({
          byContact: res.byContact || [],
          byDay: res.byDay || [],
          totals: res.totals || { total: 0, answered: 0, missed: 0, inbound: 0, outbound: 0, totalDuration: 0 },
          recordings: res.recordings || [],
          recordingStats: res.recordingStats || { count: 0, totalDurationSec: 0, totalBytes: 0, callerCount: 0, calleeCount: 0, videoCount: 0 },
        });
      }
    } catch (err: any) {
      showNotification?.('Lỗi tải báo cáo cuộc gọi: ' + (err?.message || ''), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId, sinceTs, untilTs, selectedLocalLabelIds, selectedZaloLabelIds, selectedZaloLabelThreadIds, showNotification]);

  useEffect(() => {
    loadReport();
  }, [loadReport, refreshKey]);

  const totals = data?.totals ?? { total: 0, answered: 0, missed: 0, inbound: 0, outbound: 0, totalDuration: 0 };
  const recStats = data?.recordingStats ?? { count: 0, totalDurationSec: 0, totalBytes: 0, callerCount: 0, calleeCount: 0, videoCount: 0 };
  const answerRate = totals.total > 0 ? Math.round((totals.answered / totals.total) * 100) : 0;
  const missRate = totals.total > 0 ? Math.round((totals.missed / totals.total) * 100) : 0;

  const chartData = useMemo(() => {
    return (data?.byDay || []).map(d => ({
      day: fmtDay(d.day),
      'Gọi đi': d.outbound,
      'Gọi đến': d.inbound,
      'Nhỡ': d.missed,
      'Ghi âm': d.recordingCount || 0,
    }));
  }, [data]);

  const filteredRecordings = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    return (data?.recordings || []).filter(r => {
      if (recRoleFilter !== 'all' && r.role !== recRoleFilter) return false;
      if (!q) return true;
      return (
        r.contactName.toLowerCase().includes(q) ||
        r.threadId.includes(q) ||
        (r.transcript || '').toLowerCase().includes(q)
      );
    });
  }, [data, recSearch, recRoleFilter]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return (data?.byContact || []).filter(c =>
      !q || c.contactName.toLowerCase().includes(q) || c.threadId.includes(q)
    );
  }, [data, contactSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredContacts.length / pageSize));
  const pagedContacts = useMemo(
    () => filteredContacts.slice(page * pageSize, (page + 1) * pageSize),
    [filteredContacts, page],
  );

  const handleExportCSV = () => {
    if (!filteredContacts.length) return;
    const headers = ['Khách hàng', 'UID', 'Tổng cuộc gọi', 'Đã trả lời', 'Nhỡ', 'Gọi đi', 'Gọi đến', 'Số file ghi âm', 'Tổng thời lượng (giây)'];
    const rows = filteredContacts.map(c => csvLine([
      c.contactName, c.threadId, c.total, c.answered, c.missed, c.outbound, c.inbound, c.recordingCount, c.totalDuration,
    ]));
    const csv = [csvLine(headers), ...rows].join('\r\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao_cao_cuoc_goi_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeLabelCount = selectedLocalLabelIds.length + selectedZaloLabelIds.length;

  return (
    <div className="space-y-5">
      {/* ── Top Action Row: Label filter + Export CSV + Refresh ── */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowLabelPickerModal(true)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeLabelCount > 0
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-border bg-card text-foreground/80 hover:bg-muted'
            }`}
          >
            <span>🏷️</span>
            <span>{activeLabelCount > 0 ? `Đang lọc ${activeLabelCount} nhãn` : 'Lọc theo nhãn'}</span>
          </button>
          {activeLabelCount > 0 && (
            <button
              type="button"
              onClick={() => { setSelectedLocalLabelIds([]); setSelectedZaloLabelIds([]); }}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Xoá bộ lọc
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {filteredRecordings.some(r => r.fileExists && r.filePath) && (
            <button
              type="button"
              onClick={() => {
                const firstPlayable = filteredRecordings.find(r => r.fileExists && r.filePath);
                if (!firstPlayable) return;
                setSubTab('recordings');
                setPlayingMsgId(prev => (prev ? null : firstPlayable.msgId));
                setTimeout(() => recordingsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                playingMsgId
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-violet-600 hover:bg-violet-700 text-white'
              }`}
            >
              {playingMsgId ? '⏹️ Dừng nghe' : `▶️ Nghe nhanh (${recStats.count})`}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredContacts.length === 0}
            className="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 text-xs font-medium text-foreground transition-colors cursor-pointer"
          >
            ⬇️ Xuất CSV ({filteredContacts.length})
          </button>
          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {loading ? 'Đang tải...' : '🔄 Làm mới'}
          </button>
        </div>
      </div>

      {/* ── 5 KPI Cards (Including Call Recordings!) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KPICard
          icon="📞"
          label="Tổng cuộc gọi"
          value={totals.total.toLocaleString('vi-VN')}
          sub={`${totals.outbound} gọi đi · ${totals.inbound} gọi đến`}
          accent="blue"
        />
        <KPICard
          icon="✅"
          label="Đã trả lời"
          value={totals.answered.toLocaleString('vi-VN')}
          sub={`Tỷ lệ nghe máy: ${answerRate}%`}
          accent="green"
        />
        <KPICard
          icon="📵"
          label="Cuộc gọi nhỡ"
          value={totals.missed.toLocaleString('vi-VN')}
          sub={`Chiếm ${missRate}% tổng cuộc gọi`}
          accent="red"
        />
        <KPICard
          icon="⏱️"
          label="Tổng thời lượng"
          value={fmtDuration(totals.totalDuration)}
          sub={totals.answered > 0 ? `TB ${fmtDuration(Math.round(totals.totalDuration / totals.answered))}/cuộc` : 'Chưa có cuộc gọi'}
          accent="amber"
        />
        <KPICard
          icon="🎙️"
          label="File ghi âm"
          value={recStats.count.toLocaleString('vi-VN')}
          sub={`${fmtDuration(recStats.totalDurationSec)} · ${fmtBytes(recStats.totalBytes)}`}
          accent="violet"
        />
      </div>

      {/* ── Daily Call + Recording Chart ── */}
      {chartData.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-foreground">📊 Biểu đồ cuộc gọi &amp; ghi âm theo ngày</h3>
            <span className="text-xs text-muted-foreground">{chartData.length} ngày có dữ liệu</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Gọi đi" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Gọi đến" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Nhỡ" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Ghi âm" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ── Sub-tabs: Danh sách File ghi âm | Thống kê theo khách hàng ── */}
      <div ref={recordingsSectionRef} className="bg-card border border-border rounded-xl overflow-hidden shadow-2xs">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/30 flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('recordings')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                subTab === 'recordings'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>🎙️ File ghi âm</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                subTab === 'recordings' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
              }`}>{recStats.count}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('contacts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                subTab === 'contacts'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>👥 Theo khách hàng</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                subTab === 'contacts' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
              }`}>{data?.byContact.length || 0}</span>
            </button>
          </div>

          {subTab === 'recordings' ? (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg text-xs">
                {([
                  { key: 'all', label: 'Tất cả' },
                  { key: 'caller', label: `Gọi đi (${recStats.callerCount})` },
                  { key: 'callee', label: `Gọi đến (${recStats.calleeCount})` },
                ] as const).map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setRecRoleFilter(f.key)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      recRoleFilter === f.key ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none px-1.5">
                <input
                  type="checkbox"
                  checked={autoPlayNext}
                  onChange={e => setAutoPlayNext(e.target.checked)}
                  className="rounded border-input accent-violet-600"
                />
                <span>Tự phát tiếp</span>
              </label>
              <input
                type="text"
                value={recSearch}
                onChange={e => setRecSearch(e.target.value)}
                placeholder="Tìm khách hàng, nội dung ghi âm..."
                className="bg-card border border-input rounded-lg px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-blue-500 w-56"
              />
            </div>
          ) : (
            <input
              type="text"
              value={contactSearch}
              onChange={e => { setContactSearch(e.target.value); setPage(0); }}
              placeholder="Tìm tên khách hàng, UID..."
              className="bg-card border border-input rounded-lg px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-blue-500 w-56"
            />
          )}
        </div>

        {/* ── Sub-tab 1: Call Recordings List with Inline Audio Player ── */}
        {subTab === 'recordings' ? (
          filteredRecordings.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground space-y-1.5">
              <p className="text-3xl">🎙️</p>
              <p className="text-sm font-medium text-foreground">Chưa có file ghi âm cuộc gọi nào trong khoảng thời gian này</p>
              <p className="text-xs">Khi thực hiện cuộc gọi Zalo trên Zagi và bật ghi âm (hoặc tự động ghi âm ở Cài đặt → Cuộc gọi), file ghi âm sẽ tự xuất hiện tại đây để nghe lại và quản lý.</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filteredRecordings.map(rec => {
                const isPlaying = playingMsgId === rec.msgId;
                const audioSrc = rec.filePath ? toLocalMediaUrl(rec.filePath) : '';
                return (
                  <div key={rec.msgId} className="px-4 py-3 hover:bg-muted/30 transition-colors space-y-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      {rec.avatar ? (
                        <img src={toLocalMediaUrl(rec.avatar)} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0 border border-border" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                          {(rec.contactName || '?').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-foreground truncate">{rec.contactName}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            rec.role === 'caller'
                              ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400'
                              : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                          }`}>
                            {rec.role === 'caller' ? '📞 Gọi đi' : '📲 Gọi đến'}
                          </span>
                          {rec.video && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-400 font-semibold">
                              🎥 Video
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>🕒 {fmtDateTime(rec.startedAt || rec.endedAt)}</span>
                          <span>•</span>
                          <span>⏱️ {fmtDuration(rec.durationSec)}</span>
                          <span>•</span>
                          <span>💾 {fmtBytes(rec.fileSizeBytes)}</span>
                          {!rec.fileExists && (
                            <span className="text-rose-500 font-medium">⚠️ Không tìm thấy file trên đĩa</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {rec.fileExists && audioSrc && (
                          <button
                            type="button"
                            onClick={() => setPlayingMsgId(isPlaying ? null : rec.msgId)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              isPlaying
                                ? 'bg-violet-600 text-white'
                                : 'bg-violet-500/12 text-violet-600 dark:text-violet-400 hover:bg-violet-500/20'
                            }`}
                          >
                            {isPlaying ? '⏹️ Đóng trình phát' : '▶️ Nghe lại'}
                          </button>
                        )}
                        {hasTranscriber && rec.fileExists && rec.filePath && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey === `tr:${rec.msgId}`}
                              onClick={() => void handleTranscribe(rec)}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-500/12 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {busyKey === `tr:${rec.msgId}` ? '⏳ Đang chép…' : '📝 Chép lời'}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `ref:${rec.msgId}` || !(transcripts[rec.msgId]?.text || rec.transcript)}
                              onClick={() => void handleRefine(rec)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {busyKey === `ref:${rec.msgId}` ? '⏳ Đang sửa…' : '✨ Chuẩn hoá'}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `sum:${rec.msgId}` || !(transcripts[rec.msgId]?.text || rec.transcript)}
                              onClick={() => void handleSummarize(rec)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {busyKey === `sum:${rec.msgId}` ? '⏳ Đang tóm tắt…' : '📋 Tóm tắt'}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `crm:${rec.msgId}` || !(transcripts[rec.msgId]?.text || rec.transcript)}
                              onClick={() => void handleSaveCrm(rec)}
                              className="px-2.5 py-1.5 rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-400 hover:bg-violet-500/20 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {busyKey === `crm:${rec.msgId}` ? '⏳ Đang lưu…' : '💾 Lưu CRM'}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `task:${rec.msgId}` || !(transcripts[rec.msgId]?.text || rec.transcript)}
                              onClick={() => void handleCreateTask(rec)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {busyKey === `task:${rec.msgId}` ? '⏳ Đang tạo…' : '✅ Tạo Task'}
                            </button>
                          </>
                        )}
                        {rec.filePath && rec.fileExists && (
                          <button
                            type="button"
                            onClick={() => void handleRevealFile(rec)}
                            title="Mở vị trí file ghi âm trong Finder / Explorer"
                            className="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs text-foreground/80 transition-colors cursor-pointer"
                          >
                            📂 Mở thư mục
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === `del:${rec.msgId}`}
                          onClick={() => void handleDeleteRecording(rec)}
                          title="Xoá bản ghi âm này"
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/15 disabled:opacity-50 text-xs text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                        >
                          {busyKey === `del:${rec.msgId}` ? '⏳' : '🗑️ Xoá'}
                        </button>
                      </div>
                    </div>

                    {isPlaying && audioSrc && (
                      <div className="pl-12">
                        <audio
                          controls
                          autoPlay
                          src={audioSrc}
                          className="w-full max-w-xl h-9"
                          onEnded={() => {
                            if (!autoPlayNext) {
                              setPlayingMsgId(null);
                              return;
                            }
                            const idx = filteredRecordings.findIndex(r => r.msgId === rec.msgId);
                            const next = filteredRecordings.slice(idx + 1).find(r => r.fileExists && r.filePath);
                            setPlayingMsgId(next ? next.msgId : null);
                          }}
                        />
                      </div>
                    )}

                    {(transcripts[rec.msgId]?.text || rec.transcript) && (() => {
                      const isExpanded = Boolean(expandedTranscripts[rec.msgId]);
                      const trText = transcripts[rec.msgId]?.text || rec.transcript;
                      return (
                        <div className="ml-12 rounded-lg bg-muted/40 border border-border text-xs text-foreground/85 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setExpandedTranscripts(prev => ({ ...prev, [rec.msgId]: !prev[rec.msgId] }))}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                          >
                            <span className="font-semibold text-muted-foreground">
                              {isExpanded ? '▾' : '▸'} 📝 Bản chép lời {transcripts[rec.msgId]?.stereo ? '(đã tách 2 loa)' : ''}
                              {transcripts[rec.msgId]?.realtimeFactor ? ` · ${transcripts[rec.msgId]?.elapsedSec}s (${transcripts[rec.msgId]?.realtimeFactor}×)` : ''}
                            </span>
                            <span className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                              {isExpanded ? 'Thu gọn' : 'Xem đầy đủ'}
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="px-3 pb-2.5 pt-1 leading-relaxed whitespace-pre-wrap border-t border-border/60">
                              {trText}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {transcripts[rec.msgId]?.summary && (() => {
                      const isSumOpen = Boolean(expandedSummaries[rec.msgId]);
                      return (
                        <div className="ml-12 rounded-lg bg-emerald-500/5 border border-emerald-500/25 text-xs text-foreground/85 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setExpandedSummaries(prev => ({ ...prev, [rec.msgId]: !prev[rec.msgId] }))}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-emerald-500/10 transition-colors cursor-pointer"
                          >
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {isSumOpen ? '▾' : '▸'} 📋 Tóm tắt cuộc gọi
                            </span>
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                              {isSumOpen ? 'Thu gọn' : 'Xem tóm tắt'}
                            </span>
                          </button>
                          {isSumOpen && (
                            <div className="px-3 pb-2.5 pt-1 leading-relaxed whitespace-pre-wrap border-t border-emerald-500/20">
                              {transcripts[rec.msgId]?.summary}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* ── Sub-tab 2: Per-Contact Call Summary Table ── */
          filteredContacts.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              Chưa có dữ liệu cuộc gọi trong khoảng thời gian đã chọn.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Khách hàng</th>
                      <th className="px-3 py-2.5 font-semibold text-center">Tổng</th>
                      <th className="px-3 py-2.5 font-semibold text-center">Trả lời</th>
                      <th className="px-3 py-2.5 font-semibold text-center">Nhỡ</th>
                      <th className="px-3 py-2.5 font-semibold text-center">Gọi đi</th>
                      <th className="px-3 py-2.5 font-semibold text-center">Gọi đến</th>
                      <th className="px-3 py-2.5 font-semibold text-center">🎙️ Ghi âm</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Tổng thời lượng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pagedContacts.map(c => (
                      <tr key={c.threadId} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {c.avatar ? (
                              <img src={toLocalMediaUrl(c.avatar)} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0 border border-border" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-[11px] font-bold text-muted-foreground flex-shrink-0">
                                {(c.contactName || '?').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-foreground truncate max-w-[240px]">{c.contactName}</p>
                              <p className="text-[10px] text-muted-foreground">{c.threadId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-foreground">{c.total}</td>
                        <td className="px-3 py-2.5 text-center text-emerald-600 dark:text-emerald-400 font-medium">{c.answered}</td>
                        <td className="px-3 py-2.5 text-center text-rose-600 dark:text-rose-400 font-medium">{c.missed}</td>
                        <td className="px-3 py-2.5 text-center text-blue-600 dark:text-blue-400">{c.outbound}</td>
                        <td className="px-3 py-2.5 text-center text-teal-600 dark:text-teal-400">{c.inbound}</td>
                        <td className="px-3 py-2.5 text-center">
                          {c.recordingCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRecSearch(c.contactName);
                                setSubTab('recordings');
                                const first = (data?.recordings || []).find(r => r.threadId === c.threadId && r.fileExists && r.filePath);
                                if (first) setPlayingMsgId(first.msgId);
                              }}
                              className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400 font-semibold hover:bg-violet-500/25 cursor-pointer"
                            >
                              ▶️ {c.recordingCount}
                            </button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-foreground">{fmtDuration(c.totalDuration)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-2.5 border-t border-border text-xs text-muted-foreground">
                  <span>Trang {page + 1} / {totalPages} ({filteredContacts.length} khách hàng)</span>
                  <div className="flex items-center gap-1.5">
                    <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
                      className="px-2.5 py-1 rounded bg-muted hover:bg-accent disabled:opacity-40 cursor-pointer">‹ Trước</button>
                    <button disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}
                      className="px-2.5 py-1 rounded bg-muted hover:bg-accent disabled:opacity-40 cursor-pointer">Sau ›</button>
                  </div>
                </div>
              )}
            </>
          )
        )}
      </div>

      {deleteRecTarget && (
        <ConfirmDialog
          open
          title="Xoá bản ghi âm"
          message={`Xoá bản ghi âm cuộc gọi với "${deleteRecTarget.contactName}"? Thao tác này sẽ xoá đồng bộ cả file âm thanh, bản chép lời và bản tóm tắt.`}
          confirmText="Xoá"
          cancelText="Huỷ"
          variant="danger"
          onConfirm={() => void confirmDeleteRecording()}
          onCancel={() => setDeleteRecTarget(null)}
        />
      )}

      {/* Label filter modal */}
      {showLabelPickerModal && (
        <UnifiedLabelPickerModal
          open={showLabelPickerModal}
          onClose={() => setShowLabelPickerModal(false)}
          options={unifiedLabelOptions}
          selected={selectedUnifiedValues}
          onChange={handleUnifiedLabelChange}
          accounts={accounts as any}
        />
      )}
    </div>
  );
}
