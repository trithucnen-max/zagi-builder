import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  buildSessionCookieHeader,
  createLoginRateLimiter,
  parseCookieValue,
  resolveSafeStaticPath,
  tryServeWebUi,
  WEB_SESSION_COOKIE,
} from '../services/http/webUiServer';

describe('webUiServer (Zagi Web Online)', () => {
  test('parseCookieValue extracts zagi_web_token cleanly', () => {
    expect(parseCookieValue('foo=1; zagi_web_token=abc%2B123; bar=2', WEB_SESSION_COOKIE)).toBe('abc+123');
    expect(parseCookieValue('foo=1', WEB_SESSION_COOKIE)).toBe('');
    expect(parseCookieValue(undefined, WEB_SESSION_COOKIE)).toBe('');
  });

  test('buildSessionCookieHeader sets HttpOnly, SameSite=Lax, and Secure on HTTPS', () => {
    const httpsReq: any = { headers: { 'x-forwarded-proto': 'https' }, socket: {} };
    const cookie = buildSessionCookieHeader('tok_123', httpsReq, false);
    expect(cookie).toContain(`${WEB_SESSION_COOKIE}=tok_123`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');

    const cleared = buildSessionCookieHeader('', httpsReq, true);
    expect(cleared).toContain('Max-Age=0');
  });

  test('createLoginRateLimiter blocks after max failures and resets on success', () => {
    const limiter = createLoginRateLimiter(3, 60_000);
    const t0 = 1_700_000_000_000;
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    limiter.recordFailure('1.2.3.4', t0);
    limiter.recordFailure('1.2.3.4', t0 + 1000);
    limiter.recordFailure('1.2.3.4', t0 + 2000);

    const blocked = limiter.check('1.2.3.4', t0 + 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    limiter.reset('1.2.3.4');
    expect(limiter.check('1.2.3.4', t0 + 4000).allowed).toBe(true);
  });

  test('resolveSafeStaticPath blocks traversal and reserved API routes', () => {
    const root = '/tmp/fake-dist';
    expect(resolveSafeStaticPath(root, '/')).toBe(path.resolve(root, 'index.html'));
    expect(resolveSafeStaticPath(root, '/assets/app.js')).toBe(path.resolve(root, 'assets/app.js'));
    expect(resolveSafeStaticPath(root, '/../../etc/passwd')).toBeNull();
    expect(resolveSafeStaticPath(root, '/%2e%2e/secret.txt')).toBeNull();
    expect(resolveSafeStaticPath(root, '/api/auth/login')).toBeNull();
    expect(resolveSafeStaticPath(root, '/v1/accounts')).toBeNull();
    expect(resolveSafeStaticPath(root, '/docs')).toBeNull();
    expect(resolveSafeStaticPath(root, '/socket.io/')).toBeNull();
  });

  test('tryServeWebUi serves index.html with security headers and hashed assets with immutable cache', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zagi-web-dist-'));
    fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>Zagi</body></html>');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'app.js'), 'console.log(1);');

    const captured: { status?: number; headers?: Record<string, string> } = {};
    const makeRes = () => ({
      writeHead(status: number, headers: Record<string, string>) {
        captured.status = status;
        captured.headers = headers;
      },
      end() {},
    });

    // HEAD / -> index.html
    const okHtml = tryServeWebUi({ method: 'HEAD', url: '/' } as any, makeRes() as any, tmpDir);
    expect(okHtml).toBe(true);
    expect(captured.status).toBe(200);
    expect(captured.headers?.['X-Frame-Options']).toBe('DENY');
    expect(captured.headers?.['X-Content-Type-Options']).toBe('nosniff');
    expect(captured.headers?.['Cache-Control']).toBe('no-cache');

    // HEAD /assets/app.js -> immutable
    const okJs = tryServeWebUi({ method: 'HEAD', url: '/assets/app.js' } as any, makeRes() as any, tmpDir);
    expect(okJs).toBe(true);
    expect(captured.headers?.['Cache-Control']).toContain('immutable');

    // Missing asset with extension -> returns false (404)
    const missing = tryServeWebUi({ method: 'HEAD', url: '/assets/nope.js' } as any, makeRes() as any, tmpDir);
    expect(missing).toBe(false);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
