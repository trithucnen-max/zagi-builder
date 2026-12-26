/**
 * PhoneScanRepository: SQLite persistence for multi-channel Phone Scan (Zalo engine first).
 * Works against DatabaseService or any lightweight SQLite adapter (e.g. node:sqlite in Jest).
 */
import { normalizePhone } from '../import/phoneNormalizer';
import type {
  CreatePhoneScanBatchInput,
  CreatePhoneScanBatchResult,
  PhoneScanBatch,
  PhoneScanBatchStatus,
  PhoneScanChannel,
  PhoneScanItem,
  PhoneScanItemStatus,
  PhoneScanOverallStats,
  PhoneScanPauseReason,
} from '../../../shared/crm/phoneScanTypes';

export interface PhoneScanDbAdapter {
  exec(sql: string): void;
  run(sql: string, params?: any[]): void;
  runInsert(sql: string, params?: any[]): number;
  query<T>(sql: string, params?: any[]): T[];
  queryOne<T>(sql: string, params?: any[]): T | null;
  transaction<T>(fn: () => T): T;
  save?(): void;
}

export interface AccountScanState {
  accountId: string;
  bulkMode: 'bulk' | 'single';
  bulkSwitchedAt: number | null;
  pauseReason: string | null;
  pausedUntil: number | null;
  scanDailyLimit: number;
  scanHourlyLimit: number;
}

export const DEFAULT_DAILY_SCAN_LIMIT = 100;
export const DEFAULT_HOURLY_SCAN_LIMIT = 30;

export class PhoneScanRepository {
  private schemaReady = false;

  constructor(private readonly db: PhoneScanDbAdapter) {}

