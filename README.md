<div align="center">

# ⚡ Zagi 4

**Multi-channel Desktop & Web Online workspace for Zalo, Facebook Messenger, WhatsApp, Instagram & Telegram**  
CRM · Anti-Ban Phone Scan · ERP · POS · 76+ Node Workflow · AI Assistant · App Store · Native MCP

<p>
  <a href="https://zagi.vn">🌐 zagi.vn</a> &nbsp;|&nbsp;
  <a href="./README.vi.md">🇻🇳 Tiếng Việt</a> &nbsp;|&nbsp;
  <strong>🇬🇧 English</strong> &nbsp;|&nbsp;
  <a href="./docs/HUONG_DAN_SU_DUNG.md">📖 User Guide (VI)</a> &nbsp;|&nbsp;
  <a href="./openwiki/README.md">🧠 OpenWiki</a>
</p>

![Version](https://img.shields.io/badge/version-v4.0.12-22c55e?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Surface%20ARM64%20%7C%20macOS%20%7C%20Linux-3b82f6?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-41-47848f?logo=electron&logoColor=white&style=flat-square)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white&style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white&style=flat-square)
![SQLite](https://img.shields.io/badge/SQLite-local--first-003b57?logo=sqlite&logoColor=white&style=flat-square)

</div>

---

## ⬇️ Download Zagi v4.0.12

> **Latest release: `v4.0.12`** — [View all releases](https://github.com/trithucnen-max/zagi-builder/releases)

| Platform | Installer | Notes |
|---|---|---|
| 🪟 **Windows 10/11 (x64)** | [Zagi-Setup-4.0.12-x64.exe](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/Zagi-Setup-4.0.12-x64.exe) | NSIS Installer · Bundles all 4 Go bridges (FB/WA/IG) |
| 🪟 **Surface / Windows ARM64** | [Zagi-Setup-4.0.12-arm64.exe](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/Zagi-Setup-4.0.12-arm64.exe) | Native ARM64 build for Snapdragon / Surface |
| 🍎 **macOS Apple Silicon (M1–M4)** | [Zagi-4.0.12-arm64.dmg](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/Zagi-4.0.12-arm64.dmg) | Signed (**BASAN CORPORATION**) & Apple Notarized |
| 🍎 **macOS Intel (x64)** | [Zagi-4.0.12.dmg](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/Zagi-4.0.12.dmg) | Signed (**BASAN CORPORATION**) & Apple Notarized |
| 🐧 **Linux (AppImage / .deb)** | [Zagi-4.0.12.AppImage](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/Zagi-4.0.12.AppImage) · [zagi_4.0.12_amd64.deb](https://github.com/trithucnen-max/zagi-builder/releases/download/v4.0.12/zagi_4.0.12_amd64.deb) | Universal AppImage (`chmod +x`) + Debian/Ubuntu `.deb` |

---

## ✨ Key Highlights in Zagi 4

- **Unified 5-Channel Messaging:** Run multiple **Zalo**, **Facebook Messenger (E2EE via Go Bridge)**, **WhatsApp**, **Instagram**, and **Telegram** accounts side by side with local-first SQLite storage.
- **Zagi Web Online (`https://1.zagi.vn`):** Access your Zagi workspace from any desktop or mobile browser via Cloudflare Tunnel + Employee Server (port `9900`), with HttpOnly cookie auth (Admin full-access + Employee roles) and mobile-optimized navigation.
- **CRM & Multi-Account Anti-Ban Phone Scan:** Weighted percentage load-balancing across Zalo accounts, 90–120s pacing, automatic 60-minute single-lookup fallback on `-216`, 3-minute cooldown on `50004`, auto-tagging, draft campaign creation, and Excel export.
- **Unified Local Labels:** Manage both per-account and global local labels with case-insensitive deduplication and automatic cleanup on account deletion.
- **Full AI Ecosystem:** Core AI Assistants (8 API providers + PDF/Word/Excel knowledge base), in-chat reply suggestions & voice transcription, 76+ node Workflow Engine with AI Copilot, and **Native MCP Server (`127.0.0.1:9920`, server name `zagi`, 34+ tools)** for Antigravity, Claude Desktop, and Cursor.
- **Zagi App Store (`zagi-apps`):** 1-click community plugins (**Zagi Connect AI**, **FinTrack**, **Starter Mini-App**) powered by `zagi-plugin.json`, `zagi-plugin://`, and `@zagi/plugin-sdk`.

---

## 🧩 Plugin Ecosystem

- **Official App Store Catalog:** [github.com/trithucnen-max/zagi-apps](https://github.com/trithucnen-max/zagi-apps)
- **Plugin Starter Template:** [community/zagi-plugin-starter](./community/zagi-plugin-starter)
- **AI Skill (`zagi-app-builder`):** [community/zagi-app-builder-skill](./community/zagi-app-builder-skill)

---

## 🛠️ Development & Release

```bash
# 1. Install dependencies
npm install

# 2. Run in development mode (isolated Zagi-v4-Dev profile)
ZAGI_APP_NAME=Zagi-v4-Dev npm run dev

# 3. Run tests & TypeScript verification
npx jest
npx tsc --noEmit -p tsconfig.electron.json && npx tsc --noEmit -p tsconfig.electron.prod.json

# 4. Full multi-platform release (local signed/notarized macOS + CI Win/Surface/Linux + Landing)
caffeinate -di ./release-all.sh 4.0.12
```

---

## 📚 Documentation

- **User Guide (Vietnamese):** [docs/HUONG_DAN_SU_DUNG.md](./docs/HUONG_DAN_SU_DUNG.md)
- **Technical Architecture (OpenWiki):** [openwiki/README.md](./openwiki/README.md)
- **Official Website:** [https://zagi.vn](https://zagi.vn)
