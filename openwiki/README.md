# Deplao (`v26.12.6`) — OpenWiki

> Multi-channel Electron + React + TypeScript + SQLite desktop suite managing Zalo, Facebook, Instagram, WhatsApp, and Telegram with CRM, ERP, POS, Workflow, AI Assistant, Plugin SDK, and Native MCP.

## Quick Navigation
- [Architecture](./architecture.md) — tech stack, process model, and entry points
- [Services](./services.md) — business logic modules under `src/services/`
- [IPC](./ipc.md) — domain-grouped Electron IPC handlers under `electron/ipc/`
- [Database](./database.md) — SQLite schema (`better-sqlite3`) and CRM/channel tables
- [Patterns](./patterns.md) — conventions, Boss/Employee proxy pattern, and migration gotchas (READ FIRST)

## Tech Stack
| Layer | Technology |
|---|---|
| Desktop Runtime | Electron (`electron/bootstrap.ts` → `electron/main.ts`, `preload.ts`) |
| Frontend UI | React + TypeScript + Tailwind CSS + Vite |
| State & Data | Zustand stores (`src/ui/store/`) + IPC DataAccessor (`src/ui/lib/ipc.ts`) |
| Database | `better-sqlite3` (`src/services/database/DatabaseService.ts`, ~12.7k lines) |
| Channels | Zalo, Facebook, Instagram, WhatsApp, Telegram (+ E2EE bridges) |
| Extensibility | Plugin SDK (`packages/plugin-sdk`, `packages/plugin-cli`) + MCP (`@modelcontextprotocol/server 2.6.0`) |

## Key Entry Points
- **Bootstrap:** `electron/bootstrap.ts` → `electron/main.ts`
- **Preload Bridge:** `electron/preload.ts`
- **Renderer Root:** `src/ui/main.tsx` → `src/ui/App.tsx`
- **Call Window:** `call.html` → `src/ui/callWindow.tsx` (`electron/app/calls/callWindow.ts`)
- **Database Singleton:** `src/services/database/DatabaseService.ts`
