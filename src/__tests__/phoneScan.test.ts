import { DatabaseSync } from 'node:sqlite';
import { PhoneScanRepository, type PhoneScanDbAdapter } from '../services/crm/phoneScan/PhoneScanRepository';
import { PhoneScanService } from '../services/crm/phoneScan/PhoneScanService';
import {
  classifyPhoneLookupError,
  isRateLimitError,
  isWarningTooFastError,
  parseAssignedAccountWeights,
  selectBestScanAccount,
} from '../services/crm/phoneScan/phoneScanErrors';
import { makePhoneScanTools } from '../services/mcp/tools/phoneScan';
import { McpToolRegistry } from '../services/mcp/tools/registry';

function createInMemoryDbAdapter(): { adapter: PhoneScanDbAdapter; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  const adapter: PhoneScanDbAdapter = {
    exec: (sql: string) => raw.exec(sql),
    run: (sql: string, params: any[] = []) => {
      raw.prepare(sql).run(...params);
    },
    runInsert: (sql: string, params: any[] = []) => {
      const res = raw.prepare(sql).run(...params);
      return Number(res.lastInsertRowid) || 0;
    },
    query: <T>(sql: string, params: any[] = []): T[] => raw.prepare(sql).all(...params) as T[],
    queryOne: <T>(sql: string, params: any[] = []): T | null => (raw.prepare(sql).get(...params) as T) ?? null,
    transaction: <T>(fn: () => T): T => {
      raw.exec('BEGIN');
      try {
        const res = fn();
        raw.exec('COMMIT');
        return res;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
    save: () => {},
  };
  return { adapter, raw };
}

describe('phoneScanErrors & weighted account selection', () => {
  test('classifies -216 rate limit, 50004 too fast, privacy, and network errors accurately', () => {
    expect(isRateLimitError({ errorCode: -216 })).toBe(true);
    expect(isWarningTooFastError({ code: 50004 })).toBe(true);

    const rl = classifyPhoneLookupError({ errorCode: -216 });
    expect(rl.isRateLimit).toBe(true);
    expect(rl.isTooFast).toBe(false);

    const fast = classifyPhoneLookupError({ code: 50004, message: 'Quá nhanh' });
    expect(fast.isTooFast).toBe(true);

    const privacy = classifyPhoneLookupError({ error_code: 5001 });
    expect(privacy.isPrivacy).toBe(true);

    const net = classifyPhoneLookupError(new Error('socket timeout ECONNRESET'));
    expect(net.isTemp).toBe(true);
  });

  test('parses weighted account strings and picks account most behind target share', () => {
    const { accountIds, weightMap } = parseAssignedAccountWeights('acc1:70, acc2:30');
    expect(accountIds).toEqual(['acc1', 'acc2']);
    expect(weightMap.get('acc1')).toBe(70);
    expect(weightMap.get('acc2')).toBe(30);

    // acc1 has 50% actual vs 70% target -> deficit +0.20; acc2 has 50% vs 30% -> deficit -0.20
    const picked = selectBestScanAccount(
      [
        { accountId: 'acc1', availableQuota: 20, hourlyCount: 5, batchProcessedCount: 5 },
        { accountId: 'acc2', availableQuota: 20, hourlyCount: 5, batchProcessedCount: 5 },
      ],
      weightMap,
      10
    );
    expect(picked?.accountId).toBe('acc1');
  });
});

describe('PhoneScanRepository (SQLite)', () => {
  test('enforces single active batch queue, deduplicates phones, and skips existing CRM contacts', () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    raw.exec(`CREATE TABLE contacts (owner_zalo_id TEXT, contact_id TEXT, phone TEXT)`);
    raw.prepare(`INSERT INTO contacts VALUES ('acc1', 'u1', '0901234567')`).run();

    const repo = new PhoneScanRepository(adapter);
    const b1 = repo.createBatch({
      name: 'Batch 1',
      skipCrmExisting: true,
      phones: ['0901234567', '0987654321', '0987654321', '0912345678'],
    });

    expect(b1.status).toBe('active');
    expect(b1.totalInserted).toBe(2);
    expect(b1.duplicateCount).toBe(1);
    expect(b1.skippedCrmCount).toBe(1);

    const b2 = repo.createBatch({
      name: 'Batch 2',
      phones: ['0933333333'],
    });
    expect(b2.status).toBe('queued');
    expect(b2.queuePosition).toBe(1);

    raw.close();
  });

  test('recovers interrupted scanning items and auto-resumes expired hourly batches', () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    const now = 1_700_000_000_000;

    const b1 = repo.createBatch({ name: 'Crash Test', phones: ['0987654321'] }, now);
    const items = repo.getPendingItemsForBatch(b1.batchId);
    repo.updateItemStatus({ itemId: items[0].id, status: 'scanning', scannedByAccountId: 'acc1', nowMs: now });
    expect(repo.getPendingItemsForBatch(b1.batchId)).toHaveLength(0);

    repo.resetInterruptedScanningItems();
    expect(repo.getPendingItemsForBatch(b1.batchId)).toHaveLength(1);

    // Pause hourly and auto-resume after 60m
    repo.updateBatchStatus(b1.batchId, 'paused', 'hourly_quota', now + 60_000, now);
    expect(repo.resumeExpiredHourlyBatches(now + 30_000)).toBe(0);
    expect(repo.resumeExpiredHourlyBatches(now + 60_001)).toBe(1);
    expect(repo.getBatchById(b1.batchId)?.status).toBe('queued');

    raw.close();
  });
});

