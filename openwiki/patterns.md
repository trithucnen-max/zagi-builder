# Patterns & Gotchas

> Read this before porting Zagi features onto Deplao v26.12.6.

## Architecture Patterns
- **Boss / Employee Proxy:** Every CRM write IPC in `electron/ipc/crm/crmIpc.ts` MUST check `isEmployeeMode()` and forward via `proxyToBossWithResult(channel, payload)` so remote employees don't write stale local copies.
- **Shared Logic in `src/shared/`:** Pure utilities (like `salutationUtils.ts`, name splitters, i18n `tr()`) belong in `src/shared/` so both `electron/` (Node/TSC) and `src/ui/` (Vite/React) import the exact same implementation without duplicating code.
- **i18n Helper:** Use `tr('Tiếng Việt...', { var })` from `src/shared/i18n` for user-facing strings.
- **Settings Tabs:** Conversation settings live in `src/ui/components/settings/conversation/ConversationSettings.tsx` (`QuickMessageSettings`, `LabelSettings`) — add `SalutationSettings` as the 3rd tab cleanly.

## Migration Gotchas (Zagi v3.3.0 → Deplao v26.12.6)
- **IPC Directory Changed:** Zagi used flat `electron/ipc/*.ts`; Deplao uses domain folders `electron/ipc/<domain>/*.ts` + `handlerRegistry.ts`. Never copy Zagi's old `ipcRegistry.ts` blindly.
- **Bootstrap Entry Changed:** Deplao's `package.json` main is `dist-electron/electron/bootstrap.js` (not `main.js`). Preserve `electron/bootstrap.ts`.
- **Keep Upstream Diffs Minimal (Overlay Strategy):** Put new Zagi features in dedicated files (`src/shared/salutationUtils.ts`, `src/services/license/`, `src/ui/components/settings/conversation/SalutationSettings.tsx`, `src/ui/components/crm/contacts/BulkSalutationModal.tsx`) with minimal 3–5 line hooks in Deplao's core files so future Deplao updates remain effortless to merge!
- **Deplao Is Not a Git Repo Yet:** `/Users/kimtrungduong/Downloads/deplao` currently has no `.git` folder — always initialize a clean `upstream-deplao` branch or backup before porting so every Zagi overlay commit stays cleanly separated from Deplao's base!
