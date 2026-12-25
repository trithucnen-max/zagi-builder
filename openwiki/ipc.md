# IPC Channels

> Domain-grouped Electron IPC handlers under `electron/ipc/<domain>/`, registered centrally via `electron/ipc/handlerRegistry.ts` and exposed through `electron/preload.ts`.

## IPC Domains (`electron/ipc/`)
- `ai/aiAssistantIpc.ts` — AI assistants & files
- `api/apiIpc.ts` — Local REST API management
- `chat/chatIpc.ts` — Cross-channel chat actions
- `cloud/cloudflareIpc.ts`, `cloudflareWorkersIpc.ts` — Cloud tunnels & workers
- `crm/crmIpc.ts` — Notes, tags, contacts, campaigns, queue, reports
- `database/databaseIpc.ts` — Direct DB queries, app_settings, export
- `employee/employeeIpc.ts` — Boss/Employee management
- `erp/` — `erpCalendarIpc`, `erpHrmIpc`, `erpNoteIpc`, `erpNotificationIpc`, `erpTaskIpc`, `erpIpcMiddleware`
- `facebook/`, `instagram/`, `telegram/`, `whatsapp/`, `zalo/` — Channel-specific IPC (login, chat, calls, mobileSync)
- `file/fileIpc.ts`, `library/libraryIpc.ts`, `maps/mapsIpc.ts` — Files, media library, maps picker
- `mcp/mcpIpc.ts` — Native MCP server control
- `network/proxyHelper.ts`, `proxyIpc.ts`, `relayIpc.ts` — Proxies & Boss relay
- `plugins/pluginIpc.ts` — Plugin lifecycle
- `security/lockScreenIpc.ts` — App lock screen
- `workflow/workflowIpc.ts`, `workspace/workspaceIpc.ts`, `i18n/i18nIpc.ts`, `util/utilIpc.ts`

## Adding Zagi IPC Modules Cleanly
- Place license handlers in `electron/ipc/license/licenseIpc.ts` and register in `handlerRegistry.ts`.
- Keep salutation & bulk-CRM handlers inside `electron/ipc/crm/crmIpc.ts` (or a sibling `electron/ipc/crm/salutationIpc.ts`) and mirror Employee-mode proxying (`if (isEmployeeMode()) return await proxyToBossWithResult(...)`).
