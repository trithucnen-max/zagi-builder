/**
 * phoneScan.ts: MCP tools for Phone Scan (Decision 2C).
 *
 *   list_phone_scan_batches   List phone scan batches and overall progress/quotas (read-only).
 *   get_phone_scan_batch      Inspect one phone scan batch and its items by status (read-only).
 *   create_phone_scan_batch   Create a new phone scan batch saved as PAUSED so the person reviews
 *                             and starts it in Zagi (access "create", contacts toolset).
 */
import { z } from 'zod';
import { tr } from '../../../shared/i18n';
import { finish, formatLocalTime, nowLine, renderSections } from '../present';
import PhoneScanService from '../../crm/phoneScan/PhoneScanService';
import { defineTool, type McpTool } from './defineTool';
import { McpToolError } from './errors';
import { READ_ANNOTATIONS, writeAnnotations } from './support';

export interface PhoneScanMcpDeps {
  getService: () => Pick<
    PhoneScanService,
    'getBatches' | 'getBatchById' | 'getItems' | 'getOverallStats' | 'getAccountLimitStatus' | 'createBatch'
  >;
}

const defaultDeps: PhoneScanMcpDeps = {
  getService: () => PhoneScanService.getInstance(),
};

const listBatchesInput = z.object({
  account_id: z.string().min(1).max(200).optional()
    .describe('Filter batches assigned to this account_id. Omit to list all batches.'),
  include_quotas: z.boolean().default(true)
    .describe('Include per-account daily/hourly scan quota status. Default true.'),
});

const getBatchInput = z.object({
  batch_id: z.number().int().positive().describe('Batch ID from list_phone_scan_batches'),
  status: z.enum(['all', 'pending', 'scanning', 'found', 'not_found', 'error']).default('all')
    .describe('Filter items by scan status. Default all.'),
  limit: z.number().int().min(1).max(200).default(50).describe('Items per page, 1-200'),
  offset: z.number().int().min(0).default(0).describe('Row offset for pagination'),
  search: z.string().max(100).optional().describe('Filter items by phone or contact name'),
});

const createBatchInput = z.object({
  name: z.string().min(1).max(200).describe('Name of the phone scan batch'),
  phones: z.array(
    z.union([
      z.string().min(5).max(30),
      z.object({
        phone: z.string().min(5).max(30),
        real_name: z.string().max(200).optional(),
      }),
    ])
  ).min(1).max(500).describe('List of phone numbers to scan (up to 500 per call)'),
  assigned_account_id: z.string().max(500).optional()
    .describe('Comma-separated account IDs with optional weights, e.g. "id1:50,id2:50". Omit to use all online Zalo accounts.'),
  auto_tag_ids: z.array(z.number().int().positive()).max(20).optional()
    .describe('Local label IDs to auto-assign when a contact is found'),
  daily_limit: z.number().int().min(1).max(500).default(100).describe('Max scans per account per day (default 100)'),
  hourly_limit: z.number().int().min(1).max(100).default(30).describe('Max scans per account per hour (default 30)'),
  skip_crm_existing: z.boolean().default(true).describe('Skip phone numbers already saved in CRM contacts (default true)'),
  update_zalo_alias: z.boolean().default(false).describe('Auto-set contact alias to "<Batch> - <Name> - <Phone>"'),
  auto_workflow_id: z.string().max(100).optional().describe('Optional workflow ID to trigger when a contact is found'),
});