describe('PhoneScanService Engine (Anti-Ban, Fallback & Failover)', () => {
  test('executes bulk scan and invokes onContactFound for every resolved contact', async () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    const foundCallbacks: string[] = [];
    let currentTime = 1_700_000_000_000;

    const svc = new PhoneScanService({
      repo,
      getOnlineAccounts: () => [{ accountId: 'acc1', displayName: 'Nick 1', channel: 'zalo', online: true }],
      lookupBulk: async (_accId, phones) => ({
        [phones[0]]: { uid: 'uid_1', displayName: 'Khách A', avatar: 'http://a' },
        [phones[1]]: null,
      }),
      lookupSingle: async () => null,
      onContactFound: async ({ user }) => {
        foundCallbacks.push(user.uid);
      },
      emitUpdate: () => {},
      now: () => currentTime,
      sleep: async () => {},
    });

    const b = svc.createBatch({
      name: 'Bulk Test',
      autoWorkflowId: 'wf_1',
      phones: ['0987654321', '0912345678'],
    });

    await svc.tick(true);

    const updated = svc.getBatchById(b.batchId)!;
    expect(updated.found_count).toBe(1);
    expect(updated.not_found_count).toBe(1);
    expect(foundCallbacks).toEqual(['uid_1']);

    // Next tick completes batch
    await svc.tick(true);
    expect(svc.getBatchById(b.batchId)?.status).toBe('completed');
    raw.close();
  });

  test('switches account to persistent SINGLE mode on bulk -216 and falls back to findUser', async () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    const singleCalls: string[] = [];
    let currentTime = 1_700_000_000_000;

    const svc = new PhoneScanService({
      repo,
      getOnlineAccounts: () => [{ accountId: 'acc1', displayName: 'Nick 1', channel: 'zalo', online: true }],
      lookupBulk: async () => {
        throw Object.assign(new Error('Search limit -216'), { errorCode: -216 });
      },
      lookupSingle: async (_accId, phone) => {
        singleCalls.push(phone);
        return { uid: 'uid_single', displayName: 'Khách Single' };
      },
      onContactFound: async () => {},
      emitUpdate: () => {},
      now: () => currentTime,
      sleep: async () => {},
    });

    const b = svc.createBatch({ name: 'Fallback Test', phones: ['0987654321'] });
    await svc.tick(true);

    expect(svc.isInSingleMode('acc1')).toBe(true);
    expect(singleCalls).toHaveLength(1);
    expect(svc.getBatchById(b.batchId)?.found_count).toBe(1);

    // After 60 minutes, bulk mode auto-restores
    currentTime += 60 * 60 * 1000 + 1;
    expect(svc.isInSingleMode('acc1')).toBe(false);
    raw.close();
  });

  test('handles 50004 warning with 3m cooldown and rolls back item to pending', async () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    const now = 1_700_000_000_000;

    const svc = new PhoneScanService({
      repo,
      getOnlineAccounts: () => [{ accountId: 'acc1', displayName: 'Nick 1', channel: 'zalo', online: true }],
      lookupBulk: async () => {
        throw Object.assign(new Error('Quá nhanh'), { code: 50004 });
      },
      lookupSingle: async () => null,
      onContactFound: async () => {},
      emitUpdate: () => {},
      now: () => now,
      sleep: async () => {},
    });

    const b = svc.createBatch({ name: '50004 Test', phones: ['0987654321'] });
    await svc.tick(true);

    // Item rolled back to pending; account paused for 3 minutes
    expect(repo.getPendingItemsForBatch(b.batchId)).toHaveLength(1);
    const state = repo.getAccountState('acc1');
    expect(state.pausedUntil).toBe(now + 3 * 60 * 1000);
    raw.close();
  });

  test('fails over to secondary account when primary exhausts 3 consecutive findUser -216', async () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    let currentTime = 1_700_000_000_000;

    const svc = new PhoneScanService({
      repo,
      getOnlineAccounts: () => [
        { accountId: 'acc1', displayName: 'Nick 1', channel: 'zalo', online: true },
        { accountId: 'acc2', displayName: 'Nick 2', channel: 'zalo', online: true },
      ],
      lookupBulk: async () => {
        throw Object.assign(new Error('-216'), { errorCode: -216 });
      },
      lookupSingle: async (accId) => {
        if (accId === 'acc1') throw Object.assign(new Error('-216'), { errorCode: -216 });
        return { uid: 'uid_from_acc2', displayName: 'Found by Nick 2' };
      },
      onContactFound: async () => {},
      emitUpdate: () => {},
      now: () => currentTime,
      sleep: async () => {},
    });

    // Force acc1 into single mode and trigger 3x -216 across cooldowns
    svc.switchToSingleMode('acc1');
    const b = svc.createBatch({
      name: 'Failover Test',
      assignedAccountId: 'acc1:90,acc2:10',
      phones: ['0987654321', '0912345678'],
    });

    await svc.tick(true);
    // acc2 should have picked up at least one item and batch stays active
    const batch = svc.getBatchById(b.batchId)!;
    expect(batch.status).toBe('active');
    expect(batch.found_count).toBeGreaterThanOrEqual(1);
    raw.close();
  });
});