  public ensureTables(): void {
    if (this.schemaReady) return;

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS phone_scan_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL DEFAULT 'zalo',
        name TEXT NOT NULL,
        assigned_account_id TEXT,
        auto_tag_ids TEXT NOT NULL DEFAULT '[]',
        daily_limit INTEGER NOT NULL DEFAULT ${DEFAULT_DAILY_SCAN_LIMIT},
        hourly_limit INTEGER NOT NULL DEFAULT ${DEFAULT_HOURLY_SCAN_LIMIT},
        priority INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        pause_reason TEXT,
        paused_until INTEGER,
        queued_at INTEGER,
        scheduled_time TEXT NOT NULL DEFAULT '',
        skip_crm_existing INTEGER NOT NULL DEFAULT 0,
        auto_workflow_id TEXT,
        update_zalo_alias INTEGER NOT NULL DEFAULT 0,
        total_count INTEGER NOT NULL DEFAULT 0,
        scanned_count INTEGER NOT NULL DEFAULT 0,
        found_count INTEGER NOT NULL DEFAULT 0,
        not_found_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        duplicate_count INTEGER NOT NULL DEFAULT 0,
        completed_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS phone_scan_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        channel TEXT NOT NULL DEFAULT 'zalo',
        phone TEXT NOT NULL,
        phone_normalized TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        contact_uid TEXT,
        contact_name TEXT,
        contact_avatar TEXT,
        real_name TEXT,
        full_name_raw TEXT,
        error_msg TEXT,
        scanned_by_account_id TEXT,
        scanned_at INTEGER,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(batch_id) REFERENCES phone_scan_batches(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_psi_batch_status ON phone_scan_items(batch_id, status);
      CREATE INDEX IF NOT EXISTS idx_psi_account_time ON phone_scan_items(scanned_by_account_id, scanned_at);

      CREATE TABLE IF NOT EXISTS phone_scan_account_state (
        account_id TEXT PRIMARY KEY,
        bulk_mode TEXT NOT NULL DEFAULT 'bulk',
        bulk_switched_at INTEGER,
        pause_reason TEXT,
        paused_until INTEGER,
        scan_daily_limit INTEGER NOT NULL DEFAULT ${DEFAULT_DAILY_SCAN_LIMIT},
        scan_hourly_limit INTEGER NOT NULL DEFAULT ${DEFAULT_HOURLY_SCAN_LIMIT},
        updated_at INTEGER NOT NULL DEFAULT 0
      );
    `);

    this.migrateLegacySchema();
    this.schemaReady = true;
  }

  /**
   * Auto-upgrade legacy Zagi v3 phone_scan tables (which lacked `channel` and used `zalo_uid/name/avatar`).
   */
  private migrateLegacySchema(): void {
    const batchCols = new Set(
      this.db.query<{ name: string }>('PRAGMA table_info(phone_scan_batches)').map((r) => r.name),
    );
    const batchAdditions: Array<[string, string]> = [
      ['channel', "TEXT NOT NULL DEFAULT 'zalo'"],
      ['pause_reason', 'TEXT'],
      ['paused_until', 'INTEGER'],
      ['queued_at', 'INTEGER'],
      ['scheduled_time', "TEXT NOT NULL DEFAULT ''"],
      ['skip_crm_existing', 'INTEGER NOT NULL DEFAULT 0'],
      ['auto_workflow_id', 'TEXT'],
      ['update_zalo_alias', 'INTEGER NOT NULL DEFAULT 0'],
      ['completed_at', 'INTEGER'],
    ];
    let migrated = false;
    for (const [col, def] of batchAdditions) {
      if (!batchCols.has(col)) {
        this.db.exec(`ALTER TABLE phone_scan_batches ADD COLUMN ${col} ${def}`);
        migrated = true;
      }
    }

    const itemCols = new Set(
      this.db.query<{ name: string }>('PRAGMA table_info(phone_scan_items)').map((r) => r.name),
    );
    const itemAdditions: Array<[string, string]> = [
      ['channel', "TEXT NOT NULL DEFAULT 'zalo'"],
      ['contact_uid', 'TEXT'],
      ['contact_name', 'TEXT'],
      ['contact_avatar', 'TEXT'],
      ['real_name', 'TEXT'],
      ['full_name_raw', 'TEXT'],
    ];
    for (const [col, def] of itemAdditions) {
      if (!itemCols.has(col)) {
        this.db.exec(`ALTER TABLE phone_scan_items ADD COLUMN ${col} ${def}`);
        migrated = true;
      }
    }

    // Backfill legacy zalo_* columns into contact_* once if present
    if (migrated && itemCols.has('zalo_uid')) {
      this.db.exec(`
        UPDATE phone_scan_items
        SET contact_uid = COALESCE(contact_uid, zalo_uid),
            contact_name = COALESCE(contact_name, zalo_name),
            contact_avatar = COALESCE(contact_avatar, zalo_avatar)
        WHERE contact_uid IS NULL AND zalo_uid IS NOT NULL;
      `);
    }

    if (migrated) {
      this.db.save?.();
    }
  }

  public resetInterruptedScanningItems(): void {
    this.ensureTables();
    this.db.run(`UPDATE phone_scan_items SET status = 'pending', scanned_by_account_id = NULL WHERE status = 'scanning'`);
    this.db.save?.();
  }

  public createBatch(input: CreatePhoneScanBatchInput, nowMs: number = Date.now()): CreatePhoneScanBatchResult {
    this.ensureTables();
    const channel: PhoneScanChannel = input.channel || 'zalo';
    const dailyLimit = Math.max(1, Number(input.dailyLimit) || DEFAULT_DAILY_SCAN_LIMIT);
    const hourlyLimit = Math.max(1, Number(input.hourlyLimit) || DEFAULT_HOURLY_SCAN_LIMIT);
    const autoTagIdsJson = JSON.stringify(
      Array.isArray(input.autoTagIds) ? input.autoTagIds.map(Number).filter(n => Number.isFinite(n) && n > 0) : []
    );

    // Optional CRM existing phone set
    const existingCrmPhones = new Set<string>();
    if (input.skipCrmExisting) {
      try {
        const rows = this.db.query<{ phone: string }>(
          `SELECT DISTINCT phone FROM contacts WHERE phone IS NOT NULL AND phone != ''`
        );
        for (const r of rows) {
          const res = normalizePhone(r.phone);
          if (res.valid && res.normalized) existingCrmPhones.add(res.normalized);
        }
      } catch {
        // contacts table may not exist in isolated unit tests
      }
    }

    const seenInBatch = new Set<string>();
    const validItems: Array<{ phone: string; normalized: string; realName: string | null; fullNameRaw: string | null }> = [];
    let duplicateCount = 0;
    let skippedCrmCount = 0;

    for (const rawEntry of input.phones || []) {
      const rawPhone = typeof rawEntry === 'string' ? rawEntry : rawEntry?.phone || '';
      const trimmed = rawPhone.trim();
      if (!trimmed) continue;
      const phoneRes = normalizePhone(trimmed);
      if (!phoneRes.valid || !phoneRes.normalized) continue;
      const normalized = phoneRes.normalized;

      if (seenInBatch.has(normalized)) {
        duplicateCount++;
        continue;
      }
      if (input.skipCrmExisting && existingCrmPhones.has(normalized)) {
        skippedCrmCount++;
        continue;
      }
      seenInBatch.add(normalized);
      validItems.push({
        phone: trimmed,
        normalized,
        realName: typeof rawEntry === 'string' ? null : (rawEntry.realName || null),
        fullNameRaw: typeof rawEntry === 'string' ? null : (rawEntry.fullNameRaw || null),
      });
    }

    const requestedStatus = input.status || 'active';
    const existingActive = this.db.queryOne<{ id: number }>(
      `SELECT id FROM phone_scan_batches WHERE status = 'active' LIMIT 1`
    );

    let finalStatus: PhoneScanBatchStatus = requestedStatus;
    let queuedAt: number | null = null;
    if (validItems.length === 0) {
      finalStatus = 'completed';
    } else if (requestedStatus === 'active' && existingActive) {
      finalStatus = 'queued';
      queuedAt = nowMs;
    } else if (requestedStatus === 'queued') {
      queuedAt = nowMs;
    }

    const batchId = this.db.transaction(() => {
      const id = this.db.runInsert(
        `INSERT INTO phone_scan_batches (
          channel, name, assigned_account_id, auto_tag_ids, daily_limit, hourly_limit,
          priority, status, queued_at, scheduled_time, skip_crm_existing,
          auto_workflow_id, update_zalo_alias, total_count, duplicate_count,
          completed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          channel,
          input.name.trim(),
          input.assignedAccountId || null,
          autoTagIdsJson,
          dailyLimit,
          hourlyLimit,
          Number(input.priority) || 0,
          finalStatus,
          queuedAt,
          input.scheduledTime || '',
          input.skipCrmExisting ? 1 : 0,
          input.autoWorkflowId ? String(input.autoWorkflowId) : null,
          input.updateZaloAlias ? 1 : 0,
          validItems.length,
          duplicateCount + skippedCrmCount,
          validItems.length === 0 ? nowMs : null,
          nowMs,
        ]
      );

      for (const item of validItems) {
        this.db.run(
          `INSERT INTO phone_scan_items (
            batch_id, channel, phone, phone_normalized, status, real_name, full_name_raw, created_at
          ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`,
          [id, channel, item.phone, item.normalized, item.realName, item.fullNameRaw, nowMs]
        );
      }
      return id;
    });

    this.db.save?.();
    const queuePosition = finalStatus === 'queued' ? this.getQueuedPosition(batchId) : 0;

    return {
      batchId,
      totalInserted: validItems.length,
      duplicateCount,
      skippedCrmCount,
      status: finalStatus,
      queuePosition,
    };
  }

  public getBatches(accountIds?: string[]): PhoneScanBatch[] {
    this.ensureTables();
    const all = this.db.query<PhoneScanBatch>(
      `SELECT * FROM phone_scan_batches
       ORDER BY
         CASE status WHEN 'active' THEN 0 WHEN 'queued' THEN 1 WHEN 'paused' THEN 2 ELSE 3 END ASC,
         priority DESC,
         COALESCE(queued_at, created_at) ASC,
         id DESC`
    );
    if (!accountIds || accountIds.length === 0) return all;
    const allowed = new Set(accountIds.map(String));
    return all.filter(b => {
      if (!b.assigned_account_id) return true;
      const assigned = b.assigned_account_id.split(',').map(p => p.split(':')[0].trim()).filter(Boolean);
      return assigned.some(id => allowed.has(id));
    });
  }

  public getBatchById(batchId: number): PhoneScanBatch | null {
    this.ensureTables();
    return this.db.queryOne<PhoneScanBatch>(`SELECT * FROM phone_scan_batches WHERE id = ?`, [batchId]);
  }

  public getActiveBatch(): PhoneScanBatch | null {
    this.ensureTables();
    return this.db.queryOne<PhoneScanBatch>(`SELECT * FROM phone_scan_batches WHERE status = 'active' LIMIT 1`);
  }

  public getNextQueuedBatch(): PhoneScanBatch | null {
    this.ensureTables();
    return this.db.queryOne<PhoneScanBatch>(
      `SELECT * FROM phone_scan_batches
       WHERE status = 'queued'
       ORDER BY priority DESC, COALESCE(queued_at, created_at) ASC, id ASC
       LIMIT 1`
    );
  }

  public getQueuedPosition(batchId: number): number {
    this.ensureTables();
    const queued = this.db.query<{ id: number }>(
      `SELECT id FROM phone_scan_batches
       WHERE status = 'queued'
       ORDER BY priority DESC, COALESCE(queued_at, created_at) ASC, id ASC`
    );
    const idx = queued.findIndex(r => r.id === batchId);
    return idx >= 0 ? idx + 1 : 0;
  }

  public getPendingItemsForBatch(batchId: number, limit: number = 500): PhoneScanItem[] {
    this.ensureTables();
    return this.db.query<PhoneScanItem>(
      `SELECT * FROM phone_scan_items
       WHERE batch_id = ? AND status = 'pending'
       ORDER BY id ASC
       LIMIT ?`,
      [batchId, limit]
    );
  }

  public getItems(params: {
    batchId: number;
    limit?: number;
    offset?: number;
    status?: string;
    scannedByAccountId?: string;
    search?: string;
  }): { items: PhoneScanItem[]; total: number } {
    this.ensureTables();
    const where: string[] = ['batch_id = ?'];
    const binds: any[] = [params.batchId];

    if (params.status && params.status !== 'all') {
      where.push('status = ?');
      binds.push(params.status);
    }
    if (params.scannedByAccountId) {
      where.push('scanned_by_account_id = ?');
      binds.push(params.scannedByAccountId);
    }
    if (params.search && params.search.trim()) {
      const like = `%${params.search.trim()}%`;
      where.push('(phone LIKE ? OR phone_normalized LIKE ? OR contact_name LIKE ? OR real_name LIKE ?)');
      binds.push(like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const countRow = this.db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM phone_scan_items WHERE ${whereSql}`,
      binds
    );
    const limit = Math.min(500, Math.max(1, Number(params.limit) || 100));
    const offset = Math.max(0, Number(params.offset) || 0);
    const items = this.db.query<PhoneScanItem>(
      `SELECT * FROM phone_scan_items WHERE ${whereSql} ORDER BY id ASC LIMIT ? OFFSET ?`,
      [...binds, limit, offset]
    );
    return { items, total: Number(countRow?.cnt) || 0 };
  }

  public getFoundItemsForBatch(batchId: number): PhoneScanItem[] {
    this.ensureTables();
    return this.db.query<PhoneScanItem>(
      `SELECT * FROM phone_scan_items WHERE batch_id = ? AND status = 'found' AND contact_uid IS NOT NULL ORDER BY id ASC`,
      [batchId]
    );
  }

  public updateItemStatus(params: {
    itemId: number;
    status: PhoneScanItemStatus;
    scannedByAccountId?: string | null;
    contactUid?: string | null;
    contactName?: string | null;
    contactAvatar?: string | null;
    errorMsg?: string | null;
    nowMs?: number;
  }): void {
    this.ensureTables();
    const nowMs = params.nowMs ?? Date.now();
    const isTerminal = params.status === 'found' || params.status === 'not_found' || params.status === 'error';

    this.db.run(
      `UPDATE phone_scan_items
       SET status = ?,
           scanned_by_account_id = COALESCE(?, scanned_by_account_id),
           contact_uid = COALESCE(?, contact_uid),
           contact_name = COALESCE(?, contact_name),
           contact_avatar = COALESCE(?, contact_avatar),
           error_msg = ?,
           scanned_at = CASE WHEN ? = 1 THEN ? ELSE scanned_at END
       WHERE id = ?`,
      [
        params.status,
        params.scannedByAccountId ?? null,
        params.contactUid ?? null,
        params.contactName ?? null,
        params.contactAvatar ?? null,
        params.errorMsg ?? null,
        isTerminal ? 1 : 0,
        nowMs,
        params.itemId,
      ]
    );

    if (isTerminal) {
      const row = this.db.queryOne<{ batch_id: number }>(`SELECT batch_id FROM phone_scan_items WHERE id = ?`, [params.itemId]);
      if (row) this.recomputeBatchCounts(row.batch_id);
    }
  }

  public rollbackItemToPending(itemId: number, errorMsg: string | null = null): void {
    this.ensureTables();
    this.db.run(
      `UPDATE phone_scan_items
       SET status = 'pending', scanned_by_account_id = NULL, scanned_at = NULL, error_msg = ?
       WHERE id = ?`,
      [errorMsg, itemId]
    );
  }

  public rollbackScanningItemsForAccount(accountId: string): void {
    this.ensureTables();
    this.db.run(
      `UPDATE phone_scan_items
       SET status = 'pending', scanned_by_account_id = NULL, scanned_at = NULL
       WHERE scanned_by_account_id = ? AND status = 'scanning'`,
      [accountId]
    );
  }

  public recomputeBatchCounts(batchId: number): void {
    this.ensureTables();
    const stats = this.db.queryOne<{
      total: number;
      found: number;
      not_found: number;
      error: number;
    }>(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'found' THEN 1 ELSE 0 END) as found,
        SUM(CASE WHEN status = 'not_found' THEN 1 ELSE 0 END) as not_found,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as error
       FROM phone_scan_items WHERE batch_id = ?`,
      [batchId]
    );
    if (!stats) return;
    const found = Number(stats.found) || 0;
    const notFound = Number(stats.not_found) || 0;
    const err = Number(stats.error) || 0;
    const scanned = found + notFound + err;
    this.db.run(
      `UPDATE phone_scan_batches
       SET total_count = ?, scanned_count = ?, found_count = ?, not_found_count = ?, error_count = ?
       WHERE id = ?`,
      [Number(stats.total) || 0, scanned, found, notFound, err, batchId]
    );
  }

  public updateBatchStatus(
    batchId: number,
    status: PhoneScanBatchStatus,
    pauseReason: PhoneScanPauseReason = null,
    pausedUntil: number | null = null,
    nowMs: number = Date.now()
  ): void {
    this.ensureTables();
    const queuedAt = status === 'queued' ? nowMs : null;
    const completedAt = status === 'completed' ? nowMs : null;
    this.db.run(
      `UPDATE phone_scan_batches
       SET status = ?,
           pause_reason = ?,
           paused_until = ?,
           queued_at = COALESCE(?, queued_at),
           completed_at = COALESCE(?, completed_at)
       WHERE id = ?`,
      [status, pauseReason, pausedUntil, queuedAt, completedAt, batchId]
    );
    this.db.save?.();
  }

  public updateBatchPriority(batchId: number, priority: number): void {
    this.ensureTables();
    this.db.run(`UPDATE phone_scan_batches SET priority = ? WHERE id = ?`, [priority, batchId]);
    this.db.save?.();
  }

  public reorderBatches(orderedBatchIds: number[]): void {
    this.ensureTables();
    this.db.transaction(() => {
      const total = orderedBatchIds.length;
      orderedBatchIds.forEach((id, idx) => {
        this.db.run(`UPDATE phone_scan_batches SET priority = ? WHERE id = ?`, [total - idx, id]);
      });
    });
    this.db.save?.();
  }

  public deleteBatch(batchId: number): void {
    this.ensureTables();
    this.db.transaction(() => {
      this.db.run(`DELETE FROM phone_scan_items WHERE batch_id = ?`, [batchId]);
      this.db.run(`DELETE FROM phone_scan_batches WHERE id = ?`, [batchId]);
    });
    this.db.save?.();
  }

  public getBatchAccountCounts(batchId: number): Record<string, number> {
    this.ensureTables();
    const rows = this.db.query<{ scanned_by_account_id: string; cnt: number }>(
      `SELECT scanned_by_account_id, COUNT(*) as cnt
       FROM phone_scan_items
       WHERE batch_id = ? AND scanned_by_account_id IS NOT NULL
       GROUP BY scanned_by_account_id`,
      [batchId]
    );
    const out: Record<string, number> = {};
    for (const r of rows) {
      if (r.scanned_by_account_id) out[r.scanned_by_account_id] = Number(r.cnt) || 0;
    }
    return out;
  }

  public getScanningCountForBatch(batchId: number): number {
    this.ensureTables();
    const row = this.db.queryOne<{ sc: number }>(
      `SELECT COUNT(*) as sc FROM phone_scan_items WHERE batch_id = ? AND status = 'scanning'`,
      [batchId]
    );
    return Number(row?.sc) || 0;
  }

  // ── Per-Account Scan State & Quotas ───────────────────────────────────────

  public getAccountState(accountId: string): AccountScanState {
    this.ensureTables();
    const row = this.db.queryOne<any>(
      `SELECT * FROM phone_scan_account_state WHERE account_id = ?`,
      [accountId]
    );
    return {
      accountId,
      bulkMode: row?.bulk_mode === 'single' ? 'single' : 'bulk',
      bulkSwitchedAt: row?.bulk_switched_at ? Number(row.bulk_switched_at) : null,
      pauseReason: row?.pause_reason || null,
      pausedUntil: row?.paused_until ? Number(row.paused_until) : null,
      scanDailyLimit: Number(row?.scan_daily_limit) || DEFAULT_DAILY_SCAN_LIMIT,
      scanHourlyLimit: Number(row?.scan_hourly_limit) || DEFAULT_HOURLY_SCAN_LIMIT,
    };
  }

  public setAccountBulkMode(accountId: string, mode: 'bulk' | 'single', switchedAt: number | null = null): void {
    this.ensureTables();
    const now = Date.now();
    this.db.run(
      `INSERT INTO phone_scan_account_state (account_id, bulk_mode, bulk_switched_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET
         bulk_mode = excluded.bulk_mode,
         bulk_switched_at = excluded.bulk_switched_at,
         updated_at = excluded.updated_at`,
      [accountId, mode, switchedAt, now]
    );
    this.db.save?.();
  }

  public setAccountPauseState(accountId: string, pauseReason: string | null, pausedUntil: number | null): void {
    this.ensureTables();
    const now = Date.now();
    this.db.run(
      `INSERT INTO phone_scan_account_state (account_id, pause_reason, paused_until, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET
         pause_reason = excluded.pause_reason,
         paused_until = excluded.paused_until,
         updated_at = excluded.updated_at`,
      [accountId, pauseReason, pausedUntil, now]
    );
    this.db.save?.();
  }

  public setAccountLimits(accountId: string, dailyLimit: number, hourlyLimit: number): void {
    this.ensureTables();
    const now = Date.now();
    this.db.run(
      `INSERT INTO phone_scan_account_state (account_id, scan_daily_limit, scan_hourly_limit, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET
         scan_daily_limit = excluded.scan_daily_limit,
         scan_hourly_limit = excluded.scan_hourly_limit,
         updated_at = excluded.updated_at`,
      [accountId, Math.max(1, dailyLimit), Math.max(1, hourlyLimit), now]
    );
    this.db.save?.();
  }

  public getScanCountSince(accountId: string, sinceMs: number): number {
    this.ensureTables();
    const row = this.db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM phone_scan_items
       WHERE scanned_by_account_id = ? AND scanned_at >= ? AND status IN ('found', 'not_found', 'error')`,
      [accountId, sinceMs]
    );
    return Number(row?.cnt) || 0;
  }

  public resumeExpiredHourlyBatches(nowMs: number = Date.now()): number {
    this.ensureTables();
    const paused = this.db.query<{ id: number }>(
      `SELECT id FROM phone_scan_batches
       WHERE status = 'paused' AND pause_reason = 'hourly_quota'
         AND (paused_until IS NULL OR paused_until <= ?)`,
      [nowMs]
    );
    if (paused.length === 0) return 0;
    this.db.run(
      `UPDATE phone_scan_batches
       SET status = 'queued', pause_reason = 'auto_resumed_hourly', queued_at = ?, paused_until = NULL
       WHERE status = 'paused' AND pause_reason = 'hourly_quota'
         AND (paused_until IS NULL OR paused_until <= ?)`,
      [nowMs, nowMs]
    );
    this.db.save?.();
    return paused.length;
  }

  public resumeDailyQuotaBatches(nowMs: number = Date.now()): number {
    this.ensureTables();
    const paused = this.db.query<{ id: number }>(
      `SELECT id FROM phone_scan_batches
       WHERE status = 'paused' AND pause_reason IN ('daily_quota', 'hourly_quota')`
    );
    if (paused.length === 0) return 0;
    this.db.run(
      `UPDATE phone_scan_batches
       SET status = 'queued', pause_reason = 'auto_resumed_daily', queued_at = ?, paused_until = NULL
       WHERE status = 'paused' AND pause_reason IN ('daily_quota', 'hourly_quota')`,
      [nowMs]
    );
    this.db.save?.();
    return paused.length;
  }

  public getOverallStats(params?: {
    startDate?: number;
    endDate?: number;
    accountIds?: string[];
  }): PhoneScanOverallStats {
    this.ensureTables();
    const batchWhere: string[] = ['1=1'];
    const batchBinds: any[] = [];
    if (params?.startDate) {
      batchWhere.push('created_at >= ?');
      batchBinds.push(params.startDate);
    }
    if (params?.endDate) {
      batchWhere.push('created_at <= ?');
      batchBinds.push(params.endDate);
    }

    const batches = this.db.query<PhoneScanBatch>(
      `SELECT * FROM phone_scan_batches WHERE ${batchWhere.join(' AND ')}`,
      batchBinds
    );

    const allowed = params?.accountIds?.length ? new Set(params.accountIds.map(String)) : null;
    const filteredBatches = allowed
      ? batches.filter(b => {
          if (!b.assigned_account_id) return true;
          const ids = b.assigned_account_id.split(',').map(p => p.split(':')[0].trim());
          return ids.some(id => allowed.has(id));
        })
      : batches;

    let activeBatches = 0;
    let queuedBatches = 0;
    let completedBatches = 0;
    let totalPhones = 0;
    let scannedPhones = 0;
    let foundPhones = 0;
    let notFoundPhones = 0;
    let errorPhones = 0;

    for (const b of filteredBatches) {
      if (b.status === 'active') activeBatches++;
      else if (b.status === 'queued') queuedBatches++;
      else if (b.status === 'completed') completedBatches++;
      totalPhones += Number(b.total_count) || 0;
      scannedPhones += Number(b.scanned_count) || 0;
      foundPhones += Number(b.found_count) || 0;
      notFoundPhones += Number(b.not_found_count) || 0;
      errorPhones += Number(b.error_count) || 0;
    }

    const pendingPhones = Math.max(0, totalPhones - scannedPhones);
    const foundRate = scannedPhones > 0 ? Math.round((foundPhones / scannedPhones) * 1000) / 10 : 0;

    const itemWhere: string[] = ['scanned_by_account_id IS NOT NULL'];
    const itemBinds: any[] = [];
    if (params?.startDate) {
      itemWhere.push('scanned_at >= ?');
      itemBinds.push(params.startDate);
    }
    if (params?.endDate) {
      itemWhere.push('scanned_at <= ?');
      itemBinds.push(params.endDate);
    }

    const byAccRows = this.db.query<any>(
      `SELECT
         scanned_by_account_id as accountId,
         COUNT(*) as scanned,
         SUM(CASE WHEN status = 'found' THEN 1 ELSE 0 END) as found,
         SUM(CASE WHEN status = 'not_found' THEN 1 ELSE 0 END) as notFound,
         SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as error
       FROM phone_scan_items
       WHERE ${itemWhere.join(' AND ')}
       GROUP BY scanned_by_account_id`,
      itemBinds
    );

    const byAccount = byAccRows
      .filter(r => !allowed || allowed.has(String(r.accountId)))
      .map(r => ({
        accountId: String(r.accountId),
        scanned: Number(r.scanned) || 0,
        found: Number(r.found) || 0,
        notFound: Number(r.notFound) || 0,
        error: Number(r.error) || 0,
      }));

    return {
      totalBatches: filteredBatches.length,
      activeBatches,
      queuedBatches,
      completedBatches,
      totalPhones,
      scannedPhones,
      foundPhones,
      notFoundPhones,
      errorPhones,
      pendingPhones,
      foundRate,
      byAccount,
    };
  }
}