export function makePhoneScanTools(deps: PhoneScanMcpDeps = defaultDeps): McpTool[] {
  const listPhoneScanBatchesTool = defineTool({
    name: 'list_phone_scan_batches',
    title: () => tr('Xem danh sách đợt quét SĐT'),
    description:
      'List phone scan batches in Zagi with their status (active, queued, paused, completed), counts (total, scanned, found, not_found, error), '
      + 'and per-account daily/hourly scan quota status. Read-only.',
    toolset: 'contacts',
    access: 'read',
    scopes: ['crm:read'],
    annotations: READ_ANNOTATIONS,
    input: listBatchesInput,
    async run(args, ctx) {
      const svc = deps.getService();
      const batches = svc.getBatches(args.account_id ? [args.account_id] : undefined);
      const stats = svc.getOverallStats(args.account_id ? { accountIds: [args.account_id] } : undefined);
      const quotas = args.include_quotas ? svc.getAccountLimitStatus() : [];

      const batchLines = batches.map(
        (b) =>
          `#${b.id} · ${b.name} · ${b.channel} · ${b.status}`
          + (b.pause_reason ? ` (${b.pause_reason})` : '')
          + ` · ${b.scanned_count}/${b.total_count} (found=${b.found_count}, not_found=${b.not_found_count}, err=${b.error_count})`
      );

      const quotaLines = quotas.map(
        (q) =>
          `account=${q.accountId} (${q.displayName}) · ${q.online ? 'online' : 'offline'} · `
          + `today=${q.todayScanned}/${q.dailyLimit} · hour=${q.hourlyScanned}/${q.hourlyLimit} · mode=${q.bulkMode}`
          + (q.pausedUntil ? ` · paused(${q.pauseReason})` : '')
      );

      const text = renderSections([
        nowLine(ctx.now()),
        `${batches.length} phone scan batch${batches.length === 1 ? '' : 'es'} · total=${stats.totalPhones}, found=${stats.foundPhones} (${stats.foundRate}%)`,
        ...(batchLines.length > 0 ? batchLines : ['No phone scan batches found.']),
        ...(quotaLines.length > 0 ? ['Account scan quotas:', ...quotaLines] : []),
      ]);

      return finish({
        text,
        data: {
          now: formatLocalTime(ctx.now()),
          stats,
          batches,
          ...(args.include_quotas ? { quotas } : {}),
        },
      });
    },
  });

  const getPhoneScanBatchTool = defineTool({
    name: 'get_phone_scan_batch',
    title: () => tr('Xem chi tiết đợt quét SĐT'),
    description:
      'Read one phone scan batch and its phone items (filterable by status: pending, found, not_found, error). Read-only.',
    toolset: 'contacts',
    access: 'read',
    scopes: ['crm:read'],
    annotations: READ_ANNOTATIONS,
    input: getBatchInput,
    async run(args, ctx) {
      const svc = deps.getService();
      const batch = svc.getBatchById(args.batch_id);
      if (!batch) {
        throw new McpToolError('not_found', `Phone scan batch #${args.batch_id} was not found.`);
      }
      const { items, total } = svc.getItems({
        batchId: args.batch_id,
        status: args.status,
        limit: args.limit,
        offset: args.offset,
        search: args.search,
      });

      const itemLines = items.map(
        (it) =>
          `${it.phone} (${it.phone_normalized}) · ${it.status}`
          + (it.contact_uid ? ` · uid=${it.contact_uid} · ${it.contact_name || ''}` : '')
          + (it.error_msg ? ` · ${it.error_msg}` : '')
      );

      const text = renderSections([
        nowLine(ctx.now()),
        `Batch #${batch.id} "${batch.name}" · status=${batch.status} · ${batch.scanned_count}/${batch.total_count} (found=${batch.found_count}, not_found=${batch.not_found_count}, err=${batch.error_count})`,
        `Showing ${items.length} of ${total} items (status=${args.status}, offset=${args.offset})`,
        ...(itemLines.length > 0 ? itemLines : ['No items match this filter.']),
      ]);

      return finish({
        text,
        data: {
          now: formatLocalTime(ctx.now()),
          batch,
          total,
          items,
        },
      });
    },
  });

  const createPhoneScanBatchTool = defineTool({
    name: 'create_phone_scan_batch',
    title: () => tr('Tạo đợt quét SĐT nháp'),
    description:
      'Create a new Zalo phone scan batch from a list of phone numbers (up to 500). '
      + 'It is always saved as PAUSED so the person checks the configuration and clicks Start in Zagi.',
    toolset: 'contacts',
    access: 'create',
    scopes: ['crm:read', 'crm:write'],
    annotations: writeAnnotations({ openWorldHint: false }),
    input: createBatchInput,
    async run(args, ctx) {
      const svc = deps.getService();
      const phones = args.phones.map((p) =>
        typeof p === 'string' ? p : { phone: p.phone, realName: p.real_name || null }
      );
      const res = svc.createBatch({
        name: args.name,
        channel: 'zalo',
        assignedAccountId: args.assigned_account_id || null,
        autoTagIds: args.auto_tag_ids || [],
        dailyLimit: args.daily_limit,
        hourlyLimit: args.hourly_limit,
        skipCrmExisting: args.skip_crm_existing,
        updateZaloAlias: args.update_zalo_alias,
        autoWorkflowId: args.auto_workflow_id || null,
        status: 'paused', // Safety: never start scanning without user review
        phones,
      });

      const text = renderSections([
        nowLine(ctx.now()),
        `Created phone scan batch #${res.batchId} "${args.name}" (status=${res.status}).`,
        `Inserted=${res.totalInserted}, duplicates=${res.duplicateCount}, skipped_crm=${res.skippedCrmCount}.`,
        'Open CRM -> Quét SĐT in Zagi to review and start scanning.',
      ]);

      return finish({
        text,
        data: {
          now: formatLocalTime(ctx.now()),
          batch_id: res.batchId,
          status: res.status,
          total_inserted: res.totalInserted,
          duplicate_count: res.duplicateCount,
          skipped_crm_count: res.skippedCrmCount,
        },
      });
    },
  });

  return [listPhoneScanBatchesTool, getPhoneScanBatchTool, createPhoneScanBatchTool];
}

export const phoneScanTools: McpTool[] = makePhoneScanTools();
