/**
 * The Zalo call window (call.html → callWindow.tsx): who, the state or the call time, and the round buttons (accept / decline,
 * mute, camera, hang up). The call itself runs in main; this page shows `ZaloCallView` and runs the microphone and speaker
 * (lib/calls/callAudio.ts) once the view asks for the microphone, and in a video call the camera and the peer's picture
 * (lib/calls/callVideo.ts).
 *
 * Video call layout: the peer's picture fills the window once it comes, our camera sits in a small frame in the corner; before
 * that our own camera fills the window behind the name and the state, as on the phone.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../../shared/i18n';
import type { ZaloCallEndReason, ZaloCallView } from '../../../shared/zalo/zaloCall';
import { cn } from '@/lib/cn';
import { applyRootFontPx } from '@/lib/app/uiScale';
import { Button } from '@/components/ui/button';
import { MicIcon, MicOffIcon, PhoneIcon, PhoneOffIcon, VideoIcon, VideoOffIcon } from '@/components/common/icons';
import { callBridge, onCallPort, type ScreenCaptureSource } from '@/lib/calls/callBridge';
import { AUDIO_SETUP_ERROR, CallAudio, micErrorDetail, micErrorName } from '@/lib/calls/callAudio';
import { CallPortLink } from '@/lib/calls/callPortLink';
import { CallTones } from '@/lib/calls/callTones';
import { CallVideo, cameraErrorName } from '@/lib/calls/callVideo';
import { callWindowRootFontPx } from '@/lib/calls/callWindowScale';

const LIVE_PHASES = new Set(['starting', 'calling', 'ringing', 'connecting', 'connected']);

function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function micErrorText(name: string | null): string {
    if (name === 'NotAllowedError' || name === 'SecurityError') return tr('Zagi chưa được phép dùng micro');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return tr('Không tìm thấy micro');
    if (name === 'NotReadableError' || name === 'AbortError') return tr('Micro đang bận hoặc không phản hồi');
    if (name === AUDIO_SETUP_ERROR) return tr('Không khởi động được âm thanh cuộc gọi');
    return tr('Không mở được micro');
}

function cameraErrorText(name: string): string {
    if (name === 'NotAllowedError' || name === 'SecurityError') return tr('Zagi chưa được phép dùng camera');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return tr('Không tìm thấy camera');
    if (name === 'NotReadableError' || name === 'AbortError') return tr('Camera đang bị ứng dụng khác dùng');
    return tr('Không mở được camera');
}

/** A call that could not start: the Boss machine's own failures (employee) first, then what Zalo answered. */
function refusedText(view: ZaloCallView): string | null {
    switch (view.refusal) {
        case 'host_offline': return tr('Tài khoản Zalo này đang mất kết nối trên máy Boss');
        case 'host_unreachable': return tr('Không kết nối tới máy Boss để gọi');
        case 'host_refused': return tr('Máy Boss không nhận lệnh gọi');
        case 'no_response': return tr('Zalo không phản hồi. Kiểm tra mạng rồi gọi lại');
        case 'no_relay': return tr('Zalo chưa mở được cuộc gọi tới người này. Thử gọi lại sau');
        default: return null;
    }
}

function endText(view: ZaloCallView, micError: string | null): string {
    const reason: ZaloCallEndReason | null = view.endReason;
    if (reason === 'call_refused' || reason === 'request_refused') {
        const text = refusedText(view);
        if (text) return text;
    }
    switch (reason) {
        case 'hangup': return tr('Đã kết thúc cuộc gọi');
        case 'peer_hangup': return tr('Bên kia đã kết thúc cuộc gọi');
        case 'declined': return tr('Đã từ chối cuộc gọi');
        case 'peer_declined': return tr('Bên kia đã từ chối');
        case 'peer_unavailable': return tr('Bên kia không nghe máy được');
        case 'busy': return tr('Bên kia đang bận');
        case 'no_answer': return tr('Không có người nghe máy');
        case 'unreachable': return tr('Không liên lạc được với máy bên kia');
        case 'missed': return tr('Cuộc gọi nhỡ');
        case 'answered_elsewhere': return tr('Đã nghe trên thiết bị khác');
        case 'relay_failed': return tr('Không kết nối được máy chủ cuộc gọi của Zalo');
        case 'call_refused': return view.errorCode ? tr('Zalo không cho gọi lúc này (mã {{code}})', { code: view.errorCode }) : tr('Zalo không cho gọi lúc này');
        case 'request_refused': return tr('Zalo không chuyển được cuộc gọi');
        case 'media_failed': return view.video ? tr('Mất kết nối cuộc gọi') : tr('Mất kết nối âm thanh');
        case 'mic_error': return micErrorText(micError);
        case 'account_offline': return tr('Tài khoản Zalo đang mất kết nối');
        default: return tr('Cuộc gọi không thành công');
    }
}

