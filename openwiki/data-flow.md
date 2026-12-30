# Data Flow

> End-to-end data flows for Multi-Account Phone Scanning, Zagi Plugin Execution, Native MCP Requests, and Cross-Platform Release Automation.

## 1. Multi-Account Phone Scan Flow
```text
UI (CreateScanBatchModal) or MCP (create_phone_scan_batch)
  │  IPC: crm:createPhoneScanBatch (proxied to Boss if Employee mode)
  ▼
PhoneScanRepository.createBatch()
  │  Normalizes phones (phoneNormalizer.ts -> PhoneResult.normalized),
  │  deduplicates in-batch, skips existing CRM contacts if enabled,
  │  enforces Single Active Batch Queue (active vs queued)
  ▼
PhoneScanService.tick() [every 4s]
  │  Checks hourly/daily auto-resume -> picks eligible online account
  │  via selectBestScanAccount() weighted deficit scoring
  ▼
ZaloService.getMultiUsersByPhones(chunk ≤ 5)
  ├── OK -> handle found/not_found
  ├── -216 -> switchToSingleMode(60m) -> fallback ZaloService.findUser() (1.5-3s jitter)
  └── 50004 -> 3m cooldown + rollback items to 'pending' (3x -> quota pause)
  ▼
onContactFound() [unified for Bulk & Single]
  ├── DatabaseService.updateContactProfile() + splitRealName()
  ├── assignLocalLabelToThread() + emit label events
  ├── Optional alias update (<Batch> - <Name> - <Phone>)
  ├── WorkflowEngineService.triggerPhoneScanEvent()
  └── EventBroadcaster.emit('crm:phoneScanUpdate') -> UI live refresh
```

## 2. Zagi Plugin Runtime Flow (`zagi-plugin.json`)
```text
Kho ứng dụng (PluginStore.ts)
  │  Fetches https://raw.githubusercontent.com/trithucnen-max/zagi-apps/main/catalog.json
  │  Downloads .zip from GitHub Release -> validates zagi-plugin.json (manifest.ts)
  ▼
UI Frame (PluginFrame.tsx)
  │  Loads zagi-plugin://<id>/<entry> with strict per-plugin CSP
  │  Injects /__zagi/sdk.js -> exposes window.zagi (JSON-RPC 2.0 over postMessage)
  ▼
Local Worker (plugin-worker.ts) [runtime: "local"]
  │  Receives ctx = { zagi, pluginId, dataDir, settings }
  │  Calls Zagi API v1 via PluginApiBridge (scoped to approved permissions)
  └── Registers custom Workflow nodes, AI providers, routes & schedules
```

## 3. Native MCP Server Flow (`zagi`)
```text
AI Agent (Antigravity / Claude / Cursor)
  │  POST http://127.0.0.1:9920/mcp (Authorization: Bearer <token>)
  ▼
McpToolRegistry (src/services/mcp/tools/index.ts)
  │  Enforces toolset switches, scopes & safety gates:
  │  - draft_reply / create_campaign / create_workflow / create_phone_scan_batch stay OFF/DRAFT/PAUSED
  │  - send_message & run_workflow support human approval queue
  ▼
Internal API v1 / PhoneScanService -> structuredContent + concise text
```

## 4. Full Release Pipeline Flow (`./release-all.sh <version>`)
```text
./release-all.sh 4.0.x (scripts/release-all.mjs)
  ├── [1] Bump package.json -> commit -> push origin v4 -> push tag v4.0.x
  │        └── Triggers GitHub Actions (build-all.yml): Windows x64, Surface ARM64, Linux x64
  ├── [2] Parallel local macOS build (./build-mac.sh):
  │        Compile -> Strip console -> Vite -> Rebuild native -> Sign (BASAN JFT5TLZ3HK) -> Notarize
  │        -> Upload version-filtered .dmg/.zip/latest-mac.yml to GitHub Release
  ├── [3] gh run watch build-all.yml -> verify all 15 release assets
  └── [4] Update landing/src/constants.ts (v4), trigger deploy-landing.yml,
           and update README.md, README.en.md & landing/index.html on main
```

## 5. Zagi Web Online Flow (`https://<your-domain>`)
```text
Mobile / Desktop Browser -> https://<your-domain> (Cloudflare Tunnel -> 127.0.0.1:9900)
  │  GET / -> HttpRelayService serves static dist/index.html + assets
  ▼
src/ui/main.tsx
  │  Imports initWebBridge.ts FIRST (before ipc.ts evaluates!)
  │  Detects non-Electron browser -> installs webElectronBridge on window.electronAPI
  ▼
WebLoginScreen.tsx -> POST /api/web/login (Admin or Employee credentials)
  │  Sets HttpOnly session cookie + connects Socket.IO with session token
  ▼
React UI (App.tsx + MobileWebBottomBar.tsx)
  ├── Invoke IPC -> POST /api/proxy/action -> HttpRelayService -> Main process handlers
  └── Realtime events -> EventBroadcaster -> Socket.IO -> webElectronBridge listeners
```
