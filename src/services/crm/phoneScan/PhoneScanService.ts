/**
 * PhoneScanService: Background multi-account phone scanner for Zagi 4.
 *
 * Preserves the proven Anti-Ban strategy from Zagi 3:
 *  - Single Active Batch Queue with priority & crash recovery (scanning -> pending)
 *  - Weighted multi-account load balancing & automatic failover
 *  - Steady pacing: 90–120s per account (2.5–5s for manual immediate trigger)
 *  - Bulk lookup (getMultiUsersByPhones, max 5 phones) with persistent 60m fallback to single findUser on -216
 *  - Code 50004 warning: 3m cooldown + rollback to pending; 3 consecutive -> escalate to quota pause
 *  - Auto-resume hourly (60m) and daily (00:00) paused batches
 *  - Unified post-processing for BOTH bulk and single paths:
 *      CRM Contact upsert (with splitRealName) + Local Labels + Zalo/CRM Alias + Workflow v4 trigger
 */
import Logger from '../../../utils/Logger';
import { splitRealName } from '../import/nameSplitter';
import { PhoneScanRepository, type PhoneScanDbAdapter } from './PhoneScanRepository';
import {
  classifyPhoneLookupError,
  isRateLimitError,
  isWarningTooFastError,
  parseAssignedAccountWeights,
  selectBestScanAccount,
  type AccountCandidate,
} from './phoneScanErrors';
import type {
  CreatePhoneScanBatchInput,
  CreatePhoneScanBatchResult,
  PhoneScanAccountLimitStatus,
  PhoneScanBatch,
  PhoneScanItem,
  PhoneScanOverallStats,
} from '../../../shared/crm/phoneScanTypes';

export interface ResolvedScanUser {
  uid: string;
  name: string;
  avatar: string;
  gender: number | null;
}

export function extractZaloUserProfile(raw: any, phoneFallback: string = ''): ResolvedScanUser | null {
  if (!raw) return null;
  const u = raw.data ?? raw.response ?? raw;
  if (!u || typeof u !== 'object') return null;
  const uid = String(u.uid || u.userId || u.uId || u.id || '');
  if (!uid || uid === '0' || uid === 'undefined' || uid === 'null') return null;
  const name =
    u.displayName || u.display_name || u.zaloName || u.zalo_name || u.name || u.dpName || phoneFallback;
  const avatar = u.avatar || u.avatarUrl || u.avatar_url || '';
  let gender: number | null = null;
  const gVal = u.gender ?? u.sd?.gender ?? u.sex;
  if (gVal === 0 || gVal === '0' || gVal === 'male' || gVal === 'Male') gender = 0;
  else if (gVal === 1 || gVal === '1' || gVal === 'female' || gVal === 'Female') gender = 1;
  return { uid, name: String(name), avatar: String(avatar), gender };
}

export interface PhoneScanDependencies {
  repo: PhoneScanRepository;
  getOnlineAccounts: () => Array<{ accountId: string; displayName: string; channel: string; online: boolean; auth?: any }>;
  lookupBulk: (accountId: string, phones: string[]) => Promise<any>;
  lookupSingle: (accountId: string, phone: string) => Promise<any>;
  onContactFound: (params: {
    accountId: string;
    batch: PhoneScanBatch;
    item: PhoneScanItem;
    user: ResolvedScanUser;
  }) => Promise<void>;
  emitUpdate: (payload: { batchId?: number }) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const BULK_MODE_COOLDOWN_MS = 60 * 60 * 1000; // 60 min
const WARNING_50004_COOLDOWN_MS = 3 * 60 * 1000; // 3 min
const SINGLE_RATELIMIT_COOLDOWN_MS = 3 * 60 * 1000; // 3 min
const HOURLY_QUOTA_COOLDOWN_MS = 60 * 60 * 1000; // 60 min
const STEADY_PACING_MIN_MS = 90_000;
const STEADY_PACING_JITTER_MS = 30_000;
const MANUAL_PACING_MIN_MS = 2_500;
const MANUAL_PACING_JITTER_MS = 2_500;
const SINGLE_CALL_JITTER_MIN_MS = 1_500;
const SINGLE_CALL_JITTER_RANGE_MS = 1_500;
const MAX_BULK_CHUNK = 5;

export class PhoneScanService {
  private static instance: PhoneScanService | null = null;

