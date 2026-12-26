#!/usr/bin/env node
/**
 * scripts/release-all.mjs
 *
 * Quy trình phát hành trọn gói Zagi v4:
 *   1. Push mã nguồn & tag v<version> lên GitHub -> kích hoạt GitHub Actions build Windows (x64),
 *      Windows ARM64 (Surface) và Linux (x64 AppImage + .deb).
 *   2. Song song trên máy Mac này: build + ký số Apple Developer ID (BASAN CORPORATION JFT5TLZ3HK)
 *      + Apple Notarize bản macOS (arm64 + x64) rồi upload (.dmg, .zip, latest-mac.yml) lên cùng GitHub Release.
 *   3. Chờ GitHub Actions hoàn tất toàn bộ bản Windows / Surface / Linux và xác minh đủ link tải trên Release.
 *   4. Tự động cập nhật phiên bản & link tải chính xác vào landing/src/constants.ts, commit, push
 *      và kích hoạt workflow deploy landing page.
 *
 * Cách dùng:
 *   ./release-all.sh                         # Dùng version hiện tại trong package.json
 *   ./release-all.sh 4.0.1                   # Nâng package.json lên 4.0.1 rồi release
 *   node scripts/release-all.mjs --dry-run   # Kiểm tra trước toàn bộ cấu hình (không push/build)
 *   node scripts/release-all.mjs --skip-mac  # Bỏ qua bước build macOS cục bộ
 *   node scripts/release-all.mjs --skip-push # Bỏ qua push code/tag (chỉ build Mac + chờ CI + update landing)
 */

import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPO = 'trithucnen-max/zagi-builder';
const DEFAULT_BRANCH = 'v4';

// ── CLI arg parsing ──────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const getOpt = (name, fallback = '') => {
  const idx = argv.indexOf(name);
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith('--')) return argv[idx + 1];
  return fallback;
};

const positionalVersion = argv.find((a) => !a.startsWith('--') && /^\d+\.\d+\.\d+/.test(a));
const DRY_RUN = hasFlag('--dry-run');
const SKIP_MAC = hasFlag('--skip-mac');
const SKIP_PUSH = hasFlag('--skip-push');
const SKIP_LANDING = hasFlag('--skip-landing');
const REPO = getOpt('--repo', DEFAULT_REPO);
const BRANCH = getOpt('--branch', DEFAULT_BRANCH);

// ── Helpers ──────────────────────────────────────────────────────────────────
function loadEnvLocal() {
  const envPath = path.join(ROOT_DIR, '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([\w.-]+)\s*=\s*["']?([^"'\r\n]+)["']?$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function run(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  if (DRY_RUN && !opts.allowInDryRun) {
    console.log('  [dry-run] skipped');
    return '';
  }
  return execSync(cmd, {
    cwd: ROOT_DIR,
    stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, ...(opts.env || {}) },
  });
}

