# Zagi (`v4.1.2`) — OpenWiki

> Multi-channel Electron + React + TypeScript + SQLite desktop & Web Online suite (`https://<your-domain>`) managing Zalo, Facebook Messenger, Instagram, WhatsApp, and Telegram with Go Bridges, CRM, Multi-Account Phone Scan, ERP, POS, Workflow Engine, AI Assistant, Zagi Plugin Platform (`zagi-plugin.json`), and Native MCP (`zagi`).

## Quick Navigation
- [Architecture](./architecture.md) — tech stack, process model, release pipeline, and directory map
- [Services](./services.md) — core business logic services (`PhoneScanService`, `CRMQueueService`, `PluginStore`, `WorkflowEngine`, `MCP`)
- [Data Flow](./data-flow.md) — end-to-end event, Phone Scan, Plugin, MCP, and Release flows
- [IPC](./ipc.md) — domain-grouped Electron IPC handlers under `electron/ipc/`
- [UI](./ui.md) — React views, CRM modules (including modular Phone Scan UI), and Zustand stores
- [Database](./database.md) — SQLite schema (`better-sqlite3`), CRM, and Phone Scan tables
- [Patterns](./patterns.md) — conventions, Anti-Ban rules, Boss/Employee proxy, and gotchas (READ FIRST)

## What This App Does
Zagi 4 is a local-first enterprise messaging & CRM desktop application for Vietnamese sales, CSKH, and marketing teams. It unifies Zalo, Facebook Messenger, Telegram, WhatsApp, and Instagram in one desktop client with multi-account isolation, Vietnamese smart salutation, weighted Anti-Ban phone scanning, 76+ node visual workflow automation, built-in AI assistants, a GitHub-backed community App Store (`trithucnen-max/zagi-apps`), and a local MCP server (`127.0.0.1:9920`) for AI agents.

## Tech Stack
| Layer | Technology |
|---|---|
| Desktop Runtime | Electron (`electron/bootstrap.ts` → `electron/main.ts`, `preload.ts`) |
| Frontend UI | React 18 + TypeScript + Tailwind CSS + Vite (`src/ui/`) |
| State & Data | Zustand stores (`src/ui/store/`) + typed IPC bridge (`src/ui/lib/ipc.ts`) |
| Database | `better-sqlite3` (`src/services/database/DatabaseService.ts` + modular repositories) |
| Channels | Zalo (`zca-js ^2.4.0`), Facebook (`fbchat-bridge-e2ee` + `fbchat-login-bridge` via `mautrix/meta`), WhatsApp (`deplao-whatsapp-bridge`), Instagram (`deplao-instagram-bridge`), Telegram |
| Web Online | `HttpRelayService` (port `9900` + Cloudflare Tunnel `https://<your-domain>`), HttpOnly cookie auth, `webElectronBridge.ts` + Socket.IO, mobile-responsive UI |
| Plugin Platform | `zagi-plugin.json`, `zagi-plugin://`, `/__zagi/sdk.js`, `window.zagi`, `ctx.zagi`, `@zagi/plugin-sdk`, `zagi-plugin` CLI |
| Public API & MCP | Local REST OpenAPI (`127.0.0.1:9900/docs`, `zgk_*`, `X-Zagi-*`) + MCP (`127.0.0.1:9920`, server name `zagi`) |
| Release Pipeline | `./release-all.sh` (`scripts/release-all.mjs`) + GitHub Actions (`build-all.yml`, `deploy-landing.yml`) |

## Key Entry Points
- **Bootstrap & Main:** `electron/bootstrap.ts` → `electron/main.ts`
- **Preload Bridge:** `electron/preload.ts`
- **Renderer Root:** `src/ui/main.tsx` → `src/ui/App.tsx`
- **Call Window:** `call.html` → `src/ui/callWindow.tsx`
- **Database Singleton:** `src/services/database/DatabaseService.ts`
- **Phone Scan Engine:** `src/services/crm/phoneScan/PhoneScanService.ts`
- **Community Starter & App Store:** `community/zagi-plugin-starter/`, `community/zagi-apps-catalog/`, `community/zagi-app-builder-skill/`

## Changelog
- **2026-12-30:** Updated OpenWiki for **Zagi v4.1.2** — documented deep **Zagi Call Transcriber (`v1.7.1`)** integration (`useCallTranscriber.ts`, `CallAnalyticsTab.tsx`, `CallRecordingRow.tsx`), collapsed-by-default transcripts & summaries, `ipc.file.showItemInFolder`, recording delete, `Chuẩn hoá` + `Tóm tắt` split, rich HTML `ReactQuill` ERP tasks, `BUNDLED_CATALOG` entry, and plugin gotchas (`pluginTheme.ts` tokens, `ctx.zagi.http.fetch` 5 MB / `{ status, base64 }`, `call.recording` lookup).
- **2026-12-28:** Updated OpenWiki for **Zagi v4.0.10** — added Zagi Web Online (`https://<your-domain>` via `HttpRelayService` + `webElectronBridge.ts` + mobile UI), Universal Go Bridges build & CI pipeline (`bridge-e2ee/meta`, `bridge-whatsapp`, `bridge-instagram`), Local Labels global/orphan management, `PhoneScanRepository.migrateLegacySchema()`, and `caffeinate -di ./release-all.sh` macOS signing notes.
- **2026-12-26:** Full OpenWiki refresh for **Zagi v4.0.1** — documented Multi-Account Phone Scan (engine, repo, UI, MCP), 100% `zagi` internal protocol cutover (`zagi-plugin.json`, `zagi-plugin://`, `/__zagi/sdk.js`, `window.zagi`, `ctx.zagi`, `X-Zagi-*`, `zgk_*`), Zagi App Store (`trithucnen-max/zagi-apps`), and `./release-all.sh` multi-platform release pipeline.
