# IPC Channels

> Domain-grouped Electron IPC handlers under `electron/ipc/<domain>/`, exposed via `electron/preload.ts` and typed in `src/ui/lib/ipc.ts`.

## IPC Domains (`electron/ipc/`)
- `ai/aiAssistantIpc.ts` — AI assistants & knowledge files
- `api/apiIpc.ts` — Local REST API (`127.0.0.1:9900`) & OpenAPI `/docs`
- `chat/chatIpc.ts` — Cross-channel chat actions
- `cloud/cloudflareIpc.ts`, `cloudflareWorkersIpc.ts` — Cloud tunnels & Cloudflare Workers/D1
- `crm/crmIpc.ts` — Notes, tags, contacts, campaigns, queue, salutation, reports
- `crm/phoneScanIpc.ts` — **12 Phone Scan IPC channels** (Boss-proxied for Employee mode)
- `database/databaseIpc.ts` — Direct DB queries, `app_settings`, export
- `employee/employeeIpc.ts`, `network/{proxyHelper,proxyIpc,relayIpc}.ts` — Boss/Employee relay & proxy
- `erp/` — `erpCalendarIpc`, `erpHrmIpc`, `erpNoteIpc`, `erpNotificationIpc`, `erpTaskIpc`, `erpIpcMiddleware`
- `facebook/`, `instagram/`, `telegram/`, `whatsapp/`, `zalo/` — Channel-specific IPC
- `license/licenseIpc.ts` — License activation & hardware binding
- `mcp/mcpIpc.ts` — Native MCP server (`zagi`, port `9920`)
- `plugins/pluginIpc.ts` — Plugin store, install, enable/disable, dev reload
- `security/lockScreenIpc.ts`, `workflow/workflowIpc.ts`, `workspace/workspaceIpc.ts`, `i18n/i18nIpc.ts`

## Phone Scan IPC Channels (`electron/ipc/crm/phoneScanIpc.ts`)
| Channel | Purpose |
|---|---|
| `crm:getPhoneScanBatches` | List scan batches ordered by status & priority |
| `crm:getPhoneScanOverallStats` | Aggregate scan KPIs & per-account breakdown |
| `crm:getPhoneScanItems` | Paginated/filtered items of a batch (`status`, `search`) |
| `crm:createPhoneScanBatch` | Create batch, deduplicate, optionally trigger immediate scan |
| `crm:deletePhoneScanBatch` | Delete batch & items, auto-promote next queued batch |
| `crm:updatePhoneScanBatchStatus` | Switch between `active`, `queued`, `paused` |
| `crm:startPhoneScanImmediate` | Trigger immediate scan tick |
| `crm:getPhoneScanLimitStatus` | Per-account daily/hourly quota, `bulk`/`single` mode, cooldowns |
| `crm:clearPhoneScanAccountCooldown` | Manually clear account cooldown/pause |
| `crm:updatePhoneScanBatchPriority` | Set batch priority |
| `crm:reorderPhoneScanBatches` | Batch reorder queue priorities |
| `crm:createDraftCampaignFromPhoneScan` | Push `found` items into a new `draft` CRM campaign |

## Realtime Push Events (`electron/preload.ts`)
- `crm:phoneScanUpdate` — emitted on batch creation, scan progress, quota pause, and completion.
- `crm:campaignChanged`, `crm:noteChanged`, `db:localLabelChanged`, `db:contactAliasChanged`, `ui:threadLabelsChanged`.
