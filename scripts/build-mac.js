/**
 * build-mac.js
 * Đóng gói Zagi v4 cho macOS (arm64 + x64), tự động build Go bridges (E2EE, WhatsApp, Instagram),
 * rebuild native modules cho Electron, ký số Apple Developer ID và Notarize.
 */

'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env.local if present
const envLocalPath = path.join(ROOT_DIR, '.env.local');
if (fs.existsSync(envLocalPath)) {
  const envConfig = fs.readFileSync(envLocalPath, 'utf8');
  envConfig.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*["']?([^"'\r\n]+)["']?/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2];
    }
  });
}

function run(cmd, envExtra = {}) {
  console.log(`[build-mac] $ ${cmd}`);
  execSync(cmd, { cwd: ROOT_DIR, stdio: 'inherit', env: { ...process.env, ...envExtra } });
}

function main() {
  console.log('=== BẮT ĐẦU QUY TRÌNH ĐÓNG GÓI ZAGI v4 CHO MACOS ===');

  if (!process.env.APPLE_ID) {
    console.error('❌ Thiếu APPLE_ID (VD: export APPLE_ID="basancorp@gmail.com")');
    process.exit(1);
  }
  if (!process.env.APPLE_APP_SPECIFIC_PASSWORD) {
    console.error('❌ Thiếu APPLE_APP_SPECIFIC_PASSWORD (mật khẩu ứng dụng Apple)');
    process.exit(1);
  }

  console.log('\n[1/4] Build Go bridges (Universal darwin arm64 + amd64)...');
  try {
    run('npm run build:bridge-e2ee', { DEPLAO_BRIDGE_DARWIN_ARCHS: 'arm64,amd64' });
  } catch (err) {
    console.warn('⚠️  Bỏ qua build:bridge-e2ee (thiếu submodule src/bridge-e2ee/meta), tiếp tục đóng gói macOS...');
  }

  console.log('\n[2/4] Compile Electron + Strip console + Build Renderer...');
  run('npx tsc -p tsconfig.electron.prod.json');
  run('node scripts/strip-console.js');
  run('npm run build:renderer', { NODE_ENV: 'production', BUILD_TARGET: 'production' });

  console.log('\n[3/4] Rebuild native modules cho Electron...');
  run('npm run rebuild:native');

  console.log('\n[4/4] Đóng gói & ký số macOS (arm64 + x64 dmg & zip)...');
  run('npx electron-builder --mac --publish never');

  const distDir = path.join(ROOT_DIR, 'dist-electron-build');
  const pkg = require(path.join(ROOT_DIR, 'package.json'));
  const version = pkg.version;
  console.log(`\n✅ Hoàn tất build Zagi v${version} tại: ${distDir}`);
  console.log('   - Upload các file .dmg, .zip và latest-mac.yml lên GitHub Release v' + version);
}

main();