function statusText(view: ZaloCallView, now: number): string {
    switch (view.phase) {
        case 'starting': return tr('Đang mở micro…');
        case 'calling': return tr('Đang gọi…');
        case 'ringing': return tr('Đang đổ chuông…');
        case 'incoming': return view.video ? tr('Cuộc gọi video đến') : tr('Cuộc gọi thoại đến');
        case 'connecting': return tr('Đang kết nối…');
        case 'connected': return formatDuration(now - (view.connectedAt ?? now));
        default: return '';
    }
}

type RoundTone = 'danger' | 'success' | 'neutral' | 'on';

const ROUND_TONES: Record<RoundTone, string> = {
    danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
    success: 'bg-success text-white hover:bg-success/90',
    neutral: 'bg-muted text-foreground hover:bg-accent',
    on: 'bg-foreground text-background hover:bg-foreground/90',
};

/** Over a picture: see-through neutral buttons, white "on" buttons. */
const ROUND_TONES_OVER_VIDEO: Record<RoundTone, string> = {
    ...ROUND_TONES,
    neutral: 'bg-white/15 text-white backdrop-blur-sm hover:bg-white/25',
    on: 'bg-white text-black hover:bg-white/90',
};

function RoundButton({ label, tone, onClick, disabled, pressed, overVideo, compact, children }: {
    label: string;
    tone: RoundTone;
    onClick: () => void;
    disabled?: boolean;
    pressed?: boolean;
    overVideo?: boolean;
    /** Four buttons in one row (video + recording): narrower label column so the row still fits the call window. */
    compact?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div className={cn('flex flex-col items-center gap-2', compact ? 'w-16' : 'w-20')}>
            <button
                type="button"
                aria-label={label}
                aria-pressed={pressed}
                disabled={disabled}
                onClick={onClick}
                className={cn(
                    'press flex size-14 items-center justify-center rounded-full',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    (overVideo ? ROUND_TONES_OVER_VIDEO : ROUND_TONES)[tone],
                )}
            >
                {children}
            </button>
            <span className={cn('text-center text-13 leading-tight', overVideo ? 'text-white/90 drop-shadow' : 'text-muted-foreground')}>{label}</span>
        </div>
    );
}

function PeerAvatar({ name, src, pulse }: { name: string; src: string; pulse: boolean }) {
    const [broken, setBroken] = useState(false);
    useEffect(() => setBroken(false), [src]);
    const initial = (name.trim()[0] || '?').toUpperCase();
    return (
        <div className="relative size-24 shrink-0">
            {pulse && <span aria-hidden className="absolute inset-0 rounded-full bg-primary/25 motion-safe:animate-ping" />}
            {src && !broken ? (
                <img
                    src={src}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onError={() => setBroken(true)}
                    className="relative size-24 rounded-full object-cover"
                />
            ) : (
                <div className="relative flex size-24 items-center justify-center rounded-full bg-accent text-3xl font-semibold text-foreground">
                    {initial}
                </div>
            )}
        </div>
    );
}

function MiniAvatar({ name, src, pulse }: { name: string; src: string; pulse: boolean }) {
    const [broken, setBroken] = useState(false);
    useEffect(() => setBroken(false), [src]);
    const initial = (name.trim()[0] || '?').toUpperCase();
    return (
        <div className="relative size-10 shrink-0">
            {pulse && <span aria-hidden className="absolute inset-0 rounded-full bg-primary/25 motion-safe:animate-ping" />}
            {src && !broken ? (
                <img
                    src={src}
                    alt=""
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onError={() => setBroken(true)}
                    className="relative size-10 rounded-full object-cover"
                />
            ) : (
                <div className="relative flex size-10 items-center justify-center rounded-full bg-accent text-sm font-semibold text-foreground">
                    {initial}
                </div>
            )}
        </div>
    );
}

function Chip({ overVideo, children }: { overVideo: boolean; children: React.ReactNode }) {
    return (
        <div className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1 text-13',
            overVideo ? 'bg-black/45 text-white backdrop-blur-sm' : 'bg-muted text-muted-foreground',
        )}>
            {children}
        </div>
    );
}