function runArgs(bin, args, opts = {}) {
  console.log(`\n$ ${bin} ${args.join(' ')}`);
  if (DRY_RUN && !opts.allowInDryRun) {
    console.log('  [dry-run] skipped');
    return '';
  }
  return execFileSync(bin, args, {
    cwd: ROOT_DIR,
    stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, ...(opts.env || {}) },
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function readPackageVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  return pkg.version;
}

function setPackageVersion(nextVersion) {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (pkg.version === nextVersion) return false;
  pkg.version = nextVersion;
  if (!DRY_RUN) {
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }
  console.log(`Updated package.json version -> ${nextVersion}`);
  return true;
}

function ensureCleanGitAndPush(version, tag) {
  console.log('\n========================================================');
  console.log(`  [1/4] PUSH MÃ NGUỒN & TAG ${tag} LÊN GITHUB (${REPO})`);
  console.log('========================================================');

  if (SKIP_PUSH) {
    console.log('Bỏ qua push (--skip-push).');
    return;
  }

  const status = run('git status --porcelain', { capture: true, allowInDryRun: true }).trim();
  if (status) {
    console.log('Phát hiện thay đổi chưa commit -> tự động commit trước khi release...');
    run('git add -A');
    runArgs('git', ['commit', '-m', `chore(release): prepare Zagi ${tag}`]);
  }

  runArgs('git', ['push', 'origin', `HEAD:refs/heads/${BRANCH}`]);

  const existingLocalTag = run(`git tag -l ${tag}`, { capture: true, allowInDryRun: true }).trim();
  if (!existingLocalTag) {
    runArgs('git', ['tag', '-a', tag, '-m', `Release Zagi ${tag}`]);
  } else {
    console.log(`Tag cục bộ ${tag} đã tồn tại, giữ nguyên.`);
  }

  runArgs('git', ['push', 'origin', `refs/tags/${tag}`]);
  console.log(`✅ Đã đẩy nhánh ${BRANCH} và tag ${tag} -> GitHub Actions đang build Windows (x64), Surface (ARM64) & Linux.`);
}

function buildSignAndUploadMac(version, tag) {
  console.log('\n========================================================');
  console.log(`  [2/4] BUILD + KÝ SỐ BASAN + NOTARIZE MACOS & UPLOAD`);
  console.log('========================================================');

  if (SKIP_MAC) {
    console.log('Bỏ qua build macOS (--skip-mac).');
    return;
  }

  if (process.platform !== 'darwin') {
    throw new Error('Build & ký số macOS chỉ chạy được trên máy macOS.');
  }
  if (!process.env.APPLE_ID || !process.env.APPLE_APP_SPECIFIC_PASSWORD) {
    throw new Error(
      'Thiếu APPLE_ID hoặc APPLE_APP_SPECIFIC_PASSWORD (hãy đặt trong .env.local hoặc export trước khi chạy).'
    );
  }

  run('./build-mac.sh', {
    env: {
      APPLE_ID: process.env.APPLE_ID,
      APPLE_APP_SPECIFIC_PASSWORD: process.env.APPLE_APP_SPECIFIC_PASSWORD,
      APPLE_TEAM_ID: process.env.APPLE_TEAM_ID || 'JFT5TLZ3HK',
    },
  });

  if (DRY_RUN) return;

  const distDir = path.join(ROOT_DIR, 'dist-electron-build');
  const files = fs
    .readdirSync(distDir)
    .filter((f) => f === 'latest-mac.yml' || (f.includes(version) && /\.(dmg|zip|blockmap)$/i.test(f)))
    .map((f) => path.join(distDir, f));

  if (files.length === 0) {
    throw new Error(`Không tìm thấy file .dmg/.zip/latest-mac.yml trong ${distDir}`);
  }

  // Ensure release exists before uploading
  try {
    runArgs('gh', ['release', 'view', tag, '--repo', REPO], { capture: true });
  } catch {
    runArgs('gh', [
      'release',
      'create',
      tag,
      '--repo',
      REPO,
      '--title',
      `Zagi ${tag}`,
      '--notes',
      `Phiên bản Zagi ${tag} (Windows x64, Surface/Windows ARM64, macOS Universal đã ký số Basan Corp, Linux x64).`,
    ]);
  }

  runArgs('gh', ['release', 'upload', tag, '--repo', REPO, '--clobber', ...files]);
  console.log(`✅ Đã upload ${files.length} tệp macOS đã ký số lên Release ${tag}.`);
}

async function waitForGitHubActions(tag) {
  console.log('\n========================================================');
  console.log(`  [3/4] CHỜ GITHUB ACTIONS HOÀN TẤT WINDOWS / SURFACE / LINUX`);
  console.log('========================================================');

  if (DRY_RUN) {
    console.log('  [dry-run] skipped waiting for GitHub Actions');
    return [];
  }

  let runId = null;
  for (let attempt = 1; attempt <= 12; attempt++) {
    const out = runArgs(
      'gh',
      [
        'run',
        'list',
        '--repo',
        REPO,
        '--workflow',
        'build-all.yml',
        '--branch',
        tag,
        '--limit',
        '5',
        '--json',
        'databaseId,status,conclusion,headBranch',
      ],
      { capture: true }
    );
    const runs = JSON.parse(out || '[]');
    if (runs.length > 0) {
      runId = String(runs[0].databaseId);
      console.log(`Tìm thấy GitHub Actions run #${runId} (status=${runs[0].status}) cho tag ${tag}`);
      break;
    }
    console.log(`Chưa thấy run cho ${tag} (lần ${attempt}/12), chờ 5 giây...`);
    await sleep(5000);
  }

  if (runId) {
    runArgs('gh', ['run', 'watch', runId, '--repo', REPO, '--exit-status']);
  } else {
    console.warn(`⚠️ Không tìm thấy workflow build-all.yml cho tag ${tag}, tiếp tục kiểm tra assets trên Release...`);
  }

  const releaseJson = runArgs(
    'gh',
    ['release', 'view', tag, '--repo', REPO, '--json', 'url,assets'],
    { capture: true }
  );
  const release = JSON.parse(releaseJson);
  const assets = (release.assets || []).map((a) => ({
    name: String(a.name),
    url: String(a.url),
    size: Number(a.size) || 0,
  }));

  console.log(`\n📦 Tổng cộng ${assets.length} tệp trên Release ${tag} (${release.url}):`);
  for (const a of assets) {
    console.log(`   - ${a.name} (${(a.size / 1048576).toFixed(1)} MB)`);
  }
  return assets;
}

function pickAssetName(assets, regex, fallback) {
  const found = assets.find((a) => regex.test(a.name));
  return found ? found.name : fallback;
}

function updateLandingAndDeploy(version, tag, assets) {
  console.log('\n========================================================');
  console.log(`  [4/4] CẬP NHẬT LINK TẢI VỀ LANDING PAGE & DEPLOY`);
  console.log('========================================================');

  if (SKIP_LANDING) {
    console.log('Bỏ qua cập nhật landing page (--skip-landing).');
    return;
  }

  const escVer = version.replace(/\./g, '\\.');
  const winX64 = pickAssetName(assets, new RegExp(`Setup.*${escVer}.*x64\\.exe$`, 'i'), `Zagi-Setup-${version}-x64.exe`);
  const winArm64 = pickAssetName(assets, new RegExp(`Setup.*${escVer}.*arm64\\.exe$`, 'i'), `Zagi-Setup-${version}-arm64.exe`);
  const macArm64 = pickAssetName(assets, new RegExp(`${escVer}.*arm64\\.dmg$`, 'i'), `Zagi-${version}-arm64.dmg`);
  const macX64 = pickAssetName(assets, new RegExp(`${escVer}\\.dmg$`, 'i'), `Zagi-${version}.dmg`);
  const linuxAppImage = pickAssetName(assets, new RegExp(`${escVer}.*\\.AppImage$`, 'i'), `Zagi-${version}.AppImage`);
  const linuxDeb = pickAssetName(assets, new RegExp(`${escVer}.*\\.deb$`, 'i'), `zagi_${version}_amd64.deb`);

  const constantsPath = path.join(ROOT_DIR, 'landing', 'src', 'constants.ts');
  const content = `// ──────────────────────────────────────────────────────────────
//  Landing page - Cấu hình dùng chung (Tự động cập nhật bởi scripts/release-all.mjs)
//
//  ⚠️  Khi nâng cấp phiên bản, chạy ./release-all.sh hoặc sửa APP_VERSION ở đây.
// ──────────────────────────────────────────────────────────────

/** Phiên bản hiện tại - đồng bộ với package.json root */
export const APP_VERSION = '${version}';

const GH_RELEASES = 'https://github.com/${REPO}/releases';
const GH_LATEST   = \`\${GH_RELEASES}/download/${tag}\`;

/** Trang releases GitHub */
export const RELEASES_URL = GH_RELEASES;

/** Trang GitHub repo */
export const GITHUB_URL = 'https://github.com/${REPO}';

/** Windows - NSIS installer (x64) */
export const DOWNLOAD_FILENAME      = '${winX64}';
export const DOWNLOAD_URL           = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME}\`;

/** Windows ARM64 - Surface / Snapdragon */
export const DOWNLOAD_FILENAME_WIN_ARM64 = '${winArm64}';
export const DOWNLOAD_URL_WIN_ARM64      = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME_WIN_ARM64}\`;

/** macOS - Apple Silicon (M1/M2/M3/M4) */
export const DOWNLOAD_FILENAME_MAC_ARM64 = '${macArm64}';
export const DOWNLOAD_URL_MAC_ARM64      = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME_MAC_ARM64}\`;

/** macOS - Intel (x64) */
export const DOWNLOAD_FILENAME_MAC_X64 = '${macX64}';
export const DOWNLOAD_URL_MAC_X64      = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME_MAC_X64}\`;

/** Linux - AppImage (x64, works on any distro) */
export const DOWNLOAD_FILENAME_LINUX   = '${linuxAppImage}';
export const DOWNLOAD_URL_LINUX         = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME_LINUX}\`;

/** Linux - .deb (Ubuntu/Debian) */
export const DOWNLOAD_FILENAME_LINUX_DEB = '${linuxDeb}';
export const DOWNLOAD_URL_LINUX_DEB      = \`\${GH_LATEST}/\${DOWNLOAD_FILENAME_LINUX_DEB}\`;
`;

  if (DRY_RUN) {
    console.log('  [dry-run] Sẽ ghi vào landing/src/constants.ts:\n' + content);
    return;
  }

  fs.writeFileSync(constantsPath, content, 'utf8');
  console.log(`✅ Đã cập nhật ${constantsPath}`);

  // Verify landing build if node_modules exists
  if (fs.existsSync(path.join(ROOT_DIR, 'landing', 'node_modules'))) {
    run('npm --prefix landing run build');
  }

  const diff = run('git status --porcelain landing/src/constants.ts', { capture: true }).trim();
  if (diff) {
    runArgs('git', ['add', 'landing/src/constants.ts']);
    runArgs('git', ['commit', '-m', `chore(landing): update Zagi ${tag} download links`]);
    runArgs('git', ['push', 'origin', `HEAD:refs/heads/${BRANCH}`]);
  }

  // Trigger GitHub Pages landing deploy workflow
  try {
    runArgs('gh', ['workflow', 'run', 'deploy-landing.yml', '--repo', REPO, '--ref', BRANCH]);
    console.log(`🚀 Đã kích hoạt workflow deploy-landing.yml trên nhánh ${BRANCH}.`);
  } catch (err) {
    console.warn(`⚠️ Không thể kích hoạt tự động deploy-landing.yml (${err.message}). Hãy chạy tay trong GitHub Actions.`);
  }

  // Update README.md, README.en.md, and landing/index.html on default branch (main)
  updateGitHubReadmes(version, tag, { winX64, winArm64, macArm64, macX64, linuxAppImage, linuxDeb });

  const base = `https://github.com/${REPO}/releases/download/${tag}`;
  console.log('\n🎉 HOÀN TẤT PHÁT HÀNH ZAGI ' + tag);
  console.log(`   • Windows x64     : ${base}/${winX64}`);
  console.log(`   • Surface (ARM64) : ${base}/${winArm64}`);
  console.log(`   • macOS Silicon   : ${base}/${macArm64}`);
  console.log(`   • macOS Intel     : ${base}/${macX64}`);
  console.log(`   • Linux AppImage  : ${base}/${linuxAppImage}`);
  console.log(`   • Linux .deb      : ${base}/${linuxDeb}`);
}

function updateGitHubReadmes(version, tag, names) {
  for (const filePath of ['README.md', 'README.en.md', 'landing/index.html']) {
    try {
      const metaRaw = runArgs('gh', ['api', `repos/${REPO}/contents/${filePath}?ref=main`], { capture: true });
      const meta = JSON.parse(metaRaw);
      let text = Buffer.from(meta.content, 'base64').toString('utf8');

      text = text
        .replace(/releases\/download\/v[0-9.]+/g, `releases/download/${tag}`)
        .replace(/Phiên bản mới nhất: v[0-9.]+/g, `Phiên bản mới nhất: ${tag}`)
        .replace(/Latest version: v[0-9.]+/gi, `Latest version: ${tag}`)
        .replace(/Bản v[0-9.]+/g, `Bản ${tag}`)
        .replace(/Zagi v[0-9.]+/g, `Zagi ${tag}`)
        .replace(/Bộ cài Zagi Desktop v[0-9.]+/g, `Bộ cài Zagi Desktop ${tag}`)
        .replace(/const APP_VERSION(\s*=\s*)'v[0-9.]+'/g, `const APP_VERSION$1'${tag}'`)
        .replace(/-v[0-9.]+-/g, `-${tag}-`)
        .replace(/Zagi-Setup-[0-9.]+-x64\.exe/g, names.winX64)
        .replace(/Zagi-Setup-[0-9.]+-arm64\.exe/g, names.winArm64)
        .replace(/Zagi-[0-9.]+-arm64\.dmg/g, names.macArm64)
        .replace(/Zagi-[0-9.]+\.dmg/g, names.macX64)
        .replace(/Zagi-[0-9.]+\.AppImage/g, names.linuxAppImage)
        .replace(/[Zz]agi_[0-9.]+_amd64\.deb/g, names.linuxDeb);

      const payload = JSON.stringify({
        message: `docs(readme): update ${filePath} download links to ${tag}`,
        content: Buffer.from(text, 'utf8').toString('base64'),
        sha: meta.sha,
        branch: 'main',
      });

      execFileSync('gh', ['api', '-X', 'PUT', `repos/${REPO}/contents/${filePath}`, '--input', '-'], {
        cwd: ROOT_DIR,
        input: payload,
        encoding: 'utf8',
      });
      console.log(`✅ Đã tự động cập nhật ${filePath} trên ${REPO}@main -> ${tag}`);
    } catch (err) {
      console.warn(`⚠️ Không thể cập nhật ${filePath} trên main: ${err.message}`);
    }
  }
}

async function main() {
  loadEnvLocal();
  const version = positionalVersion || getOpt('--version', readPackageVersion());
  const tag = version.startsWith('v') ? version : `v${version}`;
  const cleanVersion = version.replace(/^v/, '');

  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log(`║   ZAGI FULL RELEASE PIPELINE — ${tag} (${BRANCH})`.padEnd(59) + '║');
  console.log('╚══════════════════════════════════════════════════════════╝');

  // Verify gh CLI auth
  runArgs('gh', ['auth', 'status'], { capture: true, allowInDryRun: true });

  if (positionalVersion || getOpt('--version')) {
    setPackageVersion(cleanVersion);
  }

  ensureCleanGitAndPush(cleanVersion, tag);
  buildSignAndUploadMac(cleanVersion, tag);
  const assets = await waitForGitHubActions(tag);
  updateLandingAndDeploy(cleanVersion, tag, assets);
}

main().catch((err) => {
  console.error(`\n❌ Release pipeline failed: ${err?.message || err}`);
  process.exit(1);
});
