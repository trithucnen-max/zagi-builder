// ──────────────────────────────────────────────────────────────
//  Landing page - Cấu hình dùng chung (Tự động cập nhật bởi scripts/release-all.mjs)
//
//  ⚠️  Khi nâng cấp phiên bản, chạy ./release-all.sh hoặc sửa APP_VERSION ở đây.
// ──────────────────────────────────────────────────────────────

/** Phiên bản hiện tại - đồng bộ với package.json root */
export const APP_VERSION = '4.0.10';

const GH_RELEASES = 'https://github.com/trithucnen-max/zagi-builder/releases';
const GH_LATEST   = `${GH_RELEASES}/download/v4.0.10`;

/** Trang releases GitHub */
export const RELEASES_URL = GH_RELEASES;

/** Trang GitHub repo */
export const GITHUB_URL = 'https://github.com/trithucnen-max/zagi-builder';

/** Windows - NSIS installer (x64) */
export const DOWNLOAD_FILENAME      = 'Zagi-Setup-4.0.10-x64.exe';
export const DOWNLOAD_URL           = `${GH_LATEST}/${DOWNLOAD_FILENAME}`;

/** Windows ARM64 - Surface / Snapdragon */
export const DOWNLOAD_FILENAME_WIN_ARM64 = 'Zagi-Setup-4.0.10-arm64.exe';
export const DOWNLOAD_URL_WIN_ARM64      = `${GH_LATEST}/${DOWNLOAD_FILENAME_WIN_ARM64}`;

/** macOS - Apple Silicon (M1/M2/M3/M4) */
export const DOWNLOAD_FILENAME_MAC_ARM64 = 'Zagi-4.0.10-arm64.dmg';
export const DOWNLOAD_URL_MAC_ARM64      = `${GH_LATEST}/${DOWNLOAD_FILENAME_MAC_ARM64}`;

/** macOS - Intel (x64) */
export const DOWNLOAD_FILENAME_MAC_X64 = 'Zagi-4.0.10.dmg';
export const DOWNLOAD_URL_MAC_X64      = `${GH_LATEST}/${DOWNLOAD_FILENAME_MAC_X64}`;

/** Linux - AppImage (x64, works on any distro) */
export const DOWNLOAD_FILENAME_LINUX   = 'Zagi-4.0.10.AppImage';
export const DOWNLOAD_URL_LINUX         = `${GH_LATEST}/${DOWNLOAD_FILENAME_LINUX}`;

/** Linux - .deb (Ubuntu/Debian) */
export const DOWNLOAD_FILENAME_LINUX_DEB = 'zagi_4.0.10_amd64.deb';
export const DOWNLOAD_URL_LINUX_DEB      = `${GH_LATEST}/${DOWNLOAD_FILENAME_LINUX_DEB}`;