export function CallScreen() {
    const bridge = useMemo(() => callBridge(), []);
    /** Corner notification window (call.html?mini=1): a compact incoming-call card instead of the full call window. */
    const mini = useMemo(() => new URLSearchParams(location.search).get('mini') === '1', []);
    const [view, setView] = useState<ZaloCallView | null>(null);
    const [micError, setMicError] = useState<string | null>(null);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remotePicture, setRemotePicture] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [recording, setRecording] = useState(false);
    const [recordingStartedAt, setRecordingStartedAt] = useState(0);
    const [recordError, setRecordError] = useState<string | null>(null);
    const recordingRef = useRef(false);
    const recordBusyRef = useRef(false);
    const autoRecordedRef = useRef(false);
    const audioRef = useRef<CallAudio | null>(null);
    const videoRef = useRef<CallVideo | null>(null);
    const tonesRef = useRef<CallTones | null>(null);
    const remoteCanvasEl = useRef<HTMLCanvasElement | null>(null);
    const isVideoRef = useRef(false);

    // ── Audio / Video Device Switcher (Loa / Tai nghe, Micro, Camera) ────────
    const [showDevices, setShowDevices] = useState(false);
    const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
    const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
    const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
    const [selectedMicId, setSelectedMicId] = useState(() => { try { return localStorage.getItem('zagi_call_mic_id') || ''; } catch { return ''; } });
    const [selectedSpeakerId, setSelectedSpeakerId] = useState(() => { try { return localStorage.getItem('zagi_call_speaker_id') || ''; } catch { return ''; } });
    const [selectedCamId, setSelectedCamId] = useState(() => { try { return localStorage.getItem('zagi_call_cam_id') || ''; } catch { return ''; } });

    const refreshDevices = useCallback(async () => {
        try {
            const list = await navigator.mediaDevices.enumerateDevices();
            setMics(list.filter(d => d.kind === 'audioinput'));
            setSpeakers(list.filter(d => d.kind === 'audiooutput'));
            setCameras(list.filter(d => d.kind === 'videoinput'));
        } catch {}
    }, []);

    useEffect(() => {
        void refreshDevices();
        const handler = () => { void refreshDevices(); };
        navigator.mediaDevices?.addEventListener?.('devicechange', handler);
        return () => navigator.mediaDevices?.removeEventListener?.('devicechange', handler);
    }, [refreshDevices]);

    const handleSelectMic = async (id: string) => {
        setSelectedMicId(id);
        try { await audioRef.current?.setInputDevice(id); } catch {}
    };
    const handleSelectSpeaker = async (id: string) => {
        setSelectedSpeakerId(id);
        try { await audioRef.current?.setOutputDevice(id); } catch {}
    };
    const handleSelectCam = async (id: string) => {
        setSelectedCamId(id);
        try { await videoRef.current?.setCameraDevice(id); } catch {}
    };

    // ── Screen / Window Sharing state ────────────────────────────────────────
    const [screenSharing, setScreenSharing] = useState(false);
    const [showScreenPicker, setShowScreenPicker] = useState(false);
    const [screenSources, setScreenSources] = useState<ScreenCaptureSource[]>([]);
    const [loadingSources, setLoadingSources] = useState(false);
    const [screenError, setScreenError] = useState('');
    const [sourceTab, setSourceTab] = useState<'screen' | 'window'>('screen');

    const openScreenPicker = async () => {
        if (!bridge) return;
        setShowDevices(false);
        setScreenError('');
        setShowScreenPicker(true);
        setLoadingSources(true);
        try {
            const res = await bridge.getScreenSources();
            if (res?.success) {
                setScreenSources(res.sources || []);
                if (!res.sources?.some(s => s.kind === 'screen') && res.sources?.some(s => s.kind === 'window')) {
                    setSourceTab('window');
                }
            } else {
                setScreenError(res?.error || tr('Chưa được cấp quyền ghi màn hình (Screen Recording)'));
            }
        } catch (err: any) {
            setScreenError(err?.message || tr('Không thể lấy danh sách màn hình'));
        } finally {
            setLoadingSources(false);
        }
    };

    const startScreenShare = async (src: ScreenCaptureSource) => {
        if (!videoRef.current || !bridge) return;
        setScreenError('');
        try {
            await videoRef.current.setScreenSource(src.id, () => {
                setScreenSharing(false);
            });
            setScreenSharing(true);
            setShowScreenPicker(false);
            if (!view?.cameraOn) bridge.setCamera(true);
        } catch (err: any) {
            setScreenError(err?.message || tr('Không thể chia sẻ màn hình này'));
        }
    };

    const stopScreenShare = async () => {
        setScreenSharing(false);
        try {
            await videoRef.current?.setScreenSource(null);
        } catch {}
    };

    // Audio and video engines on one port to the call media process, and the view; then tell main the page is ready
    useEffect(() => {
        if (!bridge) return undefined;
        const link = new CallPortLink();
        const log = (line: string) => bridge.log(line);
        const audio = new CallAudio({ log }, link);
        const video = new CallVideo({ log, onLocalStream: setLocalStream, onRemotePicture: setRemotePicture }, link);
        video.setRemoteCanvas(remoteCanvasEl.current);
        const tones = new CallTones();
        audioRef.current = audio;
        videoRef.current = video;
        tonesRef.current = tones;
        const offPort = onCallPort((port) => link.attach(port));
        const offView = bridge.onView((next) => setView(next));
        const rootPx = callWindowRootFontPx();
        applyRootFontPx(rootPx);
        bridge.ready({ rootPx });
        return () => {
            offPort();
            offView();
            audio.close();
            video.close();
            link.close();
            tones.close();
        };
    }, [bridge]);

    const remoteCanvasRef = useCallback((el: HTMLCanvasElement | null) => {
        remoteCanvasEl.current = el;
        videoRef.current?.setRemoteCanvas(el);
    }, []);

    // Our camera in its frame (a callback ref: the frame moves between the corner and the whole window)
    const selfVideoRef = useCallback((el: HTMLVideoElement | null) => {
        if (!el) return;
        if (el.srcObject !== localStream) el.srcObject = localStream;
        if (localStream) void el.play().catch(() => undefined);
    }, [localStream]);

    const phase = view?.phase;
    const isVideo = Boolean(view?.video);
    isVideoRef.current = isVideo;
    const micWanted = Boolean(view?.micWanted) && phase !== 'ended';
    const cameraWanted = isVideo && Boolean(view?.cameraOn) && phase !== undefined && LIVE_PHASES.has(phase);
    const peerCameraOff = Boolean(view?.peerCameraOff);

    // The microphone: opened when the call asks for it (our call from the start, an incoming one once accepted)
    useEffect(() => {
        const audio = audioRef.current;
        if (!bridge || !audio || !micWanted) return undefined;
        let cancelled = false;
        audio.openMic().then(
            () => {
                if (!cancelled) bridge.mediaReady();
            },
            (err) => {
                if (cancelled) return;
                const name = micErrorName(err);
                setMicError(name);
                bridge.log(`audio: micro lỗi ${micErrorDetail(err)}`);
                bridge.mediaError(name);
            },
        );
        return () => {
            cancelled = true;
        };
    }, [bridge, micWanted]);

    // The camera follows the call: a failure turns it off for the peer too, and says why
    useEffect(() => {
        const video = videoRef.current;
        if (!bridge || !video) return undefined;
        if (!cameraWanted) {
            void video.setCamera(false);
            return undefined;
        }
        let cancelled = false;
        setCameraError(null);
        video.setCamera(true).catch((err) => {
            if (cancelled) return;
            const name = cameraErrorName(err);
            setCameraError(name);
            bridge.log(`video: camera lỗi ${name}`);
            bridge.setCamera(false);
        });
        return () => {
            cancelled = true;
        };
    }, [bridge, cameraWanted]);

    useEffect(() => {
        const audio = audioRef.current;
        if (!view) return;
        audio?.setSending(view.phase === 'connecting' || view.phase === 'connected');
        audio?.setMuted(view.muted);
        videoRef.current?.setSending(view.video && view.phase === 'connected');
    }, [view]);

    // The peer turned its camera back on: wait for its new picture (and ask for a key frame)
    const peerCameraWasOff = useRef(false);
    useEffect(() => {
        if (peerCameraWasOff.current && !peerCameraOff) videoRef.current?.rearmRemote();
        peerCameraWasOff.current = peerCameraOff;
    }, [peerCameraOff]);

    // Call recording: channel 0 = microphone, channel 1 = the peer. Chunks stream to main so the file survives a crash.
    const startRecording = useCallback(async () => {
        const audio = audioRef.current;
        if (!audio || !bridge || recordingRef.current || recordBusyRef.current) return;
        recordBusyRef.current = true;
        setRecordError(null);
        try {
            const startedAt = Date.now();
            const ok = await audio.startRecording((chunk) => bridge.recordingChunk(chunk));
            if (!ok) {
                setRecordError(tr('Không ghi âm được cuộc gọi'));
                return;
            }
            recordingRef.current = true;
            setRecording(true);
            setRecordingStartedAt(startedAt);
            bridge.recordingStart({ startedAt });
        } finally {
            recordBusyRef.current = false;
        }
    }, [bridge]);

    const stopRecording = useCallback(async () => {
        const audio = audioRef.current;
        if (!audio || !bridge || !recordingRef.current) return;
        recordingRef.current = false;
        setRecording(false);
        const info = await audio.stopRecording();
        if (info) bridge.recordingStop({ durationMs: info.durationMs });
    }, [bridge]);

    // Auto recording (Cài đặt → Hội thoại → Cuộc gọi) starts once the call connects; a manual stop is not undone.
    const autoRecord = Boolean(view?.recording?.auto);
    useEffect(() => {
        if (phase !== 'connected' || !autoRecord || autoRecordedRef.current) return;
        autoRecordedRef.current = true;
        void startRecording();
    }, [phase, autoRecord, startRecording]);

    // Ringtone selected in Settings → Cuộc gọi (built-in pattern or a custom file on this machine).
    useEffect(() => {
        tonesRef.current?.setRingtone(view?.ringtone ?? null);
    }, [view?.ringtone?.id, view?.ringtone?.src]);

    // Tones, and the end of the call: release the microphone and the camera
    useEffect(() => {
        const tones = tonesRef.current;
        setBusyAction(null);
        if (!tones || !phase) return;
        if (phase === 'incoming') tones.play('ringtone');
        else if (phase === 'ringing') tones.play('ringback');
        else if (phase === 'ended') {
            setNow(Date.now());
            tones.endTone();
            const audio = audioRef.current;
            const video = videoRef.current;
            if (video) {
                if (isVideoRef.current) {
                    const s = video.stats();
                    bridge?.log(`video: gửi ${s.sent} khung (${s.keys} khung khoá), hiện ${s.received} khung, lỗi giải mã ${s.decodeErrors}`);
                }
                video.close();
            }
            // A recording still open must send its last chunk before the audio graph / the window goes away.
            void (async () => {
                if (recordingRef.current) await stopRecording();
                if (audio) {
                    const s = audio.stats();
                    bridge?.log(`audio: gửi ${s.sent} khung, phát ${s.played} khung, lỗi giải mã ${s.decodeErrors}`);
                    audio.close();
                }
            })();
        } else tones.play(null);
    }, [phase, bridge, stopRecording]);

    useEffect(() => {
        if (phase !== 'connected') return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [phase]);

    const peerName = view?.peerName || '';
    useEffect(() => {
        document.title = peerName ? `${peerName} - ${tr('Cuộc gọi Zalo')}` : tr('Cuộc gọi Zalo');
    }, [peerName]);

    if (!bridge) {
        return <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">{tr('Không mở được cuộc gọi')}</div>;
    }

    const act = (name: string, fn: () => void) => () => {
        if (busyAction) return;
        setBusyAction(name);
        fn();
    };
    const toggleMute = () => {
        if (!view) return;
        const next = !view.muted;
        audioRef.current?.setMuted(next);
        bridge.setMuted(next);
    };
    const toggleCamera = () => {
        if (!view) return;
        bridge.setCamera(!view.cameraOn);
    };

    const ended = phase === 'ended';
    const live = Boolean(phase && LIVE_PHASES.has(phase));
    const connectedFor = view?.connectedAt && ended ? formatDuration(now - view.connectedAt) : '';
    const pulse = phase === 'incoming' || phase === 'ringing' || phase === 'calling';
    const showRemote = isVideo && remotePicture && !peerCameraOff && phase === 'connected';
    const showSelf = isVideo && Boolean(localStream) && live;
    const overVideo = showRemote || showSelf;
    const status = view ? (ended ? endText(view, micError) : statusText(view, now)) : tr('Đang mở cuộc gọi…');
    const incomingVideo = phase === 'incoming' && isVideo;
    const showRecordButton = phase === 'connected' && live && Boolean(view);
    const baseButtonCount = phase === 'incoming' ? (isVideo ? 3 : 2) : live ? (isVideo ? 3 : 2) : 1;
    const buttonCount = baseButtonCount + (showRecordButton ? 1 : 0);
    const compactButtons = buttonCount > 3;

    // Corner notification: a small Zalo-like incoming card (answer / decline directly from the corner of the screen).
    if (mini) {
        return (
            <div
                className="flex h-full w-full select-none items-center justify-center bg-background p-1.5 text-foreground"
                style={{ WebkitAppRegion: 'drag' } as unknown as React.CSSProperties}
            >
                <div className="flex w-full max-w-full flex-col gap-1.5 rounded-xl border border-border bg-card px-3 py-2 shadow-lg">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <MiniAvatar name={peerName} src={view?.peerAvatar || ''} pulse={pulse} />
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold">{peerName || tr('Cuộc gọi Zalo')}</div>
                            <div className="truncate text-xs text-muted-foreground">
                                {phase === 'incoming' ? (isVideo ? tr('Cuộc gọi video đến') : tr('Cuộc gọi thoại đến')) : status}
                            </div>
                            {view?.accountName && (
                                <div className="truncate text-10 text-muted-foreground">{tr('Qua tài khoản {{name}}', { name: view.accountName })}</div>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5" style={{ WebkitAppRegion: 'no-drag' } as unknown as React.CSSProperties}>
                        {phase === 'incoming' && view ? (
                            <>
                                <button
                                    type="button"
                                    disabled={Boolean(busyAction)}
                                    onClick={act('decline', () => bridge.decline())}
                                    className="press inline-flex h-8 items-center gap-1 rounded-full bg-destructive px-3 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60"
                                >
                                    <PhoneOffIcon className="size-3.5" />
                                    {tr('Từ chối')}
                                </button>
                                {isVideo && (
                                    <button
                                        type="button"
                                        disabled={Boolean(busyAction)}
                                        onClick={act('accept', () => bridge.accept({ camera: false }))}
                                        className="press inline-flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-60"
                                    >
                                        <PhoneIcon className="size-3.5" />
                                        {tr('Chỉ thoại')}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    disabled={Boolean(busyAction)}
                                    onClick={act('accept', () => bridge.accept({ camera: isVideo }))}
                                    className="press inline-flex h-8 items-center gap-1 rounded-full bg-success px-3 text-xs font-medium text-white hover:bg-success/90 disabled:opacity-60"
                                >
                                    {isVideo ? <VideoIcon className="size-3.5" /> : <PhoneIcon className="size-3.5" />}
                                    {tr('Nghe máy')}
                                </button>
                            </>
                        ) : ended ? (
                            <Button variant="secondary" onClick={() => bridge.close()}>{tr('Đóng')}</Button>
                        ) : null}
                    </div>
                </div>
            </div>
        );
    }

    const chips = (
        <>
            {view?.peerMuted && phase === 'connected' && (
                <Chip overVideo={overVideo}>
                    <MicOffIcon className="size-3.5" />
                    {tr('Bên kia đã tắt micro')}
                </Chip>
            )}
            {isVideo && peerCameraOff && phase === 'connected' && (
                <Chip overVideo={overVideo}>
                    <VideoOffIcon className="size-3.5" />
                    {tr('Bên kia đã tắt camera')}
                </Chip>
            )}
            {isVideo && cameraError && live && !view?.cameraOn && (
                <Chip overVideo={overVideo}>
                    <VideoOffIcon className="size-3.5" />
                    {cameraErrorText(cameraError)}
                </Chip>
            )}
            {screenSharing && live && (
                <Chip overVideo={overVideo}>
                    <span>🖥️</span>
                    <span>{tr('Đang chia sẻ màn hình')}</span>
                </Chip>
            )}
            {phase === 'connected' && recording && (
                <Chip overVideo={overVideo}>
                    <span aria-hidden className="size-2 rounded-full bg-red-500 motion-safe:animate-pulse" />
                    <span className="tabular-nums">{tr('Đang ghi')} {formatDuration(now - recordingStartedAt)}</span>
                </Chip>
            )}
            {recordError && live && (
                <Chip overVideo={overVideo}>
                    {recordError}
                </Chip>
            )}
        </>
    );

    return (
        <div className="relative flex h-full select-none flex-col items-center overflow-hidden bg-background px-6 pb-8 pt-8 text-foreground">
            {isVideo && (
                <canvas
                    ref={remoteCanvasRef}
                    aria-hidden
                    className={cn('absolute inset-0 size-full bg-black object-contain', !showRemote && 'invisible')}
                />
            )}
            {showSelf && (
                <div
                    className={cn(
                        'overflow-hidden bg-black',
                        showRemote ? 'absolute right-3 top-3 z-10 aspect-[3/4] w-28 rounded-xl shadow-lg ring-1 ring-white/20' : 'absolute inset-0',
                    )}
                >
                    <video ref={selfVideoRef} muted playsInline autoPlay aria-label={screenSharing ? tr('Màn hình đang chia sẻ') : tr('Camera của bạn')} className={cn('size-full', screenSharing ? 'object-contain' : '-scale-x-100 object-cover')} />
                    {!showRemote && <div aria-hidden className="absolute inset-0 bg-black/45" />}
                </div>
            )}
            {showRemote && (
                <>
                    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
                    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/70 to-transparent" />
                </>
            )}

            <div className={cn('relative flex w-full items-center justify-between gap-2', showRemote && 'pr-28')}>
                <div className={cn('min-h-5 truncate text-13', overVideo ? 'text-white/80' : 'text-muted-foreground')}>
                    {view?.accountName ? tr('Qua tài khoản {{name}}', { name: view.accountName }) : ''}
                </div>
                {live && (
                    <button
                        type="button"
                        onClick={() => { void refreshDevices(); setShowDevices(v => !v); }}
                        title={tr('Chọn loa / tai nghe, micro, camera')}
                        className={cn(
                            'flex items-center gap-1 rounded-full px-2.5 py-1 text-11 font-medium transition-colors cursor-pointer shrink-0',
                            overVideo
                                ? 'bg-black/45 text-white hover:bg-black/65 backdrop-blur-sm border border-white/20'
                                : 'bg-muted text-foreground hover:bg-accent border border-border',
                        )}
                    >
                        <span>🎧</span>
                        <span>{tr('Thiết bị')}</span>
                    </button>
                )}
            </div>

            {showDevices && live && (
                <div className="absolute inset-x-4 top-16 z-30 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-3.5 shadow-2xl space-y-2.5 text-left text-foreground">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                        <span className="text-xs font-semibold">🎧 {tr('Thiết bị âm thanh & hình ảnh')}</span>
                        <button type="button" onClick={() => setShowDevices(false)} className="text-xs text-muted-foreground hover:text-foreground cursor-pointer">✕</button>
                    </div>
                    <div className="space-y-2 text-xs">
                        <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">🔊 {tr('Loa / Tai nghe (Đầu ra)')}</label>
                            <select
                                value={selectedSpeakerId}
                                onChange={e => { void handleSelectSpeaker(e.target.value); }}
                                className="w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-blue-500"
                            >
                                <option value="">{tr('Mặc định hệ thống')}</option>
                                {speakers.filter(d => d.deviceId && d.deviceId !== 'default').map((d, idx) => (
                                    <option key={d.deviceId} value={d.deviceId}>{d.label || `${tr('Loa')} ${idx + 1}`}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">🎙️ {tr('Micro (Đầu vào)')}</label>
                            <select
                                value={selectedMicId}
                                onChange={e => { void handleSelectMic(e.target.value); }}
                                className="w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-blue-500"
                            >
                                <option value="">{tr('Mặc định hệ thống')}</option>
                                {mics.filter(d => d.deviceId && d.deviceId !== 'default').map((d, idx) => (
                                    <option key={d.deviceId} value={d.deviceId}>{d.label || `Micro ${idx + 1}`}</option>
                                ))}
                            </select>
                        </div>
                        {isVideo && (
                            <div>
                                <label className="block text-[11px] font-medium text-muted-foreground mb-1">📷 {tr('Camera')}</label>
                                <select
                                    value={selectedCamId}
                                    onChange={e => { void handleSelectCam(e.target.value); }}
                                    className="w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-blue-500"
                                >
                                    <option value="">{tr('Mặc định hệ thống')}</option>
                                    {cameras.filter(d => d.deviceId && d.deviceId !== 'default').map((d, idx) => (
                                        <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${idx + 1}`}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {showRemote ? (
                <div className="relative mt-1 flex w-full min-w-0 flex-1 flex-col items-start gap-2 pr-28">
                    <div className="w-full min-w-0">
                        <div className="truncate text-base font-semibold text-white drop-shadow">{peerName || tr('Cuộc gọi Zalo')}</div>
                        <div className="text-sm tabular-nums text-white/90 drop-shadow" aria-live="polite">{status}</div>
                    </div>
                    {chips}
                </div>
            ) : (
                <div className="relative flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4">
                    <PeerAvatar name={peerName} src={view?.peerAvatar || ''} pulse={pulse} />
                    <div className="w-full min-w-0 text-center">
                        <div className={cn('truncate text-xl font-semibold', overVideo && 'text-white drop-shadow')}>{peerName || tr('Cuộc gọi Zalo')}</div>
                        <div
                            className={cn(
                                'mt-1 text-sm',
                                overVideo ? 'text-white/90 drop-shadow' : 'text-muted-foreground',
                                phase === 'connected' && 'tabular-nums',
                                phase === 'connected' && !overVideo && 'text-foreground',
                            )}
                            aria-live="polite"
                        >
                            {status}
                        </div>
                        {connectedFor && (
                            <div className="mt-1 text-13 tabular-nums text-muted-foreground">{tr('Thời lượng {{time}}', { time: connectedFor })}</div>
                        )}
                    </div>
                    {chips}
                </div>
            )}

            {showScreenPicker && live && (
                <div className="absolute inset-x-3 top-14 bottom-28 z-30 flex flex-col rounded-2xl border border-border bg-card/98 backdrop-blur-md shadow-2xl overflow-hidden text-left text-foreground">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/40">
                        <span className="text-xs font-semibold">🖥️ {tr('Chọn màn hình hoặc cửa sổ để chia sẻ')}</span>
                        <button type="button" onClick={() => setShowScreenPicker(false)} className="text-xs text-muted-foreground hover:text-foreground cursor-pointer">✕</button>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border/60 bg-muted/20">
                        <button
                            type="button"
                            onClick={() => setSourceTab('screen')}
                            className={cn('px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                sourceTab === 'screen' ? 'bg-blue-600 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted')}
                        >
                            {tr('Màn hình')} ({screenSources.filter(s => s.kind === 'screen').length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setSourceTab('window')}
                            className={cn('px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                                sourceTab === 'window' ? 'bg-blue-600 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted')}
                        >
                            {tr('Cửa sổ ứng dụng')} ({screenSources.filter(s => s.kind === 'window').length})
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-3">
                        {screenError && (
                            <div className="mb-2.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                                {screenError}
                            </div>
                        )}
                        {loadingSources ? (
                            <div className="py-10 text-center text-xs text-muted-foreground">{tr('Đang tải danh sách màn hình...')}</div>
                        ) : (
                            <div className="grid grid-cols-2 gap-2.5">
                                {screenSources.filter(s => s.kind === sourceTab).map(src => (
                                    <button
                                        key={src.id}
                                        type="button"
                                        onClick={() => { void startScreenShare(src); }}
                                        className="flex flex-col rounded-xl border border-border bg-muted/20 hover:border-blue-500 hover:bg-blue-500/5 overflow-hidden text-left transition-all cursor-pointer group"
                                    >
                                        <img src={src.thumbnail} alt={src.name} className="w-full aspect-video object-cover bg-black" />
                                        <span className="px-2 py-1.5 text-[11px] font-medium text-foreground truncate w-full group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                            {src.name}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className={cn('relative flex min-h-24 items-start justify-center', buttonCount > 3 ? 'gap-2.5' : buttonCount > 2 ? 'gap-4' : 'gap-8')}>
                {phase === 'incoming' && view && (
                    <>
                        <RoundButton compact={compactButtons} label={tr('Từ chối')} tone="danger" disabled={Boolean(busyAction)} onClick={act('decline', () => bridge.decline())}>
                            <PhoneOffIcon className="size-6" />
                        </RoundButton>
                        {incomingVideo ? (
                            <>
                                <RoundButton compact={compactButtons} label={tr('Chỉ thoại')} tone="neutral" disabled={Boolean(busyAction)} onClick={act('accept', () => bridge.accept({ camera: false }))}>
                                    <PhoneIcon className="size-6" />
                                </RoundButton>
                                <RoundButton compact={compactButtons} label={tr('Nghe máy')} tone="success" disabled={Boolean(busyAction)} onClick={act('accept', () => bridge.accept({ camera: true }))}>
                                    <VideoIcon className="size-6" />
                                </RoundButton>
                            </>
                        ) : (
                            <RoundButton compact={compactButtons} label={tr('Nghe máy')} tone="success" disabled={Boolean(busyAction)} onClick={act('accept', () => bridge.accept())}>
                                <PhoneIcon className="size-6" />
                            </RoundButton>
                        )}
                    </>
                )}
                {live && view && (
                    <>
                        <RoundButton
                            compact={compactButtons}
                            label={view.muted ? tr('Bật micro') : tr('Tắt micro')}
                            tone={view.muted ? 'on' : 'neutral'}
                            pressed={view.muted}
                            overVideo={overVideo}
                            onClick={toggleMute}
                        >
                            {view.muted ? <MicOffIcon className="size-6" /> : <MicIcon className="size-6" />}
                        </RoundButton>
                        {isVideo && (
                            <>
                                <RoundButton
                                    compact
                                    label={view.cameraOn ? tr('Tắt camera') : tr('Bật camera')}
                                    tone={view.cameraOn ? 'neutral' : 'on'}
                                    pressed={!view.cameraOn}
                                    overVideo={overVideo}
                                    onClick={() => {
                                        if (screenSharing) { void stopScreenShare(); }
                                        toggleCamera();
                                    }}
                                >
                                    {view.cameraOn ? <VideoIcon className="size-6" /> : <VideoOffIcon className="size-6" />}
                                </RoundButton>
                                <RoundButton
                                    compact
                                    label={screenSharing ? tr('Dừng chia sẻ') : tr('Chia sẻ MH')}
                                    tone={screenSharing ? 'on' : 'neutral'}
                                    pressed={screenSharing}
                                    overVideo={overVideo}
                                    onClick={() => { void (screenSharing ? stopScreenShare() : openScreenPicker()); }}
                                >
                                    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="2" y="3" width="20" height="14" rx="2" />
                                        <line x1="8" y1="21" x2="16" y2="21" />
                                        <line x1="12" y1="17" x2="12" y2="21" />
                                    </svg>
                                </RoundButton>
                            </>
                        )}
                        {showRecordButton && (
                            <RoundButton
                                compact={compactButtons}
                                label={recording ? tr('Dừng ghi âm') : tr('Ghi âm')}
                                tone={recording ? 'danger' : 'neutral'}
                                pressed={recording}
                                overVideo={overVideo}
                                onClick={() => { void (recording ? stopRecording() : startRecording()); }}
                            >
                                {recording ? (
                                    <span aria-hidden className="size-5 rounded-[0.2rem] bg-current" />
                                ) : (
                                    <span aria-hidden className="flex size-5 items-center justify-center rounded-full border-2 border-current">
                                        <span className="size-2.5 rounded-full bg-red-500" />
                                    </span>
                                )}
                            </RoundButton>
                        )}
                        <RoundButton compact={compactButtons} label={tr('Kết thúc')} tone="danger" overVideo={overVideo} disabled={busyAction === 'hangup'} onClick={act('hangup', () => bridge.hangup())}>
                            <PhoneOffIcon className="size-6" />
                        </RoundButton>
                    </>
                )}
                {ended && (
                    <Button variant="secondary" onClick={() => bridge.close()}>
                        {tr('Đóng')}
                    </Button>
                )}
            </div>
        </div>
    );
}