  private readonly deps: PhoneScanDependencies;
  private timer: ReturnType<typeof setInterval> | null = null;
  private isProcessing = false;
  private lastAutoResumeCheckDate = '';

  private readonly lastScanTimePerAccount = new Map<string, number>();
  private readonly consecutiveSingleRateLimitCount = new Map<string, number>();
  private readonly consecutive50004Count = new Map<string, number>();
  private readonly accountCooldownUntil = new Map<string, number>();

  constructor(deps?: PhoneScanDependencies) {
    this.deps = deps ?? PhoneScanService.createDefaultDependencies();
  }

  public static getInstance(): PhoneScanService {
    if (!PhoneScanService.instance) {
      PhoneScanService.instance = new PhoneScanService();
    }
    return PhoneScanService.instance;
  }

  private static createDefaultDependencies(): PhoneScanDependencies {
    const getDb = () => require('../../database/DatabaseService').default.getInstance();
    const getConnMgr = () => require('../../../utils/connection/ConnectionManager').default;
    const getZaloSvc = () => require('../../zalo/ZaloService').default;
    const getBroadcaster = () => require('../../event/EventBroadcaster').default;

    const dbAdapter: PhoneScanDbAdapter = {
      exec: (sql) => getDb().exec(sql),
      run: (sql, params = []) => getDb().run(sql, params),
      runInsert: (sql, params = []) => getDb().runInsert(sql, params),
      query: <T>(sql: string, params: any[] = []) => getDb().query(sql, params) as T[],
      queryOne: <T>(sql: string, params: any[] = []) => getDb().queryOne(sql, params) as T | null,
      transaction: <T>(fn: () => T) => getDb().transaction(fn) as T,
      save: () => getDb().save(),
    };
    const repo = new PhoneScanRepository(dbAdapter);

    return {
      repo,
      getOnlineAccounts: () => {
        const db = getDb();
        const accounts = db.getAccounts() || [];
        const conns = getConnMgr().getAllConnections();
        return accounts
          .filter((a: any) => a.is_active !== 0 && (!a.channel || a.channel === 'zalo'))
          .map((a: any) => {
            const id = String(a.zalo_id);
            const conn = conns.get(id);
            return {
              accountId: id,
              displayName: String(a.display_name || a.phone || id),
              channel: String(a.channel || 'zalo'),
              online: Boolean(conn && conn.connected),
              auth: conn?.auth,
            };
          });
      },
      lookupBulk: async (accountId: string, phones: string[]) => {
        const conn = getConnMgr().getConnection(accountId);
        if (!conn) throw new Error('Zalo account disconnected');
        const zaloService = await getZaloSvc().getInstance(conn.auth);
        return await zaloService.getMultiUsersByPhones(phones);
      },
      lookupSingle: async (accountId: string, phone: string) => {
        const conn = getConnMgr().getConnection(accountId);
        if (!conn) throw new Error('Zalo account disconnected');
        const zaloService = await getZaloSvc().getInstance(conn.auth);
        return await zaloService.findUser(phone);
      },
      onContactFound: async ({ accountId, batch, item, user }) => {
        const db = getDb();
        const broadcaster = getBroadcaster();
        const phoneKey = item.phone_normalized || item.phone;
        const phoneDisplay = item.phone || phoneKey;

        // 1. Upsert CRM contact
        const cleanNameSplit = splitRealName(user.name || '');
        const realName = item.real_name || cleanNameSplit.realName || null;
        try {
          db.updateContactProfile(
            accountId,
            user.uid,
            user.name || phoneDisplay,
            user.avatar || '',
            phoneKey,
            'user',
            user.gender
          );
          if (realName) {
            db.run(
              `UPDATE contacts SET real_name = COALESCE(NULLIF(real_name, ''), ?) WHERE owner_zalo_id = ? AND contact_id = ?`,
              [realName, accountId, user.uid]
            );
          }
        } catch (err: any) {
          Logger.warn(`[PhoneScanService] updateContactProfile error: ${err.message}`);
        }

        // 2. Auto-assign local labels
        try {
          const parsed = JSON.parse(batch.auto_tag_ids || '[]');
          const tagIds: number[] = Array.isArray(parsed)
            ? parsed.map(Number).filter((n) => Number.isFinite(n) && n > 0)
            : [];
          for (const tagId of tagIds) {
            db.assignLocalLabelToThread(accountId, tagId, user.uid);
            broadcaster.emit('db:localLabelThreadChanged', {
              action: 'assign',
              ownerZaloId: accountId,
              labelId: tagId,
              threadId: user.uid,
            });
          }
          if (tagIds.length > 0) {
            broadcaster.emit('db:localLabelChanged', { zaloId: accountId });
            broadcaster.emit('ui:threadLabelsChanged', { zaloId: accountId, threadId: user.uid });
          }
        } catch (err: any) {
          Logger.warn(`[PhoneScanService] Auto-tag error: ${err.message}`);
        }

        // 3. Optional Zalo & CRM alias update
        try {
          if (Number(batch.update_zalo_alias) === 1 && batch.name) {
            const rawName = user.name && user.name !== phoneDisplay && user.name !== phoneKey ? user.name : 'Khách';
            const formattedAlias = `${batch.name.trim()} - ${rawName} - ${phoneDisplay}`;
            db.setContactAlias(accountId, user.uid, formattedAlias);
            broadcaster.emit('db:contactAliasChanged', {
              ownerZaloId: accountId,
              contactId: user.uid,
              alias: formattedAlias,
            });
            const conn = getConnMgr().getConnection(accountId);
            if (conn) {
              const zaloService = await getZaloSvc().getInstance(conn.auth);
              if (typeof (zaloService as any).changeFriendAlias === 'function') {
                (zaloService as any).changeFriendAlias(formattedAlias, user.uid).catch(() => {});
              }
            }
          }
        } catch (err: any) {
          Logger.warn(`[PhoneScanService] Alias update error: ${err.message}`);
        }

        // 4. Optional Workflow v4 trigger (now runs for BOTH bulk and single scans!)
        try {
          if (batch.auto_workflow_id) {
            const WorkflowEngineService = require('../../workflow/WorkflowEngineService').default;
            const engine = WorkflowEngineService?.getInstance?.();
            if (engine && typeof engine.triggerPhoneScanEvent === 'function') {
              engine.triggerPhoneScanEvent({
                workflowId: String(batch.auto_workflow_id),
                accountId,
                channel: batch.channel || 'zalo',
                batchId: batch.id,
                batchName: batch.name,
                phone: phoneKey,
                contactUid: user.uid,
                contactName: user.name,
              });
            }
          }
        } catch (err: any) {
          Logger.warn(`[PhoneScanService] Auto-workflow trigger error: ${err.message}`);
        }
      },
      emitUpdate: (payload) => {
        getBroadcaster().emit('crm:phoneScanUpdate', payload);
      },
      now: () => Date.now(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    };
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  private async sleep(ms: number): Promise<void> {
    if (this.deps.sleep) return this.deps.sleep(ms);
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  public getRepository(): PhoneScanRepository {
    return this.deps.repo;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  public start(): void {
    if (this.timer) return;
    Logger.log('[PhoneScanService] Starting background phone scan scheduler...');
    try {
      this.deps.repo.resetInterruptedScanningItems();
    } catch (err: any) {
      Logger.warn(`[PhoneScanService] Startup recovery skipped: ${err?.message || err}`);
    }
    this.timer = setInterval(() => {
      this.tick(false).catch((err) => {
        Logger.error(`[PhoneScanService] Tick error: ${err?.message || err}`);
      });
    }, 4000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      Logger.log('[PhoneScanService] Stopped background phone scan scheduler.');
    }
  }

  // ── Mode & Cooldown Management ────────────────────────────────────────────

  public isInSingleMode(accountId: string): boolean {
    const state = this.deps.repo.getAccountState(accountId);
    if (state.bulkMode !== 'single') return false;
    if (state.bulkSwitchedAt && this.now() - state.bulkSwitchedAt >= BULK_MODE_COOLDOWN_MS) {
      this.deps.repo.setAccountBulkMode(accountId, 'bulk', null);
      Logger.log(`[PhoneScanService] Account ${accountId} restored to bulk mode after 60m cooldown.`);
      return false;
    }
    return true;
  }

  public switchToSingleMode(accountId: string): void {
    const state = this.deps.repo.getAccountState(accountId);
    if (
      state.bulkMode === 'single' &&
      state.bulkSwitchedAt &&
      this.now() - state.bulkSwitchedAt < BULK_MODE_COOLDOWN_MS
    ) {
      return;
    }
    this.deps.repo.setAccountBulkMode(accountId, 'single', this.now());
    Logger.warn(`[PhoneScanService] Account ${accountId} switched to SINGLE mode (findUser) for 60m.`);
  }

  public clearAccountCooldown(accountId: string): void {
    this.accountCooldownUntil.delete(accountId);
    this.consecutiveSingleRateLimitCount.delete(accountId);
    this.consecutive50004Count.delete(accountId);
    this.deps.repo.setAccountPauseState(accountId, null, null);
  }

  // ── Public Operations (used by IPC & MCP) ─────────────────────────────────

  public createBatch(input: CreatePhoneScanBatchInput): CreatePhoneScanBatchResult {
    const result = this.deps.repo.createBatch(input, this.now());
    this.deps.emitUpdate({ batchId: result.batchId });
    return result;
  }

  public getBatches(accountIds?: string[]): PhoneScanBatch[] {
    return this.deps.repo.getBatches(accountIds);
  }

  public getBatchById(batchId: number): PhoneScanBatch | null {
    return this.deps.repo.getBatchById(batchId);
  }

  public getItems(params: {
    batchId: number;
    limit?: number;
    offset?: number;
    status?: string;
    scannedByAccountId?: string;
    search?: string;
  }): { items: PhoneScanItem[]; total: number } {
    return this.deps.repo.getItems(params);
  }

  public getOverallStats(params?: {
    startDate?: number;
    endDate?: number;
    accountIds?: string[];
  }): PhoneScanOverallStats {
    return this.deps.repo.getOverallStats(params);
  }

  public getAccountLimitStatus(): PhoneScanAccountLimitStatus[] {
    const accounts = this.deps.getOnlineAccounts();
    const nowMs = this.now();
    const d = new Date(nowMs);
    const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const oneHourAgo = nowMs - 60 * 60 * 1000;

    return accounts.map((acc) => {
      const state = this.deps.repo.getAccountState(acc.accountId);
      const inSingle = this.isInSingleMode(acc.accountId);
      const memCooldown = this.accountCooldownUntil.get(acc.accountId) || 0;
      const effectivePausedUntil = Math.max(state.pausedUntil || 0, memCooldown) || null;
      return {
        accountId: acc.accountId,
        displayName: acc.displayName,
        channel: acc.channel,
        online: acc.online,
        dailyLimit: state.scanDailyLimit,
        hourlyLimit: state.scanHourlyLimit,
        todayScanned: this.deps.repo.getScanCountSince(acc.accountId, startOfToday),
        hourlyScanned: this.deps.repo.getScanCountSince(acc.accountId, oneHourAgo),
        bulkMode: inSingle ? 'single' : 'bulk',
        bulkSwitchedAt: inSingle ? state.bulkSwitchedAt : null,
        pauseReason: effectivePausedUntil && effectivePausedUntil > nowMs ? state.pauseReason : null,
        pausedUntil: effectivePausedUntil && effectivePausedUntil > nowMs ? effectivePausedUntil : null,
      };
    });
  }

  public updateBatchStatus(
    batchId: number,
    status: 'active' | 'queued' | 'paused',
    pauseReason: 'manual' | 'priority_preempted' | null = null
  ): void {
    if (status === 'active') {
      const currentActive = this.deps.repo.getActiveBatch();
      if (currentActive && currentActive.id !== batchId) {
        this.deps.repo.updateBatchStatus(batchId, 'queued', 'priority_preempted', null, this.now());
      } else {
        this.deps.repo.updateBatchStatus(batchId, 'active', null, null, this.now());
      }
    } else {
      this.deps.repo.updateBatchStatus(batchId, status, pauseReason ?? (status === 'paused' ? 'manual' : null), null, this.now());
      if (status === 'paused') {
        this.promoteNextQueuedBatch();
      }
    }
    this.deps.emitUpdate({ batchId });
  }

  public deleteBatch(batchId: number): void {
    this.deps.repo.deleteBatch(batchId);
    this.promoteNextQueuedBatch();
    this.deps.emitUpdate({ batchId });
  }

  public promoteNextQueuedBatch(): boolean {
    if (this.deps.repo.getActiveBatch()) return false;
    const next = this.deps.repo.getNextQueuedBatch();
    if (!next) return false;
    this.deps.repo.updateBatchStatus(next.id, 'active', null, null, this.now());
    Logger.log(`[PhoneScanService] Promoted queued batch "${next.name}" (id=${next.id}) to ACTIVE.`);
    this.deps.emitUpdate({ batchId: next.id });
    return true;
  }

  public async triggerImmediateScan(): Promise<void> {
    await this.tick(true);
  }

  /**
   * Push all `found` contacts of a scan batch into a new DRAFT CRM campaign.
   * Always saved as `draft` so the user reviews before sending.
   */
  public createDraftCampaignFromBatch(params: {
    batchId: number;
    ownerAccountId: string;
    campaignName?: string;
    templateMessage?: string;
    delaySeconds?: number;
  }): { campaignId: number; contactsAdded: number; name: string } {
    const batch = this.deps.repo.getBatchById(params.batchId);
    if (!batch) throw new Error(`Không tìm thấy đợt quét #${params.batchId}`);

    const foundItems = this.deps.repo.getFoundItemsForBatch(params.batchId);
    if (foundItems.length === 0) {
      throw new Error('Đợt quét chưa có số điện thoại nào tìm thấy tài khoản.');
    }

    const db = require('../../database/DatabaseService').default.getInstance();
    const campaignName = (params.campaignName || '').trim() || `Chiến dịch từ quét: ${batch.name}`;
    const delaySeconds = Math.max(30, Number(params.delaySeconds) || 60);

    const campaignId = db.saveCRMCampaign({
      id: 0,
      owner_zalo_id: params.ownerAccountId,
      name: campaignName,
      template_message: params.templateMessage || '',
      friend_request_message: '',
      campaign_type: 'message',
      mixed_config: '',
      status: 'draft',
      delay_seconds: delaySeconds,
      delay_min_seconds: delaySeconds,
      delay_max_seconds: delaySeconds + 15,
      per_contact_delay_min_seconds: 0,
      per_contact_delay_max_seconds: 0,
      daily_send_limit: 50,
      daily_start_time: '',
    });

    if (!campaignId) throw new Error('Không tạo được chiến dịch nháp');

    const contactRows = foundItems.map((it) => ({
      contactId: String(it.contact_uid),
      displayName: it.contact_name || it.real_name || it.phone,
      avatar: it.contact_avatar || '',
      phone: it.phone_normalized || it.phone,
    }));

    const addRes = db.addCampaignContacts(campaignId, params.ownerAccountId, contactRows);
    db.save();

    return {
      campaignId,
      contactsAdded: addRes.added,
      name: campaignName,
    };
  }

  // ── Scheduler Tick ────────────────────────────────────────────────────────

  public checkAutoResumeQuotas(): void {
    const nowMs = this.now();
    const hourlyResumed = this.deps.repo.resumeExpiredHourlyBatches(nowMs);
    if (hourlyResumed > 0) {
      Logger.log(`[PhoneScanService] Auto-resumed ${hourlyResumed} hourly-paused batch(es).`);
      this.deps.emitUpdate({});
    }

    const todayStr = new Date(nowMs).toLocaleDateString('en-CA');
    if (!this.lastAutoResumeCheckDate) {
      this.lastAutoResumeCheckDate = todayStr;
      return;
    }
    if (this.lastAutoResumeCheckDate !== todayStr) {
      const dailyResumed = this.deps.repo.resumeDailyQuotaBatches(nowMs);
      if (dailyResumed > 0) {
        Logger.log(`[PhoneScanService] Auto-resumed ${dailyResumed} quota-paused batch(es) for ${todayStr}.`);
        this.deps.emitUpdate({});
      }
      this.lastAutoResumeCheckDate = todayStr;
    }
  }

  public async tick(isManual: boolean = false): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      this.checkAutoResumeQuotas();

      let activeBatch = this.deps.repo.getActiveBatch();
      if (!activeBatch && this.promoteNextQueuedBatch()) {
        activeBatch = this.deps.repo.getActiveBatch();
      }
      if (!activeBatch) return;

      const pendingItems = this.deps.repo.getPendingItemsForBatch(activeBatch.id, 500);
      if (pendingItems.length === 0) {
        if (this.deps.repo.getScanningCountForBatch(activeBatch.id) === 0) {
          this.deps.repo.updateBatchStatus(activeBatch.id, 'completed', null, null, this.now());
          this.deps.emitUpdate({ batchId: activeBatch.id });
          this.promoteNextQueuedBatch();
        }
        return;
      }

      const onlineAccounts = this.deps.getOnlineAccounts().filter((a) => a.online);
      if (onlineAccounts.length === 0) return;

      const { accountIds: assignedList, weightMap } = parseAssignedAccountWeights(activeBatch.assigned_account_id);
      const eligibleIds = onlineAccounts
        .map((a) => a.accountId)
        .filter((id) => assignedList.length === 0 || assignedList.includes(id));

      if (eligibleIds.length === 0) return;

      const nowMs = this.now();
      const d = new Date(nowMs);
      const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const oneHourAgo = nowMs - 60 * 60 * 1000;

      const batchCounts = this.deps.repo.getBatchAccountCounts(activeBatch.id);
      const totalBatchProcessed = Object.values(batchCounts).reduce((a, b) => a + b, 0);
      const accountsUsedInTick = new Set<string>();
      let remaining = [...pendingItems];

      while (remaining.length > 0) {
        const candidates: AccountCandidate[] = [];
        for (const accountId of eligibleIds) {
          if (accountsUsedInTick.has(accountId)) continue;
          const state = this.deps.repo.getAccountState(accountId);
          if (state.pausedUntil && state.pausedUntil > nowMs) continue;
          const memCooldown = this.accountCooldownUntil.get(accountId) || 0;
          if (memCooldown > nowMs) continue;

          const dailyLimit = Math.min(state.scanDailyLimit, activeBatch.daily_limit || state.scanDailyLimit);
          const hourlyLimit = Math.min(state.scanHourlyLimit, activeBatch.hourly_limit || state.scanHourlyLimit);
          const todayCount = this.deps.repo.getScanCountSince(accountId, startOfToday);
          const hourlyCount = this.deps.repo.getScanCountSince(accountId, oneHourAgo);
          const availableQuota = Math.min(dailyLimit - todayCount, hourlyLimit - hourlyCount);

          if (availableQuota > 0) {
            candidates.push({
              accountId,
              availableQuota,
              hourlyCount,
              batchProcessedCount: batchCounts[accountId] || 0,
            });
          }
        }

        const picked = selectBestScanAccount(candidates, weightMap, totalBatchProcessed);
        if (!picked) {
          // Check if all eligible accounts are out of daily quota or paused
          const allExhausted = eligibleIds.every((id) => {
            const state = this.deps.repo.getAccountState(id);
            if (state.pausedUntil && state.pausedUntil > nowMs) return true;
            const dailyLimit = Math.min(state.scanDailyLimit, activeBatch!.daily_limit || state.scanDailyLimit);
            return this.deps.repo.getScanCountSince(id, startOfToday) >= dailyLimit;
          });
          if (allExhausted) {
            this.deps.repo.updateBatchStatus(activeBatch.id, 'paused', 'daily_quota', null, nowMs);
            this.deps.emitUpdate({ batchId: activeBatch.id });
            this.promoteNextQueuedBatch();
          }
          break;
        }

        const { accountId, availableQuota } = picked;
        const lastScan = this.lastScanTimePerAccount.get(accountId) || 0;
        const pacingDelay = isManual
          ? MANUAL_PACING_MIN_MS + Math.random() * MANUAL_PACING_JITTER_MS
          : STEADY_PACING_MIN_MS + Math.random() * STEADY_PACING_JITTER_MS;

        if (lastScan > 0 && nowMs - lastScan < pacingDelay) {
          accountsUsedInTick.add(accountId);
          continue;
        }

        const singleMode = this.isInSingleMode(accountId);
        const maxChunk = singleMode ? 1 : MAX_BULK_CHUNK;
        const chunkSize = Math.min(maxChunk, availableQuota, remaining.length);
        if (chunkSize <= 0) {
          accountsUsedInTick.add(accountId);
          continue;
        }

        const chunkItems = remaining.slice(0, chunkSize);
        remaining = remaining.slice(chunkSize);
        accountsUsedInTick.add(accountId);

        for (const item of chunkItems) {
          this.deps.repo.updateItemStatus({
            itemId: item.id,
            status: 'scanning',
            scannedByAccountId: accountId,
            nowMs,
          });
        }
        this.deps.emitUpdate({ batchId: activeBatch.id });
        this.lastScanTimePerAccount.set(accountId, nowMs);

        await this.executeChunkScan(chunkItems, activeBatch, accountId, eligibleIds);
      }
    } finally {
      this.isProcessing = false;
    }
  }

  // ── Core Chunk Execution & Anti-Ban Handlers ──────────────────────────────

  private async handleWarning50004(
    accountId: string,
    batchId: number,
    itemIdsToRollback: number[],
    eligibleIds: string[]
  ): Promise<void> {
    const count = (this.consecutive50004Count.get(accountId) || 0) + 1;
    this.consecutive50004Count.set(accountId, count);

    if (count >= 3) {
      this.consecutive50004Count.delete(accountId);
      await this.handleRateLimit(accountId, batchId, itemIdsToRollback[0] ?? null, eligibleIds);
      return;
    }

    const cooldownUntil = this.now() + WARNING_50004_COOLDOWN_MS;
    this.accountCooldownUntil.set(accountId, cooldownUntil);
    this.deps.repo.setAccountPauseState(accountId, 'hourly_quota', cooldownUntil);
    for (const id of itemIdsToRollback) {
      this.deps.repo.rollbackItemToPending(id);
    }
    Logger.warn(`[PhoneScanService] Code 50004 on ${accountId} (${count}/3). Cooldown 3m.`);
    this.deps.emitUpdate({ batchId });
  }

  private async handleRateLimit(
    accountId: string,
    batchId: number,
    triggerItemId: number | null,
    eligibleIds: string[]
  ): Promise<void> {
    const nowMs = this.now();
    this.deps.repo.rollbackScanningItemsForAccount(accountId);

    if (triggerItemId !== null) {
      this.deps.repo.updateItemStatus({
        itemId: triggerItemId,
        status: 'error',
        scannedByAccountId: accountId,
        errorMsg: 'Tài khoản Zalo đã đạt giới hạn quét SĐT (Mã -216). Vui lòng chờ reset giờ/ngày hoặc đổi nick',
        nowMs,
      });
    }

    const state = this.deps.repo.getAccountState(accountId);
    const d = new Date(nowMs);
    const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const oneHourAgo = nowMs - 60 * 60 * 1000;
    const dailyCount = this.deps.repo.getScanCountSince(accountId, startOfToday);

    const isDailyExceeded = dailyCount >= state.scanDailyLimit;
    const pauseReason = isDailyExceeded ? 'daily_quota' : 'hourly_quota';
    const pausedUntil = isDailyExceeded
      ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime() + 1
      : nowMs + HOURLY_QUOTA_COOLDOWN_MS;

    this.deps.repo.setAccountPauseState(accountId, pauseReason, pausedUntil);

    const hasFailover = eligibleIds.some((id) => {
      if (id === accountId) return false;
      const st = this.deps.repo.getAccountState(id);
      if (st.pausedUntil && st.pausedUntil > nowMs) return false;
      const dc = this.deps.repo.getScanCountSince(id, startOfToday);
      const hc = this.deps.repo.getScanCountSince(id, oneHourAgo);
      return dc < st.scanDailyLimit && hc < st.scanHourlyLimit;
    });

    if (!hasFailover) {
      this.deps.repo.updateBatchStatus(batchId, 'paused', pauseReason, pausedUntil, nowMs);
    }
    this.deps.emitUpdate({ batchId });
  }

  private async executeChunkScan(
    chunkItems: PhoneScanItem[],
    batch: PhoneScanBatch,
    accountId: string,
    eligibleIds: string[]
  ): Promise<void> {
    const phones = chunkItems.map((it) => it.phone_normalized || it.phone);
    let mapObj: Record<string, any> = {};
    let useSingleMode = this.isInSingleMode(accountId);

    if (!useSingleMode) {
      try {
        const res = await this.deps.lookupBulk(accountId, phones);
        const rawResult = res?.data ?? res?.response ?? res;

        if (isWarningTooFastError(res) || isWarningTooFastError(rawResult)) {
          await this.handleWarning50004(
            accountId,
            batch.id,
            chunkItems.map((c) => c.id),
            eligibleIds
          );
          return;
        }
        if (isRateLimitError(res) || isRateLimitError(rawResult)) {
          this.switchToSingleMode(accountId);
          useSingleMode = true;
        } else if (rawResult && typeof rawResult === 'object') {
          mapObj = rawResult;
        }
      } catch (err: any) {
        if (isWarningTooFastError(err)) {
          await this.handleWarning50004(
            accountId,
            batch.id,
            chunkItems.map((c) => c.id),
            eligibleIds
          );
          return;
        }
        if (isRateLimitError(err)) {
          this.switchToSingleMode(accountId);
        }
        useSingleMode = true;
      }
    }

    for (let idx = 0; idx < chunkItems.length; idx++) {
      const item = chunkItems[idx];
      const phoneKey = item.phone_normalized || item.phone;
      const phoneRaw = item.phone || phoneKey;
      let resolved: ResolvedScanUser | null = null;
      let notFoundMsg = 'SĐT chưa đăng ký tài khoản Zalo';

      if (useSingleMode) {
        await this.sleep(SINGLE_CALL_JITTER_MIN_MS + Math.random() * SINGLE_CALL_JITTER_RANGE_MS);
        try {
          const findRes = await this.deps.lookupSingle(accountId, phoneKey);
          if (isWarningTooFastError(findRes) || isWarningTooFastError(findRes?.data)) {
            await this.handleWarning50004(
              accountId,
              batch.id,
              chunkItems.slice(idx).map((c) => c.id),
              eligibleIds
            );
            return;
          }
          if (isRateLimitError(findRes) || isRateLimitError(findRes?.data)) {
            throw Object.assign(new Error('Zalo -216 rate limit on findUser'), { code: -216 });
          }
          resolved = extractZaloUserProfile(findRes, phoneRaw);
          if (resolved) {
            this.consecutiveSingleRateLimitCount.delete(accountId);
            this.consecutive50004Count.delete(accountId);
          }
        } catch (findErr: any) {
          const classified = classifyPhoneLookupError(findErr);
          notFoundMsg = classified.errorMsg;

          if (classified.isTooFast) {
            await this.handleWarning50004(
              accountId,
              batch.id,
              chunkItems.slice(idx).map((c) => c.id),
              eligibleIds
            );
            return;
          }
          if (classified.isRateLimit) {
            const count = (this.consecutiveSingleRateLimitCount.get(accountId) || 0) + 1;
            this.consecutiveSingleRateLimitCount.set(accountId, count);
            if (count < 3) {
              this.accountCooldownUntil.set(accountId, this.now() + SINGLE_RATELIMIT_COOLDOWN_MS);
              for (const rem of chunkItems.slice(idx)) {
                this.deps.repo.rollbackItemToPending(rem.id);
              }
              this.deps.emitUpdate({ batchId: batch.id });
              return;
            }
            this.consecutiveSingleRateLimitCount.delete(accountId);
            await this.handleRateLimit(accountId, batch.id, item.id, eligibleIds);
            return;
          }
          if (classified.isTemp) {
            this.deps.repo.rollbackItemToPending(item.id, classified.errorMsg);
            continue;
          }
        }
      } else {
        const altKey = phoneKey.startsWith('84')
          ? '0' + phoneKey.slice(2)
          : '84' + phoneKey.replace(/^0/, '');
        const rawUser = mapObj[phoneKey] || mapObj[phoneRaw] || mapObj[altKey];
        resolved = extractZaloUserProfile(rawUser, phoneRaw);

        // Instant single fallback if bulk missed this number
        if (!resolved) {
          try {
            const findRes = await this.deps.lookupSingle(accountId, phoneKey);
            if (!isRateLimitError(findRes) && !isWarningTooFastError(findRes)) {
              resolved = extractZaloUserProfile(findRes, phoneRaw);
            }
          } catch {
            // Keep not_found
          }
        }
      }

      if (resolved) {
        this.deps.repo.updateItemStatus({
          itemId: item.id,
          status: 'found',
          scannedByAccountId: accountId,
          contactUid: resolved.uid,
          contactName: resolved.name,
          contactAvatar: resolved.avatar,
          nowMs: this.now(),
        });
        await this.deps.onContactFound({ accountId, batch, item, user: resolved });
      } else {
        this.deps.repo.updateItemStatus({
          itemId: item.id,
          status: 'not_found',
          scannedByAccountId: accountId,
          errorMsg: notFoundMsg,
          nowMs: this.now(),
        });
      }
    }

    this.deps.emitUpdate({ batchId: batch.id });
  }
}

export default PhoneScanService;
