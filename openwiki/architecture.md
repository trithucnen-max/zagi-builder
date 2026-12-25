# Architecture

> Three-layer Electron architecture (Bootstrap/App Shell → Domain IPC + Services → React Renderer) with multi-channel bridges, Boss/Employee workspace proxying, and Plugin SDK.

## Directory Map
```text
electron/
├── bootstrap.ts           # Startup bootstrap, crash/boot guards
├── main.ts                # Main window, lifecycle, IPC registration
├── preload.ts             # ContextBridge API exposed to renderer
├── app/                   # Window/runtime helpers (calls, wakeRepaint, appUpdate, csp, miniAppFrame)
└── ipc/                   # Domain-grouped IPC handlers + handlerRegistry.ts

src/
├── services/              # 32 domain services (database, crm, zalo, facebook, instagram, whatsapp, telegram, ai, mcp, plugins, workflow, erp...)
├── shared/                # Pure shared types/helpers (i18n `tr()`, crm helpers) usable in both main & renderer
├── ui/                    # React UI (App.tsx, callWindow.tsx, components/, store/, lib/)
├── bridge-core/           # Core channel bridge abstractions
├── bridge-e2ee/           # Meta/E2EE login & protocol bridges
├── bridge-instagram/      # Instagram bridge
├── bridge-whatsapp/       # WhatsApp bridge
└── utils/                 # Shared utilities (Logger, WorkspaceManager, etc.)

packages/
├── plugin-sdk/            # Official plugin SDK definitions & web runtime
└── plugin-cli/            # CLI scaffolding/building for Deplao plugins
```

## Key Architectural Decisions
1. **Strict Main/Renderer Separation:** All SQLite access (`better-sqlite3`), network calls, channel bridges, and file I/O run in the Electron main process behind typed IPC channels.
2. **Boss / Employee Workspace Mode:** `WorkspaceManager.getInstance().getActiveWorkspace()` determines whether the instance is `local` (Boss) or `remote` (Employee). In remote mode, mutations proxy to Boss via `proxyToBossWithResult(...)` in `electron/ipc/network/proxyHelper.ts`.
3. **Channel Capability Abstraction:** `CRMChannelCapabilityService` decides which CRM actions (campaigns, invites, notes, tags) are supported per channel (Zalo, Facebook, Instagram, WhatsApp, Telegram).
4. **Separate Call Window:** VoIP/video calls run in a dedicated `call.html` window (`electron/app/calls/callWindow.ts`) isolated from the main chat renderer.