describe('MCP Phone Scan Tools', () => {
  test('registers cleanly in McpToolRegistry and creates batches as PAUSED for safety', async () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    const repo = new PhoneScanRepository(adapter);
    const svc = new PhoneScanService({
      repo,
      getOnlineAccounts: () => [{ accountId: 'acc1', displayName: 'Nick 1', channel: 'zalo', online: true }],
      lookupBulk: async () => ({}),
      lookupSingle: async () => null,
      onContactFound: async () => {},
      emitUpdate: () => {},
    });

    const tools = makePhoneScanTools({ getService: () => svc });
    expect(() => new McpToolRegistry(tools)).not.toThrow();

    const createTool = tools.find((t) => t.name === 'create_phone_scan_batch')!;
    const listTool = tools.find((t) => t.name === 'list_phone_scan_batches')!;
    const getTool = tools.find((t) => t.name === 'get_phone_scan_batch')!;

    const mockCtx: any = { now: () => Date.now() };
    const created = await createTool.run(
      {
        name: 'MCP Batch',
        phones: ['0901234567', { phone: '0987654321', real_name: 'Anh Minh' }],
        daily_limit: 100,
        hourly_limit: 30,
        skip_crm_existing: true,
        update_zalo_alias: false,
      },
      mockCtx
    );
    expect(created.data.status).toBe('paused');
    expect(created.data.total_inserted).toBe(2);

    const listed = await listTool.run({ include_quotas: true }, mockCtx);
    expect(listed.data.batches).toHaveLength(1);
    expect(listed.data.quotas).toHaveLength(1);

    const detail = await getTool.run(
      { batch_id: created.data.batch_id, status: 'all', limit: 50, offset: 0 },
      mockCtx
    );
    expect(detail.data.total).toBe(2);
    expect(detail.data.items).toHaveLength(2);

    raw.close();
  });

  test('auto-migrates legacy Zagi v3 phone_scan tables without channel/contact_uid columns', () => {
    const { adapter, raw } = createInMemoryDbAdapter();
    adapter.exec(`
      CREATE TABLE phone_scan_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        assigned_account_id TEXT,
        auto_tag_ids TEXT NOT NULL DEFAULT '[]',
        daily_limit INTEGER NOT NULL DEFAULT 100,
        hourly_limit INTEGER NOT NULL DEFAULT 30,
        priority INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        total_count INTEGER NOT NULL DEFAULT 0,
        scanned_count INTEGER NOT NULL DEFAULT 0,
        found_count INTEGER NOT NULL DEFAULT 0,
        not_found_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        duplicate_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE phone_scan_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        phone TEXT NOT NULL,
        phone_normalized TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        zalo_uid TEXT,
        zalo_name TEXT,
        zalo_avatar TEXT,
        error_msg TEXT,
        scanned_by_account_id TEXT,
        scanned_at INTEGER,
        created_at INTEGER NOT NULL
      );
      INSERT INTO phone_scan_batches (id, name, status, total_count, created_at)
      VALUES (1, 'Lô v3 cũ', 'active', 1, 1700000000000);
      INSERT INTO phone_scan_items (id, batch_id, phone, phone_normalized, status, zalo_uid, zalo_name, zalo_avatar, created_at)
      VALUES (1, 1, '0901234567', '84901234567', 'found', 'uid_v3', 'Khách v3', 'https://a/v.jpg', 1700000000000);
    `);

    const repo = new PhoneScanRepository(adapter);
    repo.ensureTables();

    const batch = repo.getBatchById(1)!;
    expect(batch.channel).toBe('zalo');

    const { items } = repo.getItems({ batchId: 1 });
    expect(items).toHaveLength(1);
    expect(items[0].contact_uid).toBe('uid_v3');
    expect(items[0].contact_name).toBe('Khách v3');

    // Updating item status must succeed without "no such column: contact_uid"
    expect(() =>
      repo.updateItemStatus({
        itemId: 1,
        status: 'found',
        scannedByAccountId: 'acc1',
        contactUid: 'uid_v3_updated',
        contactName: 'Khách v3 updated',
      })
    ).not.toThrow();

    raw.close();
  });
});
