# UI Architecture

> React 18 + TypeScript + Tailwind CSS frontend under `src/ui/`, backed by Zustand stores (`src/ui/store/`) and typed IPC (`src/ui/lib/ipc.ts`).

## Key Screens & Modules
- **Root Shell:** `src/ui/App.tsx` (navigation rail, active workspace/account switching, notifications, lock screen)
- **Zagi Web Online (`src/ui/lib/web/`, `src/ui/components/web/`):**
  - `initWebBridge.ts` — side-effect entry imported FIRST in `src/ui/main.tsx` before `ipc.ts`
  - `webElectronBridge.ts` — shims `window.electronAPI` via `/api/proxy/action` + Socket.IO in web browsers
  - `WebLoginScreen.tsx` — Admin & Employee web login UI
  - `MobileWebBottomBar.tsx` — mobile-responsive bottom navigation bar for phones/tablets
- **Chat:** `src/ui/components/chat/` (multi-channel conversation list, message window, composer, quick replies, plugin `ui:chat-panel`)
- **CRM (`src/ui/components/crm/CRMPage.tsx`):**
  - Tabs (`CRMTabView` in `src/ui/store/crm/crmStore.ts`): `search`, `contacts`, `groups`, `requests`, **`phone_scan`**, `campaigns`, `history`
  - **Modular Phone Scan UI (`src/ui/components/crm/scan/`):**
    - `PhoneScanPanel.tsx` — 3 sub-tabs (*Quét & Hàng đợi*, *Thống kê & Quota*, *Lịch sử quét*) + realtime `crm:phoneScanUpdate` subscription
    - `CreateScanBatchModal.tsx` — manual/CSV/TXT phone input, multi-account weight %, limits, auto-tags, alias, workflow, inline error banner
    - `ScanResultTable.tsx` — status filter, search, pagination, **Tạo chiến dịch nháp**, **Xuất Excel**
    - `ExportExcelColumnModal.tsx` — selectable-column UTF-8 BOM CSV export
    - `ScanStatsTab.tsx` — KPI cards, per-account Anti-Ban quota/mode table + clear cooldown
    - `ScanHistoryTab.tsx` — completed/all batches history
- **Plugins & Store (`src/ui/components/plugins/`):**
  - `store/` — GitHub App Store UI (`trithucnen-max/zagi-apps`)
  - `hub/PluginDevPanel.tsx` — local dev loader (`zagi-plugin.json`, `zagi-plugin` CLI docs)
  - `runtime/PluginFrame.tsx` — isolated `zagi-plugin://<id>` iframe + JSON-RPC 2.0 bridge
- **Workflow / AI / MCP / ERP / Analytics:** `src/ui/components/{workflow,integration,mcp,erp,analytics}/`
  - **Call Analytics & Transcriber (`src/ui/components/analytics/CallAnalyticsTab.tsx`, `src/ui/components/chat/window/rows/CallRecordingRow.tsx`, `src/ui/hooks/plugins/useCallTranscriber.ts`):** integrates `io.github.trithucnen-max.call-transcriber` (`Chép lời`, `Chuẩn hoá`, `Tóm tắt`, `Lưu CRM`, `Tạo Task`), hidden automatically when plugin is absent/disabled; transcripts and summaries default to collapsed, `Mở thư mục` uses `ipc.file.showItemInFolder`, and `Xoá` calls `ipc.db.deleteMessages`.
- **ERP Task Rich Editor (`src/ui/components/erp/tasks/TaskEditorDrawer.tsx`):** uses `ReactQuill` (`theme="snow"`) storing HTML in `description`.
- **Landing Page (`landing/`):** Standalone Vite + React site (`landing/src/components/AppStoreShowcase.tsx`, `landing/src/constants.ts`) + production static HTML on `main` (`landing/index.html`).

## Zustand Stores (`src/ui/store/`)
- `accountStore.ts` — connected accounts & `activeAccountId`
- `appStore.ts` — theme, labels, `showNotification(message, type)`, quick chat modal
- `crmStore.ts` — CRM contacts, campaigns, active `CRMTabView`
- `pluginStore.ts` — installed plugins, catalog apps, UI contributions (`pages`, `chatPanels`)
