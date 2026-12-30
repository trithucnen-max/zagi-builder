import { useCallback, useEffect, useState } from 'react';
import ipc from '@/lib/ipc';

export const CALL_TRANSCRIBER_PLUGIN_ID = 'io.github.trithucnen-max.call-transcriber';

export interface TranscriberEntry {
  text: string;
  summary?: string;
  summaryModel?: string;
  elapsedSec?: number;
  realtimeFactor?: number;
  stereo?: boolean;
}

/**
 * Shared hook checking whether Zagi Call Transcriber (tinyasr) is installed & enabled.
 * When not installed or disabled, `installed` is false so all related buttons stay hidden.
 */
export function useCallTranscriber() {
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    let alive = true;
    (ipc.plugins as any)?.list?.()
      .then((res: any) => {
        if (!alive) return;
        const list = res?.plugins || (Array.isArray(res) ? res : []);
        const found = list.find((p: any) => p.id === CALL_TRANSCRIBER_PLUGIN_ID && (p.status === 'enabled' || p.enabled === true));
        setInstalled(Boolean(found));
      })
      .catch(() => {
        if (alive) setInstalled(false);
      });
    return () => { alive = false; };
  }, []);

  const call = useCallback(async (name: string, params: Record<string, any>) => {
    const res = await (ipc.plugins as any)?.invoke?.(CALL_TRANSCRIBER_PLUGIN_ID, 'backend.call', { name, params });
    if (!res?.success) throw new Error(res?.error || 'Lỗi gọi plugin Zagi Call Transcriber');
    return res.result;
  }, []);

  const getCached = useCallback(async (filePath: string): Promise<TranscriberEntry | null> => {
    if (!installed || !filePath) return null;
    try {
      const res = await call('getTranscript', { filePath });
      const e = res?.entry;
      if (!e?.transcript) return null;
      return {
        text: e.transcript,
        summary: e.summary || undefined,
        summaryModel: e.summaryModel || undefined,
        elapsedSec: e.elapsedSec,
        realtimeFactor: e.realtimeFactor,
        stereo: Boolean(e.stereo),
      };
    } catch {
      return null;
    }
  }, [installed, call]);

  const transcribe = useCallback(async (filePath: string, rightLabel?: string): Promise<TranscriberEntry> => {
    const res = await call('transcribe', {
      filePath,
      rightLabel: rightLabel || 'Khách hàng',
      splitStereo: true,
    });
    const e = res?.entry;
    if (!e?.transcript) throw new Error('Không trích xuất được nội dung văn bản.');
    return {
      text: e.transcript,
      summary: e.summary || undefined,
      summaryModel: e.summaryModel || undefined,
      elapsedSec: e.elapsedSec,
      realtimeFactor: e.realtimeFactor,
      stereo: Boolean(e.stereo),
    };
  }, [call]);

  const summarize = useCallback(async (filePath: string, transcript: string) => {
    return call('summarize', { filePath, transcript });
  }, [call]);

  const refineTranscript = useCallback(async (filePath: string, transcript: string) => {
    return call('refineTranscript', { filePath, transcript });
  }, [call]);

  const saveCrmNote = useCallback(async (params: {
    accountId: string;
    contactId: string;
    fileName: string;
    transcript: string;
    summary?: string;
    durationSec?: number;
  }) => {
    return call('saveCrmNote', params);
  }, [call]);

  const createTask = useCallback(async (params: {
    fileName: string;
    filePath?: string;
    durationSec?: number;
    transcript: string;
    summary?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
  }) => {
    return call('createErpTask', params);
  }, [call]);

  const deleteRecordings = useCallback(async (filePaths: string[], skipDbSync = true) => {
    return call('deleteRecordings', { filePaths, skipDbSync });
  }, [call]);

  return { installed, getCached, transcribe, refineTranscript, summarize, saveCrmNote, createTask, deleteRecordings };
}
