#!/usr/bin/env node
/**
 * Package this Zagi 4 plugin folder into a distributable .zip file for GitHub Releases or local install.
 * Usage: node scripts/pack.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'deplao-plugin.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });

const safeId = String(manifest.id || 'zagi-plugin').replace(/[^a-z0-9.-]+/gi, '_');
const version = String(manifest.version || '1.0.0');
const outZip = path.join(outDir, `${safeId}-v${version}.zip`);

if (fs.existsSync(outZip)) fs.unlinkSync(outZip);

const filesToInclude = ['deplao-plugin.json', 'ui', 'backend'].filter((f) =>
  fs.existsSync(path.join(root, f))
);

execFileSync('zip', ['-r', outZip, ...filesToInclude], { cwd: root, stdio: 'inherit' });
console.log(`\n✅ Packaged plugin: ${outZip}`);
