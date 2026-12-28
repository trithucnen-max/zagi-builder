/**
 * webUiServer: Static SPA serving, cookie auth helpers, and login rate limiting
 * for Zagi Web Online (served by HttpRelayService on port 9900 / https://1.zagi.vn).
 */
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';

export const WEB_SESSION_COOKIE = 'zagi_web_token';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webmanifest': 'application/manifest+json',
};

export function mimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

/** Parse a single cookie value from the HTTP `Cookie` header. */
export function parseCookieValue(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      const raw = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return '';
}

/** Build `Set-Cookie` header value for the web session token. */
export function buildSessionCookieHeader(token: string, req: http.IncomingMessage, clear = false): string {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isSecure = proto === 'https' || Boolean((req.socket as any)?.encrypted);
  const parts = [
    `${WEB_SESSION_COOKIE}=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (clear) {
    parts.push('Max-Age=0');
  } else {
    // 7 days sliding session (still validated against EmployeeService token table)
    parts.push('Max-Age=604800');
  }
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

/** Resolve real client IP behind Cloudflare Tunnel / reverse proxies. */
export function getClientIp(req: http.IncomingMessage): string {
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (xff) return xff;
  return req.socket?.remoteAddress || 'unknown';
}

export interface LoginRateLimiter {
  check(ip: string, nowMs?: number): { allowed: boolean; retryAfterSec: number };
  recordFailure(ip: string, nowMs?: number): void;
  reset(ip: string): void;
}

/** Sliding-window brute-force guard for POST /api/auth/login (default: 10 failures / 15 min). */
export function createLoginRateLimiter(maxAttempts = 10, windowMs = 15 * 60 * 1000): LoginRateLimiter {
  const attempts = new Map<string, number[]>();

  function prune(ip: string, now: number): number[] {
    const list = (attempts.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (list.length === 0) attempts.delete(ip);
    else attempts.set(ip, list);
    return list;
  }

  return {
    check(ip: string, nowMs: number = Date.now()) {
      const list = prune(ip, nowMs);
      if (list.length >= maxAttempts) {
        const oldest = list[0];
        const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
        return { allowed: false, retryAfterSec };
      }
      return { allowed: true, retryAfterSec: 0 };
    },
    recordFailure(ip: string, nowMs: number = Date.now()) {
      const list = prune(ip, nowMs);
      list.push(nowMs);
      attempts.set(ip, list);
    },
    reset(ip: string) {
      attempts.delete(ip);
    },
  };
}

/**
 * Safely resolve a request pathname inside `distDir`.
 * Returns null if the path attempts directory traversal or points to an API/reserved prefix.
 */
export function resolveSafeStaticPath(distDir: string, pathname: string): string | null {
  if (!distDir) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname.split('?')[0] || '/');
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;

  // Never hijack API, docs, or socket.io routes
  if (
    decoded.startsWith('/api/') ||
    decoded === '/api' ||
    decoded.startsWith('/v1/') ||
    decoded.startsWith('/docs') ||
    decoded.startsWith('/socket.io')
  ) {
    return null;
  }

  const rootResolved = path.resolve(distDir);
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const candidate = path.resolve(rootResolved, rel);

  if (candidate !== rootResolved && !candidate.startsWith(rootResolved + path.sep)) {
    return null;
  }
  return candidate;
}

/** Locate the built renderer `dist/` directory in both packaged Electron and dev environments. */
export function resolveWebDistDir(): string | null {
  const candidates: string[] = [];
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { app } = require('electron');
    if (app && typeof app.getAppPath === 'function') {
      candidates.push(path.join(app.getAppPath(), 'dist'));
    }
  } catch { /* non-Electron test environment */ }

  candidates.push(
    path.resolve(__dirname, '../../../dist'),
    path.resolve(process.cwd(), 'dist'),
  );

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

/**
 * Serve the Zagi Web SPA from `distDir`. Returns `true` if the response was handled.
 */
export function tryServeWebUi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  distDir: string | null,
): boolean {
  if (!distDir) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;

  const url = req.url || '/';
  const pathname = url.split('?')[0] || '/';
  const resolved = resolveSafeStaticPath(distDir, pathname);
  if (!resolved) return false;

  let targetFile = resolved;
  let isHtmlFallback = false;

  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    // Asset requests with a file extension (e.g. /assets/missing.js) should 404, not return index.html
    if (path.extname(pathname) && pathname !== '/') {
      return false;
    }
    targetFile = path.join(path.resolve(distDir), 'index.html');
    if (!fs.existsSync(targetFile)) return false;
    isHtmlFallback = true;
  }

  const mime = mimeTypeForPath(targetFile);
  const isHashedAsset = !isHtmlFallback && pathname.startsWith('/assets/');
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  };

  try {
    const stat = fs.statSync(targetFile);
    headers['Content-Length'] = String(stat.size);
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(targetFile).pipe(res);
    return true;
  } catch {
    return false;
  }
}
