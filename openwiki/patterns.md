# Patterns & Gotchas

> Read this before writing or modifying code in Zagi 4.

## Architecture Patterns
- **Modular Repositories with DI:** Keep new SQLite logic in dedicated repositories (e.g. `PhoneScanRepository.ts`) accepting a thin `DbAdapter` interface instead of bloating `DatabaseService.ts` (~13k lines). This allows zero-mock Jest tests using `node:sqlite`.
- **Lazy `require()` for Runtime Singletons in Services:** In services instantiated in Jest tests (like `PhoneScanService.ts`), lazy-`require()` Electron/channel singletons (`DatabaseService`, `ConnectionManager`, `ZaloService`) inside `createDefaultDependencies()` to avoid ESM `uuid` transform issues and circular imports.
- **Boss / Employee Proxy:** Every CRM/PhoneScan write IPC in `electron/ipc/crm/` MUST check `isEmployeeMode()` and forward via `proxyToBossWithResult(channel, payload)`.
- **100% Native `zagi` Protocol:** All plugin manifests MUST be named `zagi-plugin.json` (`minZagiVersion`), UI frames load `zagi-plugin://<id>/` with `/__zagi/sdk.js` (`window.zagi`), workers receive `ctx.zagi`, API keys use `zgk_*`, and webhooks sign with `X-Zagi-*`.
- **Shared Logic & i18n:** Put pure helpers in `src/shared/` and wrap UI strings in `tr('...', { var })` from `src/shared/i18n`.

## Known Gotchas (Important!)
- **`normalizePhone()` returns an object, not a string:** `src/services/crm/import/phoneNormalizer.ts` returns `PhoneResult` (`{ normalized, raw, valid, issues, isLandline }`). Always check `res.valid && res.normalized` before binding to SQLite.
- **Dev Electron Single-Instance Lock:** Always run dev Electron with `ZAGI_APP_NAME=Zagi-v4-Dev` so it uses `~/Library/Application Support/Zagi-v4-Dev` and does not exit with code 0 against a running production `Zagi.app`.
- **Electron Main/Preload Do Not Hot-Reload:** Vite HMR updates React UI instantly, but changes to `electron/main.ts`, `electron/preload.ts`, or `electron/ipc/*` require a full Electron restart (`Cmd+Q` / restart `npm run dev`), otherwise renderer calls fail with `No handler registered for '...'`.
- **`.gitignore` Selective `scripts/` Tracking:** New release/build scripts under `scripts/` (like `scripts/release-all.mjs`) require `git add -f` to be tracked.
- **Release Asset Filtering:** `scripts/release-all.mjs` filters `dist-electron-build/` by current `version` so old `.dmg`/`.zip` leftovers from previous local builds are never uploaded to a new GitHub Release.
- **Jest `testMatch`:** Place Jest test files under `src/__tests__/**/*.test.ts` (tests outside `src/__tests__/` are not picked up by default config).
- **ESM Import Hoisting in `src/ui/main.tsx`:** `initWebElectronBridgeIfNeeded()` MUST run before `ipc.ts` evaluates `window.electronAPI`. Keep `import './lib/web/initWebBridge'` as the very first side-effect import in `src/ui/main.tsx`.
- **macOS Notarization Sleep Timeout:** Always run `./release-all.sh` wrapped with `caffeinate -di ./release-all.sh <version>` so macOS does not sleep mid-`codesign` (which causes `timestamps differ by ... seconds` failures).
- **Go Bridges in `.gitignore`:** Keep `src/bridge-e2ee/build/`, `src/bridge-e2ee/meta/`, `src/bridge-whatsapp/build/`, and `src/bridge-instagram/build/` gitignored so `./release-all.sh`'s `git add -A` never tries to push 40–50 MB binaries.
- **`HttpRelayService` Logout Method:** Use `this.unregisterEmployee(emp.employee_id, 'web_logout')` (not `endSession`).

## Anti-Patterns (Don't Do This)
- **Never send bulk Zalo phone lookups without pacing:** Always preserve `PhoneScanService` Anti-Ban rules (max 5/chunk, 90–120s pacing, 60m single fallback on `-216`, 3m cooldown on `50004`).
- **Never commit `.env.local`:** It holds `APPLE_ID` and `APPLE_APP_SPECIFIC_PASSWORD` for macOS notarization and is gitignored.
- **Never put `fetch`/`axios` in Electron main process for Zalo/store calls:** Use Electron `net.request` / `electronNetFetch` to avoid native `c-ares` crashes.
- **Plugin Theme Tokens (`src/ui/components/plugins/runtime/pluginTheme.ts`):** Always reference `--dp-bg`, `--dp-surface`, `--dp-surface-2`, `--dp-border`, `--dp-text`, `--dp-text-muted`, `--dp-accent` (NOT `--dp-card`/`--dp-fg`/`--dp-muted`), otherwise dark mode mixes dark backgrounds with light cards and black text.
- **Plugin `ctx.zagi.http.fetch` Limits:** Returns `{ status, url, headers, truncated, text | base64 }` (no `.ok` or `.arrayBuffer()`) and caps response size at **5 MB** (`HTTP_MAX_BYTES`). Large binary downloads (e.g. ASR models) must use native Node `globalThis.fetch` in the plugin worker.
- **Plugin 30s RPC Timeout:** Long-running CLI/AI calls inside plugin workers MUST use async `childProcess.spawn()` and return a background job ID (`startJob` / `getJob`) instead of `spawnSync()`.
- **`call.recording` Not Indexed in `searchMessages`:** Call recording rows have `msg_type = 'call.recording'`, so resolve `thread_id` via `listConversations({ type: 'user' })` + `listMessages` using `startedAt` from `call_<callId>_<startedAt>.webm`.
