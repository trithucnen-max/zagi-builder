# Services

> 32 domain service folders under `src/services/` handling multi-channel messaging, SQLite persistence, CRM campaigns, workflows, ERP, AI, MCP, and plugins.

## Core Service Index
| Domain | Path | Purpose |
|---|---|---|
| Database | `src/services/database/DatabaseService.ts` | Singleton SQLite (`better-sqlite3`) schema, migrations, queries, FTS |
| CRM Queue | `src/services/crm/CRMQueueService.ts` | Campaign send queue, template rendering, rate limiting, send logs |
| CRM Helpers | `src/services/crm/campaignBlockSender.ts`, `CRMChannelCapabilityService.ts` | Multi-block message sending & per-channel capability checks |
| Channels | `src/services/{zalo,facebook,instagram,whatsapp,telegram}/` | Account sessions, message sync, sending, calls, group management |
| Workflow | `src/services/workflow/` | Visual automation engine, triggers, node execution |
| AI Assistant | `src/services/ai/` | AI assistants, knowledge files, conversation memory |
| MCP | `src/services/mcp/` | Native MCP server (`@modelcontextprotocol/server 2.6.0`) |
| Plugins | `src/services/plugins/` | Dynamic plugin loader & AI provider registry |
| ERP | `src/services/erp/` | Projects, tasks, HRM, notes, calendar, notifications |
| HTTP / Relay | `src/services/http/`, `src/services/tunnel/` | Local REST routes, Boss/Employee relay, Cloudflare/ngrok tunnels |
| Events | `src/services/event/EventBroadcaster.ts` | Main → Renderer push event bus |
| Security | `src/services/secure/` | Credential encryption, lock screen |

## Extension Points for Zagi Porting
- **Salutation & Self-Reference (`{salutation}`, `{tu_xung}`):** Add pure utility `src/shared/salutationUtils.ts` (accessible from both main & renderer), persist rules in `app_settings` / dedicated table in `DatabaseService.ts`, and hook variable resolution into `CRMQueueService.ts`, `campaignBlockSender.ts`, `WorkflowEngineService`, and quick-message/chat send flows.
- **License & Telemetry:** Add `src/services/license/LicenseManager.ts` and `src/services/telemetry/TelemetryService.ts` (isolated modules, zero coupling to channel bridges).
- **Extended CRM Contact Fields:** Add non-breaking `ALTER TABLE contacts ADD COLUMN ...` migrations in `DatabaseService.ts` (`crm_nickname`, `real_name`, `original_name`, `custom_salutation`, `gender`, `birthday`) so existing Deplao tables remain 100% compatible.
