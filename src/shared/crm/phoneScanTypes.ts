/**
 * Shared types for Phone Scan (multi-channel schema, Zalo engine first).
 */

export type PhoneScanChannel = 'zalo' | 'whatsapp' | 'telegram_user';

export type PhoneScanBatchStatus = 'active' | 'queued' | 'paused' | 'completed';

export type PhoneScanItemStatus = 'pending' | 'scanning' | 'found' | 'not_found' | 'error';

export type PhoneScanPauseReason =
  | 'manual'
  | 'hourly_quota'
  | 'daily_quota'
  | 'priority_preempted'
  | 'auto_resumed_hourly'
  | 'auto_resumed_daily'
  | null;

export interface PhoneScanBatch {
  id: number;
  channel: PhoneScanChannel;
  name: string;
  /** Comma-separated account IDs with optional weights: "id1:50,id2:30,id3:20" or "id1,id2" */
  assigned_account_id: string | null;
  auto_tag_ids: string; // JSON number[]
  daily_limit: number;
  hourly_limit: number;
  priority: number;
  status: PhoneScanBatchStatus;
  pause_reason: PhoneScanPauseReason;
  paused_until: number | null;
  queued_at: number | null;
  scheduled_time: string;
  skip_crm_existing: number;
  auto_workflow_id: string | null;
  update_zalo_alias: number;
  total_count: number;
  scanned_count: number;
  found_count: number;
  not_found_count: number;
  error_count: number;
  duplicate_count: number;
  completed_at: number | null;
  created_at: number;
}

export interface PhoneScanItem {
  id: number;
  batch_id: number;
  channel: PhoneScanChannel;
  phone: string;
  phone_normalized: string;
  status: PhoneScanItemStatus;
  contact_uid: string | null;
  contact_name: string | null;
  contact_avatar: string | null;
  real_name: string | null;
  full_name_raw: string | null;
  error_msg: string | null;
  scanned_by_account_id: string | null;
  scanned_at: number | null;
  created_at: number;
}

export interface PhoneScanPhoneInput {
  phone: string;
  realName?: string | null;
  fullNameRaw?: string | null;
}

export interface CreatePhoneScanBatchInput {
  name: string;
  channel?: PhoneScanChannel;
  assignedAccountId?: string | null;
  autoTagIds?: number[];
  dailyLimit?: number;
  hourlyLimit?: number;
  priority?: number;
  status?: 'active' | 'queued' | 'paused';
  scheduledTime?: string;
  skipCrmExisting?: boolean;
  autoWorkflowId?: string | null;
  updateZaloAlias?: boolean;
  phones: Array<string | PhoneScanPhoneInput>;
}

export interface CreatePhoneScanBatchResult {
  batchId: number;
  totalInserted: number;
  duplicateCount: number;
  skippedCrmCount: number;
  status: PhoneScanBatchStatus;
  queuePosition: number;
}

export interface PhoneScanAccountLimitStatus {
  accountId: string;
  displayName: string;
  channel: string;
  online: boolean;
  dailyLimit: number;
  hourlyLimit: number;
  todayScanned: number;
  hourlyScanned: number;
  bulkMode: 'bulk' | 'single';
  bulkSwitchedAt: number | null;
  pauseReason: string | null;
  pausedUntil: number | null;
}

export interface PhoneScanOverallStats {
  totalBatches: number;
  activeBatches: number;
  queuedBatches: number;
  completedBatches: number;
  totalPhones: number;
  scannedPhones: number;
  foundPhones: number;
  notFoundPhones: number;
  errorPhones: number;
  pendingPhones: number;
  foundRate: number;
  byAccount: Array<{
    accountId: string;
    scanned: number;
    found: number;
    notFound: number;
    error: number;
  }>;
}

export interface PhoneScanErrorClassification {
  code: number;
  errorMsg: string;
  isPrivacy: boolean;
  isRateLimit: boolean;
  isTooFast: boolean;
  isTemp: boolean;
}
