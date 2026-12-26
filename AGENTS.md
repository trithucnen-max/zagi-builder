# Zagi 4 — Agent Instructions

## OpenWiki Documentation

This project has agent-friendly documentation in `openwiki/`. Read these before starting work:

- **openwiki/README.md** — project overview, tech stack & navigation
- **openwiki/architecture.md** — system design, directory map & release pipeline
- **openwiki/services.md** — service layer reference (`PhoneScanService`, `PluginStore`, `MCP`, `Workflow`)
- **openwiki/data-flow.md** — end-to-end Phone Scan, Plugin, MCP & release data flows
- **openwiki/ipc.md** — Electron IPC domains & Phone Scan channels
- **openwiki/ui.md** — React UI screens, CRM modules & Zustand stores
- **openwiki/database.md** — SQLite schema & testing adapter (`node:sqlite`)
- **openwiki/patterns.md** — conventions, Anti-Ban rules & gotchas (read first!)

When in doubt about how something works, check `openwiki/` before scanning source code.
