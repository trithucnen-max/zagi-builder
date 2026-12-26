/**
 * Pure error classification and weighted account selection helpers for PhoneScanService.
 * Integrates with ZaloErrorDictionary so error messages stay consistent across CRM.
 */
import { ZALO_ERROR_DICTIONARY } from '../ZaloErrorDictionary';
import type { PhoneScanErrorClassification } from '../../../shared/crm/phoneScanTypes';

export function extractErrorCode(err: any): number {
  if (!err) return 0;
  const raw = err?.errorCode ?? err?.code ?? err?.error_code ?? err?.data?.error_code ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

export function isWarningTooFastError(err: any): boolean {
  if (!err) return false;
  const code = extractErrorCode(err);
  const msg = String(err?.message || err?.error_message || err?.error || '').toLowerCase();
  return code === 50004 || msg.includes('50004') || msg.includes('quá nhanh');
}

export function isRateLimitError(err: any): boolean {
  if (!err) return false;
  const code = extractErrorCode(err);
  const msg = String(err?.message || err?.error_message || err?.error || '').toLowerCase();
  return (
    code === -216 ||
    code === 216 ||
    code === 50004 ||
    msg.includes('-216') ||
    msg.includes('search limit') ||
    msg.includes('find user limit') ||
    msg.includes('quá nhiều lần') ||
    msg.includes('quá nhiều') ||
    msg.includes('quá hạn') ||
    msg.includes('quá số lần tìm') ||
    msg.includes('hạn ngạch')
  );
}

export function classifyPhoneLookupError(err: any): PhoneScanErrorClassification {
  const code = extractErrorCode(err);
  const msg = String(err?.message || err?.error_message || err?.error || '').toLowerCase();

  const isTooFast = isWarningTooFastError(err);
  const isRateLimit =
    !isTooFast &&
    (code === -216 ||
      code === 216 ||
      msg.includes('-216') ||
      msg.includes('216') ||
      msg.includes('search limit') ||
      msg.includes('find user limit') ||
      msg.includes('quá số lần tìm') ||
      msg.includes('quá nhiều') ||
      msg.includes('hạn ngạch'));

  const isPrivacy =
    [201, -201, 202, -202, 204, -204, 214, 576, 579, 5001].includes(code) ||
    msg.includes('chặn') ||
    msg.includes('riêng tư') ||
    msg.includes('privacy') ||
    msg.includes('không cho phép') ||
    msg.includes('tắt tìm kiếm') ||
    msg.includes('không nhận tin nhắn') ||
    msg.includes('stranger');

  const isTemp =
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound') ||
    msg.includes('disconnected') ||
    msg.includes('socket') ||
    msg.includes('network');

  const dictEntry = code !== 0 ? ZALO_ERROR_DICTIONARY[code] : undefined;

  let errorMsg = 'SĐT chưa đăng ký tài khoản Zalo';
  if (isRateLimit) {
    errorMsg =
      dictEntry?.userMessage ||
      'Tài khoản Zalo đã đạt giới hạn quét SĐT (Mã -216). Vui lòng chờ reset giờ/ngày hoặc đổi nick';
  } else if (isTooFast) {
    errorMsg =
      dictEntry?.userMessage ||
      'Tần suất tìm kiếm quá nhanh (Mã 50004). Đang tạm nghỉ 3 phút để bảo vệ tài khoản';
  } else if (isPrivacy) {
    errorMsg =
      dictEntry?.userMessage ||
      'Khách hàng cài đặt quyền riêng tư (Tắt tìm kiếm qua SĐT / Chặn người lạ)';
  } else if (isTemp) {
    errorMsg = `Lỗi kết nối tạm thời (${err?.message || 'Network'}), hệ thống sẽ tự động thử lại`;
  } else if (dictEntry?.userMessage) {
    errorMsg = dictEntry.userMessage;
  }

  return { code, errorMsg, isPrivacy, isRateLimit, isTooFast, isTemp };
}

/**
 * Parse assigned account string: "id1:50,id2:30,id3:20" or "id1,id2".
 */
export function parseAssignedAccountWeights(assignedAccountId: string | null | undefined): {
  accountIds: string[];
  weightMap: Map<string, number>;
} {
  const accountIds: string[] = [];
  const weightMap = new Map<string, number>();
  if (!assignedAccountId) return { accountIds, weightMap };

  const parts = String(assignedAccountId)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    const [rawId, rawWeight] = part.split(':');
    const cleanId = rawId?.trim();
    if (!cleanId) continue;
    accountIds.push(cleanId);
    const weight = rawWeight ? parseFloat(rawWeight) : 0;
    if (Number.isFinite(weight) && weight > 0) {
      weightMap.set(cleanId, weight);
    }
  }
  return { accountIds, weightMap };
}

export interface AccountCandidate {
  accountId: string;
  availableQuota: number;
  hourlyCount: number;
  batchProcessedCount: number;
}

/**
 * Weighted deficit scoring: picks the eligible account most behind its target share,
 * breaking ties by fewest hourly scans.
 */
export function selectBestScanAccount(
  candidates: AccountCandidate[],
  weightMap: Map<string, number>,
  totalBatchProcessed: number
): { accountId: string; availableQuota: number } | null {
  if (candidates.length === 0) return null;

  const defaultWeight = 100 / candidates.length;
  const totalAssignedWeight =
    Array.from(weightMap.values()).reduce((sum, w) => sum + w, 0) ||
    candidates.length * defaultWeight;

  let best: { accountId: string; availableQuota: number } | null = null;
  let highestScore = -Infinity;

  for (const c of candidates) {
    if (c.availableQuota <= 0) continue;
    const targetWeight = weightMap.get(c.accountId) ?? defaultWeight;
    const targetShare = targetWeight / (totalAssignedWeight || 1);
    const actualShare = totalBatchProcessed > 0 ? c.batchProcessedCount / totalBatchProcessed : 0;
    const deficit = targetShare - actualShare;
    const score = deficit * 1000 - c.hourlyCount;

    if (score > highestScore) {
      highestScore = score;
      best = { accountId: c.accountId, availableQuota: c.availableQuota };
    }
  }

  return best;
}
