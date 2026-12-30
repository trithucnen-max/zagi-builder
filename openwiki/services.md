# Services

> Core business logic services under `src/services/` covering SQLite persistence, multi-account Phone Scan, CRM campaigns, Zagi Plugin Platform, MCP server, Workflow engine, and multi-channel messaging.

## Service Index
| Service | File | Purpose |
|---|---|---|
| `DatabaseService` | `src/services/database/DatabaseService.ts` | Singleton SQLite (`better-sqlite3` WAL) schema, migrations, queries, transactions |
| `PhoneScanService` | `src/services/crm/phoneScan/PhoneScanService.ts` | Multi-account Anti-Ban phone scanner, single-active-batch queue, weighted failover, CRM/label/alias/workflow post-processing |
| `PhoneScanRepository` | `src/services/crm/phoneScan/PhoneScanRepository.ts` | SQLite repository for `phone_scan_batches`, `phone_scan_items`, `phone_scan_account_state` |
| `CRMQueueService` | `src/services/crm/CRMQueueService.ts` | Bulk campaign send queue, delay jitter, daily limits, auto-stop |
| `ZaloService` | `src/services/zalo/ZaloService.ts` | `zca-js ^2.4.0` wrapper (`findUser`, `getMultiUsersByPhones`, messaging, groups) |
| `WorkflowEngineService` | `src/services/workflow/WorkflowEngineService.ts` | Visual automation engine (76+ nodes incl. `ai.generateText`, `ai.classify`, `triggerPhoneScanEvent`) |
| `PluginManager` / `PluginStore` | `src/services/plugins/{PluginManager,PluginStore}.ts` | `zagi-plugin.json` validation, sandboxed worker lifecycle, GitHub catalog (`trithucnen-max/zagi-apps`) |
| `PluginProtocol` / `webSdk` | `src/services/plugins/{PluginProtocol,webSdk}.ts` | `zagi-plugin://` custom protocol, CSP enforcement, `/__zagi/sdk.js` (`window.zagi`) |
| `McpPlatform` / `tools/` | `src/services/mcp/tools/{index,phoneScan,campaigns,chat,...}.ts` | Native MCP server (`127.0.0.1:9920`, server name `zagi`, 34+ tools) |
| `ApiRouter` / `WebhookOutboundService` | `src/services/api/` | Local REST API (`127.0.0.1:9900/docs`), `zgk_*` keys, `X-Zagi-*` signed webhooks |
| `HttpRelayService` | `src/services/http/HttpRelayService.ts` | Boss/Employee relay server (port `9900`) + Zagi Web Online SPA server (`dist/`, HttpOnly auth, `/api/proxy/action`, Socket.IO) |
| `EventBroadcaster` | `src/services/event/EventBroadcaster.ts` | Main → Renderer & Boss → Employee realtime event bus |

## PhoneScanService (`src/services/crm/phoneScan/PhoneScanService.ts`)
- **Singleton:** Yes (`PhoneScanService.getInstance()`); supports constructor DI (`PhoneScanDependencies`) for isolated Jest tests.
- **Anti-Ban Rules (v4.0.1):**
  - Single active batch queue + crash recovery (`scanning` → `pending` on startup).
  - Weighted multi-account load balancing (`"id1:50,id2:30,id3:20"`) with automatic failover.
  - Steady pacing: **90–120s** per account (2.5–5s manual trigger).
  - Bulk (`getMultiUsersByPhones`, max 5 phones) → persistent Single mode (`findUser`, 1.5–3s jitter) for **60 min** on `-216`.
  - Code `50004` warning: **3 min** cooldown + rollback to `pending`; 3 consecutive → escalate to quota pause.
  - Auto-resume hourly (60m) and daily (`00:00`) paused batches.
- **Unified Post-Processing (`onContactFound`):** Upserts CRM contact (with `splitRealName`), assigns local labels, optionally updates CRM & Zalo alias, and fires `WorkflowEngineService.triggerPhoneScanEvent` for BOTH bulk and single paths.
- **Campaign Integration:** `createDraftCampaignFromBatch()` pushes `found` contacts into a new `draft` CRM campaign.

## MCP Phone Scan Tools (`src/services/mcp/tools/phoneScan.ts`)
- `list_phone_scan_batches` (`contacts` / `read`) — batches, overall stats, and per-account scan quotas.
- `get_phone_scan_batch` (`contacts` / `read`) — batch detail + paginated/filtered phone items.
- `create_phone_scan_batch` (`contacts` / `create`) — always creates batch with `status: 'paused'` for user review.

## HttpRelayService (`src/services/http/HttpRelayService.ts`) — Zagi Web Online
- Serves the built Vite SPA (`dist/`) on the Boss Employee Server (default port `9900`, exposed via Cloudflare Tunnel at `https://<your-domain>`).
- Auth endpoints: `POST /api/web/login` (with login rate-limiting), `POST /api/web/logout`, `GET /api/web/me` using `HttpOnly; SameSite=Lax` cookies; supports both Admin (full access) and Employee accounts.
- Proxies browser `window.electronAPI` calls through `POST /api/proxy/action` and streams realtime push events over Socket.IO.
