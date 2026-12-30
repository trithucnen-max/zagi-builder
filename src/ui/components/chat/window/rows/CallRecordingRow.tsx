/**
 * A local call recording row (msg_type = call.recording): a system-style card in the middle of the conversation with a
 * play button, download / open folder / delete. It is never sent to Zalo, so the card says only this app can
 * see it. The recording file lives under media/<account>/calls/ on the machine that took the call.
 */
import React from 'react';
import { tr } from '../../../../../shared/i18n';
import { CALL_RECORDING_MSG_TYPE } from '../../../../../shared/zalo/zaloCallRecording';
import ipc from '@/lib/ipc';
import { toLocalMediaUrl } from '@/lib/media/localMedia';
import { ensureMediaLocal } from '@/lib/media/employeeMediaSync';
import { useAppStore } from '@/store/app/appStore';
import { useEmployeeStore } from '@/store/employee/employeeStore';
import { useCallTranscriber, type TranscriberEntry } from '@/hooks/plugins/useCallTranscriber';
import { DownloadIcon, FolderIcon, PauseIcon, PlayIcon, TrashIcon, PhoneIcon, VideoIcon } from '@/components/common/icons';

function formatDuration(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function CallRecordingRow({ msg }: { msg: any }) {
    const [playing, setPlaying] = React.useState(false);
    const [current, setCurrent] = React.useState(0);
    const [duration, setDuration] = React.useState(0);
    const audioRef = React.useRef<HTMLAudioElement | null>(null);
    const notify = useAppStore((s) => s.showNotification);
    const transcriber = useCallTranscriber();
    const [trEntry, setTrEntry] = React.useState<TranscriberEntry | null>(null);
    const [trBusy, setTrBusy] = React.useState<string | null>(null);

    const { content, localPath, callType, callRole } = React.useMemo(() => {
        let parsed: any = {};
        try { parsed = typeof msg.content === 'string' ? JSON.parse(msg.content || '{}') : (msg.content || {}); } catch { parsed = {}; }
        let lp: any = {};
        try { lp = typeof msg.local_paths === 'string' ? JSON.parse(msg.local_paths || '{}') : (msg.local_paths || {}); } catch { lp = {}; }
        return {
            content: parsed,
            localPath: String(lp.main || lp.file || lp.voice || ''),
            callType: parsed.video ? 'video' : 'voice',
            callRole: parsed.role === 'caller' ? 'caller' : 'callee',
        };
    }, [msg.content, msg.local_paths]);

    const src = localPath ? toLocalMediaUrl(localPath, msg.owner_zalo_id) : '';

    React.useEffect(() => {
        if (!transcriber.installed || !localPath) return;
        let alive = true;
        void transcriber.getCached(localPath).then((entry) => {
            if (alive && entry) setTrEntry(entry);
        });
        return () => { alive = false; };
    }, [transcriber.installed, transcriber.getCached, localPath]);

    const runTrAction = async (kind: 'tr' | 'sum' | 'crm' | 'task') => {
        if (!localPath) return;
        setTrBusy(kind);
        try {
            if (kind === 'tr') {
                const entry = await transcriber.transcribe(localPath, String(content.peerName || 'Khách hàng'));
                setTrEntry(entry);
                notify(tr('Đã chép lời xong'), 'success');
            } else if (kind === 'sum') {
                if (!trEntry?.text) return;
                const res = await transcriber.summarize(localPath, trEntry.text);
                const summary = res?.mode === 'prompt_only' ? res.promptText : res?.summary;
                setTrEntry((prev) => (prev ? { ...prev, summary, summaryModel: res?.model } : prev));
                notify(res?.mode === 'prompt_only' ? tr('Đã tạo sẵn prompt tóm tắt') : `Đã tổng hợp (${res?.model || 'AI'})`, 'success');
            } else if (kind === 'crm') {
                if (!trEntry?.text || !msg.owner_zalo_id || !msg.thread_id) return;
                await transcriber.saveCrmNote({
                    accountId: String(msg.owner_zalo_id),
                    contactId: String(msg.thread_id),
                    fileName: `call_${content.callId || msg.msg_id}.webm`,
                    transcript: trEntry.text,
                    summary: trEntry.summary && !trEntry.summary.startsWith('Bạn là trợ lý') ? trEntry.summary : '',
                    durationSec: Math.round(shownDuration),
                });
                notify(tr('Đã lưu vào Ghi chú CRM'), 'success');
            } else if (kind === 'task') {
                if (!trEntry?.text) return;
                const res = await transcriber.createTask({
                    fileName: `call_${content.callId || msg.msg_id}.webm`,
                    transcript: trEntry.text,
                    summary: trEntry.summary && !trEntry.summary.startsWith('Bạn là trợ lý') ? trEntry.summary : '',
                });
                notify(`Đã tạo Task ERP: "${res?.payload?.title || ''}"`, 'success');
            }
        } catch (err: any) {
            notify(err?.message || tr('Thao tác thất bại'), 'error');
        } finally {
            setTrBusy(null);
        }
    };
    const fallbackDuration = Number(content.durationSec) || 0;
    const shownDuration = duration > 0 ? duration : fallbackDuration;
    const title = callType === 'video' ? tr('Ghi âm cuộc gọi video') : tr('Ghi âm cuộc gọi thoại');
    const direction = callRole === 'caller' ? tr('Cuộc gọi đi') : tr('Cuộc gọi đến');

    const togglePlay = () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (playing) {
            audio.pause();
            setPlaying(false);
        } else {
            audio.play().then(() => setPlaying(true)).catch(() => notify(tr('Không phát được tệp ghi âm'), 'error'));
        }
    };

    const seek = (e: React.MouseEvent<HTMLDivElement>) => {
        const audio = audioRef.current;
        if (!audio || !audio.duration || !isFinite(audio.duration)) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        audio.currentTime = pct * audio.duration;
        setCurrent(audio.currentTime);
    };

    const download = async () => {
        if (!localPath) return;
        try {
            const res = await ipc.file?.saveAs({
                localPath: localPath || undefined,
                remoteUrl: src || undefined,
                defaultName: `call-recording-${content.callId || msg.msg_id}.webm`,
            });
            if (res?.canceled) return;
            if (res?.success) notify(tr('Đã lưu file thành công'), 'success');
            else notify(tr('Lỗi lưu file: {{v1}}', { v1: res?.error || '' }), 'error');
        } catch (err: any) {
            notify(tr('Lỗi: {{message}}', { message: err?.message || '' }), 'error');
        }
    };

    const openFolder = async () => {
        if (!localPath) return;
        try {
            const mode = useEmployeeStore.getState().mode;
            if (mode === 'employee') {
                const bossUrl = toLocalMediaUrl(localPath, msg.owner_zalo_id);
                if (bossUrl) {
                    const { localPath: cachedPath } = await ensureMediaLocal(bossUrl, 'file');
                    if (cachedPath) { await ipc.file?.showItemInFolder(cachedPath); return; }
                }
            }
            await ipc.file?.showItemInFolder(localPath);
        } catch (err: any) {
            notify(tr('Lỗi: {{message}}', { message: err?.message || '' }), 'error');
        }
    };

    const remove = async () => {
        if (!window.confirm(tr('Xoá bản ghi âm này? Tệp ghi âm trên máy cũng sẽ bị xoá.'))) return;
        try {
            const res = await ipc.zaloCall?.deleteRecording?.({
                zaloId: String(msg.owner_zalo_id || ''), threadId: String(msg.thread_id || ''), msgId: String(msg.msg_id || ''),
            });
            if (!res?.success) notify(res?.error || tr('Không xoá được bản ghi âm'), 'error');
        } catch (err: any) {
            notify(tr('Lỗi: {{message}}', { message: err?.message || '' }), 'error');
        }
    };

    return (
        <div className="my-2 flex justify-center px-4">
            <div className="w-full max-w-md rounded-xl border border-border bg-card px-3 py-2.5 text-left shadow-sm">
                <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-muted-foreground">
                        {callType === 'video' ? <VideoIcon className="size-4" /> : <PhoneIcon className="size-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{title}</p>
                        <p className="mt-0.5 text-11 text-muted-foreground">{direction} · {formatDuration(shownDuration)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                        <button type="button" aria-label={tr('Tải bản ghi âm về máy')} title={tr('Tải về')} disabled={!src}
                            onClick={() => { void download(); }} className="press flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/5 hover:text-foreground disabled:opacity-40">
                            <DownloadIcon className="size-4" />
                        </button>
                        {localPath && (
                            <button type="button" aria-label={tr('Mở thư mục')} title={tr('Mở thư mục')}
                                onClick={() => { void openFolder(); }} className="press flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
                                <FolderIcon className="size-4" />
                            </button>
                        )}
                        <button type="button" aria-label={tr('Xoá bản ghi âm')} title={tr('Xoá')}
                            onClick={() => { void remove(); }} className="press flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                            <TrashIcon className="size-4" />
                        </button>
                    </div>
                </div>
                <audio
                    ref={audioRef}
                    src={src}
                    preload="metadata"
                    onLoadedMetadata={(e) => { const d = (e.target as HTMLAudioElement).duration; if (d && isFinite(d)) setDuration(d); }}
                    onTimeUpdate={(e) => setCurrent((e.target as HTMLAudioElement).currentTime || 0)}
                    onEnded={() => { setPlaying(false); setCurrent(0); }}
                />
                <div className="mt-2 flex items-center gap-2">
                    <button type="button" aria-label={playing ? tr('Dừng') : tr('Nghe bản ghi âm')}
                        onClick={togglePlay} disabled={!src}
                        className="press flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-40">
                        {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                        <div role="slider" aria-label={tr('Tiến độ bản ghi âm')} onClick={seek}
                            className="relative h-1.5 w-full cursor-pointer rounded-full bg-foreground/10">
                            <div className="absolute left-0 top-0 h-full rounded-full bg-primary"
                                style={{ width: `${shownDuration > 0 ? Math.min(100, (current / shownDuration) * 100) : 0}%` }} />
                        </div>
                        <div className="mt-0.5 flex justify-between text-10 tabular-nums text-muted-foreground">
                            <span>{formatDuration(current)}</span>
                            <span>{formatDuration(shownDuration)}</span>
                        </div>
                    </div>
                </div>
                {transcriber.installed && localPath && (
                    <div className="mt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button type="button" disabled={!!trBusy} onClick={() => { void runTrAction('tr'); }}
                                className="rounded-md bg-blue-500/12 px-2 py-1 text-11 font-semibold text-blue-600 hover:bg-blue-500/20 disabled:opacity-50 dark:text-blue-400">
                                {trBusy === 'tr' ? '⏳ Đang chép…' : '📝 Chép lời'}
                            </button>
                            <button type="button" disabled={!!trBusy || !trEntry?.text} onClick={() => { void runTrAction('sum'); }}
                                className="rounded-md bg-emerald-500/12 px-2 py-1 text-11 font-semibold text-emerald-600 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400">
                                {trBusy === 'sum' ? '⏳ Đang tóm tắt…' : '✨ Tóm tắt AI'}
                            </button>
                            <button type="button" disabled={!!trBusy || !trEntry?.text} onClick={() => { void runTrAction('crm'); }}
                                className="rounded-md bg-violet-500/12 px-2 py-1 text-11 font-semibold text-violet-600 hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-400">
                                {trBusy === 'crm' ? '⏳ Đang lưu…' : '💾 Lưu CRM'}
                            </button>
                            <button type="button" disabled={!!trBusy || !trEntry?.text} onClick={() => { void runTrAction('task'); }}
                                className="rounded-md bg-amber-500/12 px-2 py-1 text-11 font-semibold text-amber-700 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-400">
                                {trBusy === 'task' ? '⏳ Đang tạo…' : '✅ Tạo Task'}
                            </button>
                        </div>
                        {trEntry?.text && (
                            <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-11 leading-relaxed text-foreground/85">
                                {trEntry.text}
                            </div>
                        )}
                        {trEntry?.summary && (
                            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1.5 text-11 leading-relaxed text-foreground/85">
                                <div className="mb-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                    ✨ {trEntry.summaryModel ? `Tổng hợp (${trEntry.summaryModel})` : 'Tổng hợp AI'}
                                </div>
                                {trEntry.summary}
                            </div>
                        )}
                    </div>
                )}
                <div className="mt-2">
                    <p className="text-10 text-muted-foreground">{tr('Chỉ mình bạn xem được vì là tin hệ thống')}</p>
                </div>
            </div>
        </div>
    );
}

/** Type guard used by the row renderer / context menu. */
export function isCallRecordingMessage(msg: any): boolean {
    return msg?.msg_type === CALL_RECORDING_MSG_TYPE;
}
