# Architecture

> Three-layer Electron monolith (Bootstrap/Main → Domain IPC & Services → React Renderer) with Boss/Employee workspace proxying, Zagi Plugin Sandbox (`zagi-plugin://`), local OpenAPI + MCP servers, and automated cross-platform release pipeline.

## Directory Map
```text
electron/
├── bootstrap.ts                # Entrypoint: sets app name (ZAGI_APP_NAME || 'Zagi'), i18n, GramJS crypto
├── main.ts                     # Lifecycle, zagi-plugin:// protocol, IPC registration, PhoneScan & CRM schedulers
├── preload.ts                  # ContextBridge API exposed as window.electronAPI
├── app/                        # Window/runtime helpers (rendererCsp.ts, calls, wakeRepaint, appUpdate)
└── ipc/                        # Domain-grouped IPC handlers (crm/phoneScanIpc.ts, crm/crmIpc.ts, mcp/, plugins/...)

src/
├── services/                   # Core business logic
│   ├── database/               # DatabaseService.ts (better-sqlite3 WAL)
│   ├── crm/                    # CRMQueueService, ZaloErrorDictionary, import/, phoneScan/
│   ├── plugins/                # PluginManager, PluginStore (trithucnen-max/zagi-apps), PluginProtocol, webSdk, plugin-worker
│   ├── api/                    # Local REST API v1 (127.0.0.1:9900), OpenAPI /docs, WebhookOutboundService (X-Zagi-*)
│   ├── mcp/                    # Native MCP server (127.0.0.1:9920, server name 'zagi', 34+ tools incl. phoneScan.ts)
│   ├── workflow/               # WorkflowEngineService (76+ nodes incl. AI & triggerPhoneScanEvent)
│   ├── zalo/                   # ZaloService (findUser + getMultiUsersByPhones), ZaloCallService
│   └── {facebook,instagram,whatsapp,telegram,ai,erp,http,license,telemetry}/
├── shared/                     # Pure shared types/utils (crm/phoneScanTypes.ts, plugins/pluginCatalog.ts, salutationUtils.ts, i18n)
├── bridge-e2ee/                # Go Facebook E2EE & Login bridges (fbchat-bridge-e2ee, fbchat-login-bridge; meta/ = mautrix/meta)
├── bridge-whatsapp/            # Go WhatsApp bridge (deplao-whatsapp-bridge)
├── bridge-instagram/           # Go Instagram bridge (deplao-instagram-bridge)
├── ui/                         # React 18 UI (App.tsx, components/crm/scan/, components/web/, lib/web/, store/, lib/ipc.ts)
└── __tests__/                  # Jest unit tests (phoneScan.test.ts, localLabels.test.ts, webUiServer.test.ts, salutationUtils.test.ts)

packages/
├── plugin-sdk/                 # @zagi/plugin-sdk (web.js, index.d.ts, README.md)
└── plugin-cli/                 # @zagi/plugin-cli (bin/zagi-plugin.js, lib/templates.js)

community/
├── zagi-apps-catalog/          # Source template for github.com/trithucnen-max/zagi-apps
├── zagi-plugin-starter/        # Source template for github.com/trithucnen-max/zagi-plugin-starter
└── zagi-app-builder-skill/     # Reusable AI Skill (SKILL.md) for vibe-coding Zagi plugins

scripts/
├── release-all.mjs             # End-to-end release orchestrator (push -> CI -> local Mac sign -> landing + README)
└── build-mac.js                # Local macOS arm64 + x64 build, Basan Developer ID signing & Apple notarization
```

## Key Architectural Decisions
1. **Strict Main/Renderer Separation:** All SQLite (`better-sqlite3`), channel connections, PhoneScan scheduling, plugin workers, and file I/O run in the Electron main process behind typed IPC channels.
2. **100% Native `zagi` Internal Protocol (v4.0.1+):** Manifests use `zagi-plugin.json` (`minZagiVersion`), UI frames load under `zagi-plugin://<id>/` with `/__zagi/sdk.js` exposing `window.zagi`, workers receive `ctx.zagi`, API keys use `zgk_*`, and outbound webhooks sign with `X-Zagi-*` headers.
3. **Boss / Employee Workspace Mode:** `WorkspaceManager` determines `local` (Boss) vs `remote` (Employee). Remote mutations proxy to Boss via `proxyToBossWithResult(...)` in `electron/ipc/network/proxyHelper.ts`.
4. **Zero-Cost GitHub App Store:** `PluginStore.ts` fetches `https://raw.githubusercontent.com/trithucnen-max/zagi-apps/main/catalog.json` and downloads `.zip` bundles directly from GitHub Releases with transparent permission review.
5. **Hybrid Release Pipeline & Universal Go Bridges:** GitHub Actions (`build-all.yml`) compiles all 4 Go bridges (`fbchat-bridge-e2ee`, `fbchat-login-bridge`, `deplao-whatsapp-bridge`, `deplao-instagram-bridge`) and builds Windows x64, Surface/Windows ARM64, and Linux x64, while macOS Universal (`arm64` + `x64`) is built, signed with `BASAN CORPORATION (JFT5TLZ3HK)`, and Apple-notarized locally via `caffeinate -di ./release-all.sh <version>`.
6. **Zagi Web Online (`https://<your-domain>`):** `HttpRelayService` (port `9900`, exposed via Cloudflare Tunnel) serves the compiled React SPA (`dist/`) directly to desktop/mobile browsers with HttpOnly cookie auth (Admin full-access + Employee accounts), `/api/proxy/action` IPC relay, and Socket.IO realtime events.
