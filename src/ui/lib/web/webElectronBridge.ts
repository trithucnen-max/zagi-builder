/**
 * webElectronBridge: Browser runtime shim for `window.electronAPI` when Zagi is
 * opened directly in a web browser (e.g. https://<your-domain>) without Electron.
 *
 * - Never activates inside Electron Desktop (exits immediately if preload already
 *   exposed `window.electronAPI`).
 * - Routes reads via RestQueryService (already pure fetch() in renderer).
 * - Routes writes via `POST /api/proxy/action` (same endpoint as Employee Desktop).
 * - Streams realtime events directly from Boss Socket.IO (`/socket.io`).
 */
import { io, type Socket } from 'socket.io-client';
import RestQueryService from '../../../services/http/RestQueryService';

export interface WebSessionData {
  serverUrl: string;
  token: string;
  employee: {
    employee_id: string;
    username: string;
    display_name: string;
    avatar_url?: string;
    role?: string;
    is_active?: number;
    permissions?: Array<{ module: string; can_access: boolean }>;
    assigned_accounts?: string[];
  };
  snapshot?: any;
}

const SESSION_KEY = 'zagi_web_session_v1';
const WEB_WORKSPACE_ID = 'web-remote';
const HEARTBEAT_INTERVAL_MS = 25_000;

type EventListener = (...args: any[]) => void;

const listeners = new Map<string, Set<EventListener>>();
const sessionSubscribers = new Set<(session: WebSessionData | null) => void>();

let currentSession: WebSessionData | null = null;
let socket: Socket | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let lastSeqId = 0;
let lastBootId: string | null = null;
let isConnectedState = false;
let lastLatencyMs = 0;
let authExpiredState = false;

export function isWebBrowserMode(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__ZAGI_WEB_MODE__);
}

function emitEvent(channel: string, ...args: any[]): void {
  const set = listeners.get(channel);
  if (!set || set.size === 0) return;
  for (const fn of Array.from(set)) {
    try {
      fn(...args);
    } catch { /* isolate listener errors */ }
  }
}

function addListener(channel: string, cb: EventListener): () => void {
  let set = listeners.get(channel);
  if (!set) {
    set = new Set();
    listeners.set(channel, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

function notifySessionChange(): void {
  for (const fn of Array.from(sessionSubscribers)) {
    try {
      fn(currentSession);
    } catch { /* ignore */ }
  }
}

export function subscribeWebSession(cb: (session: WebSessionData | null) => void): () => void {
  sessionSubscribers.add(cb);
  return () => {
    sessionSubscribers.delete(cb);
  };
}

export function getWebSession(): WebSessionData | null {
  return currentSession;
}

function persistSession(session: WebSessionData | null): void {
  currentSession = session;
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch { /* storage blocked */ }
  notifySessionChange();
}

function loadPersistedSession(): WebSessionData | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && parsed.token && parsed.employee?.employee_id) {
      return parsed as WebSessionData;
    }
  } catch { /* corrupted storage */ }
  return null;
}

function buildRemoteWorkspace(session: WebSessionData | null): any {
  if (!session) return null;
  const snap = session.snapshot || {};
  const emp: any = session.employee || {};
  const accountsData = snap.accountsData || snap.accounts || [];
  const assignedAccounts = snap.assignedAccounts || emp.assigned_accounts || [];
  const permissions = snap.permissions || emp.permissions || [];
  const employeesData = snap.employeesData || [];
  return {
    id: WEB_WORKSPACE_ID,
    name: emp.display_name || emp.username || 'Zagi Web',
    type: 'remote',
    bossUrl: session.serverUrl,
    token: session.token,
    employeeId: emp.employee_id,
    employeeUsername: emp.username,
    employeeName: emp.display_name,
    employeeAvatar: emp.avatar_url || '',
    cachedPermissions: permissions,
    cachedAssignedAccounts: assignedAccounts,
    cachedAccounts: accountsData,
    cachedAccountsData: accountsData,
    cachedEmployeesData: employeesData,
    cachedErpRole: snap.erpRole || emp.erp_role || '',
    cachedErpExtraJson: snap.erpExtraJson || emp.erp_extra_json || '',
  };
}

function emitConnectionStatus(status: {
  connected: boolean;
  latency?: number;
  authExpired?: boolean;
  kicked?: boolean;
  reason?: string;
}): void {
  isConnectedState = status.connected;
  if (typeof status.latency === 'number') lastLatencyMs = status.latency;
  if (typeof status.authExpired === 'boolean') authExpiredState = status.authExpired;
  else if (status.connected) authExpiredState = false;

  emitEvent('workspace:connectionStatus', {
    workspaceId: WEB_WORKSPACE_ID,
    connected: status.connected,
    latency: status.latency ?? lastLatencyMs,
    authExpired: status.authExpired ?? authExpiredState,
    ...(status.kicked ? { kicked: true } : {}),
    ...(status.reason ? { reason: status.reason } : {}),
  });
}

async function proxyAction(channel: string, params: any = {}): Promise<any> {
  if (!currentSession) {
    return { success: false, error: 'Chưa đăng nhập Zagi Web' };
  }
  const url = `${currentSession.serverUrl}/api/proxy/action`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentSession.token}`,
      },
      body: JSON.stringify({ channel, params }),
    });
    if (res.status === 401) {
      emitConnectionStatus({ connected: false, authExpired: true });
      return { success: false, code: 'UNAUTHORIZED', error: 'Phiên đăng nhập đã hết hạn' };
    }
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { success: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Lỗi kết nối máy chủ Zagi' };
  }
}

function stopRealtime(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (socket) {
    try {
      socket.disconnect();
    } catch { /* ignore */ }
    socket = null;
  }
  lastSeqId = 0;
  lastBootId = null;
}

function startRealtime(session: WebSessionData): void {
  stopRealtime();

  // Initialize renderer REST client
  RestQueryService.getInstance().init(session.serverUrl, session.token);

  // Connect Socket.IO directly to Boss relay
  socket = io(session.serverUrl, {
    path: '/socket.io',
    auth: { token: session.token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 10_000,
  });

  socket.on('connect', () => {
    emitConnectionStatus({ connected: true, latency: 0, authExpired: false });
    socket?.emit('catch-up', { lastSeqId, bootId: lastBootId }, (reply: any) => {
      if (reply?.bootId) lastBootId = reply.bootId;
      if (typeof reply?.latestSeqId === 'number') lastSeqId = reply.latestSeqId;
      if (reply?.reset) {
        emitEvent('employee:resync', { reason: 'catchup_reset', gapMs: 0 });
      }
    });
  });

  socket.on('disconnect', () => {
    emitConnectionStatus({ connected: false });
  });

  socket.on('connect_error', (err: any) => {
    const msg = String(err?.message || '');
    if (msg.includes('UNAUTHORIZED') || msg.includes('TOKEN') || msg.includes('401')) {
      emitConnectionStatus({ connected: false, authExpired: true });
    } else {
      emitConnectionStatus({ connected: false });
    }
  });

  socket.on('event', (envelope: any) => {
    if (!envelope || typeof envelope.channel !== 'string') return;
    if (typeof envelope.seqId === 'number' && envelope.seqId > lastSeqId) {
      lastSeqId = envelope.seqId;
    }
    if (envelope.bootId) lastBootId = envelope.bootId;
    emitEvent(envelope.channel, envelope.data);
  });

  socket.on('seq', (wm: any) => {
    if (typeof wm?.seqId === 'number' && wm.seqId > lastSeqId) {
      lastSeqId = wm.seqId;
    }
    if (wm?.bootId) lastBootId = wm.bootId;
  });

  socket.on('relay:kicked', (data: any) => {
    emitConnectionStatus({ connected: false, authExpired: true, kicked: true, reason: data?.reason });
    void webLogout();
  });

  // Periodic heartbeat to keep online status active on Boss
  heartbeatTimer = setInterval(() => {
    if (!currentSession) return;
    const t0 = Date.now();
    fetch(`${currentSession.serverUrl}/api/auth/heartbeat`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentSession.token}`,
      },
      body: JSON.stringify({ employeeId: currentSession.employee.employee_id }),
    })
      .then((r) => {
        if (r.status === 401) {
          emitConnectionStatus({ connected: false, authExpired: true });
        } else if (r.ok) {
          emitConnectionStatus({ connected: true, latency: Date.now() - t0, authExpired: false });
        }
      })
      .catch(() => {
        emitConnectionStatus({ connected: false });
      });
  }, HEARTBEAT_INTERVAL_MS);
}

function broadcastActiveWorkspace(session: WebSessionData): void {
  const ws = buildRemoteWorkspace(session);
  const snap = session.snapshot || {};
  const emp: any = session.employee || {};
  const accountsData = snap.accountsData || snap.accounts || [];
  const assignedAccounts = snap.assignedAccounts || emp.assigned_accounts || [];
  const permissions = snap.permissions || emp.permissions || [];
  const employeesData = snap.employeesData || [];

  emitEvent('employee:credentials', { url: session.serverUrl, token: session.token });
  emitEvent('workspace:switched', {
    workspace: ws,
    snapshot: snap,
    bossUrl: session.serverUrl,
    token: session.token,
  });
  emitEvent('workspace:initialState', {
    workspaceId: WEB_WORKSPACE_ID,
    forced: true,
    permissions,
    assignedAccounts,
    accountsData,
    employeesData,
    erpRole: snap.erpRole || emp.erp_role || '',
    erpExtraJson: snap.erpExtraJson || emp.erp_extra_json || '',
  });
  emitConnectionStatus({ connected: true, latency: 0, authExpired: false });
}

export async function webLogin(params: {
  username: string;
  password: string;
  serverUrl?: string;
}): Promise<{ success: boolean; error?: string; code?: string }> {
  const origin = (params.serverUrl || window.location.origin).replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: params.username.trim(),
        password: params.password,
        callbackUrl: '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !data?.token || !data?.employee) {
      return {
        success: false,
        code: data?.code,
        error: data?.error || (res.status === 429 ? 'Quá nhiều lần thử sai, vui lòng đợi.' : 'Sai tên đăng nhập hoặc mật khẩu'),
      };
    }

    const session: WebSessionData = {
      serverUrl: origin,
      token: data.token,
      employee: data.employee,
      snapshot: data.snapshot || {},
    };
    persistSession(session);
    startRealtime(session);
    broadcastActiveWorkspace(session);
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Không thể kết nối tới máy chủ Zagi. Hãy kiểm tra máy Chủ đang mở.',
    };
  }
}

export async function webLogout(): Promise<void> {
  const session = currentSession;
  stopRealtime();
  RestQueryService.getInstance().reset();
  persistSession(null);
  if (session) {
    try {
      await fetch(`${session.serverUrl}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${session.token}` },
      });
    } catch { /* ignore */ }
  }
}

/** Verify a persisted session on page reload (F5) against /api/boot. */
export async function restoreWebSession(): Promise<boolean> {
  const saved = loadPersistedSession();
  if (!saved) return false;

  // Always align with current browser origin when hosted on same domain
  const origin = window.location.origin.replace(/\/+$/, '');
  const candidate: WebSessionData = { ...saved, serverUrl: origin };

  try {
    const res = await fetch(`${origin}/api/boot`, {
      method: 'GET',
      credentials: 'include',
      headers: { Authorization: `Bearer ${candidate.token}` },
    });
    if (!res.ok) {
      persistSession(null);
      return false;
    }
    const boot = await res.json().catch(() => null);
    if (boot?.data) {
      candidate.snapshot = { ...(candidate.snapshot || {}), ...boot.data };
    }
    persistSession(candidate);
    startRealtime(candidate);
    broadcastActiveWorkspace(candidate);
    return true;
  } catch {
    // Network blip: keep saved session so user sees reconnecting banner instead of instant logout
    persistSession(candidate);
    startRealtime(candidate);
    broadcastActiveWorkspace(candidate);
    return true;
  }
}

function createProxyNamespace(prefix: string): Record<string, any> {
  return new Proxy(
    {},
    {
      get(_target, prop: string) {
        if (prop === 'then' || typeof prop === 'symbol') return undefined;
        if (prop === 'on') {
          return (evOrCb: string | EventListener, maybeCb?: EventListener) => {
            if (typeof evOrCb === 'string' && typeof maybeCb === 'function') {
              return addListener(`${prefix}:${evOrCb}`, maybeCb);
            }
            if (typeof evOrCb === 'function') {
              return addListener(prefix, evOrCb);
            }
            return () => {};
          };
        }
        if (prop === 'off' || prop === 'removeListener') {
          return (evOrCb: string | EventListener, maybeCb?: EventListener) => {
            if (typeof evOrCb === 'string' && typeof maybeCb === 'function') {
              listeners.get(`${prefix}:${evOrCb}`)?.delete(maybeCb);
            }
          };
        }
        // Event subscription helpers (e.g. zalo.onMessage, chat.onUpdate)
        if (prop.startsWith('on') && prop.length > 2 && prop[2] === prop[2].toUpperCase()) {
          const evName = `${prefix}:${prop.slice(2, 3).toLowerCase()}${prop.slice(3)}`;
          return (cb: EventListener) => addListener(evName, cb);
        }
        return (payload?: any) => proxyAction(`${prefix}:${prop}`, payload);
      },
    },
  );
}

function wrapNamespace(
  prefix: string,
  overrides: Record<string, any>,
  opts: { desktopOnly?: boolean } = {},
): Record<string, any> {
  return new Proxy(overrides, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      if (prop === 'on') {
        return opts.desktopOnly
          ? () => () => {}
          : (evOrCb: string | EventListener, maybeCb?: EventListener) => {
              if (typeof evOrCb === 'string' && typeof maybeCb === 'function') {
                return addListener(`${prefix}:${evOrCb}`, maybeCb);
              }
              return () => {};
            };
      }
      if (prop === 'off' || prop === 'removeListener') {
        return () => {};
      }
      if (prop.startsWith('on') && prop.length > 2 && prop[2] === prop[2].toUpperCase()) {
        if (opts.desktopOnly) return () => () => {};
        const evName = `${prefix}:${prop.slice(2, 3).toLowerCase()}${prop.slice(3)}`;
        return (cb: EventListener) => addListener(evName, cb);
      }
      if (opts.desktopOnly) {
        return async () => ({ success: false, unsupportedInWeb: true });
      }
      return (payload?: any) => proxyAction(`${prefix}:${prop}`, payload);
    },
  });
}

function buildWebElectronApi(): Record<string, any> {
  const desktopNoop = async () => ({ success: false, unsupportedInWeb: true });

  const baseApi: Record<string, any> = {
    on: (channel: string, cb: EventListener) => addListener(channel, cb),
    off: (channel: string, cb: EventListener) => {
      listeners.get(channel)?.delete(cb);
    },
    removeListener: (channel: string, cb: EventListener) => {
      listeners.get(channel)?.delete(cb);
    },
    send: () => {},
    invoke: (channel: string, payload?: any) => proxyAction(channel, payload),

    app: wrapNamespace('app', {
      getVersion: async () => (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '4.0.8'),
      getPlatform: async () => 'web',
      isElevated: async () => false,
      getPath: desktopNoop,
      relaunch: () => window.location.reload(),
      quit: () => {},
    }),

    window: wrapNamespace('window', {
      minimize: () => {},
      maximize: () => {},
      unmaximize: () => {},
      close: () => {},
      isMaximized: async () => false,
      setTitle: (t: string) => {
        if (t) document.title = t;
      },
      onMaximizeChange: () => () => {},
    }),

    shell: wrapNamespace('shell', {
      openExternal: async (url: string) => {
        if (url && /^https?:\/\//i.test(url)) {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
        return { success: true };
      },
      openInApp: async (url: string) => {
        if (url && /^https?:\/\//i.test(url)) {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
        return { success: true };
      },
      openPath: desktopNoop,
    }),

    i18n: wrapNamespace('i18n', {
      get: async () => ({ lang: 'vi' }),
      set: async () => ({ success: true }),
    }),

    workspace: wrapNamespace('workspace', {
      getActive: async () => {
        const ws = buildRemoteWorkspace(currentSession);
        return { success: true, workspace: ws, mode: 'employee' };
      },
      list: async () => {
        const ws = buildRemoteWorkspace(currentSession);
        return { success: true, workspaces: ws ? [ws] : [] };
      },
      switch: async () => ({ success: true, workspace: buildRemoteWorkspace(currentSession) }),
      getConnectionStatus: async () => ({
        connected: Boolean(currentSession && (isConnectedState || socket?.connected)),
        latency: lastLatencyMs,
        authExpired: authExpiredState,
      }),
      update: async (_workspaceId: string, patch: Record<string, any> = {}) => {
        if (currentSession && patch && typeof patch === 'object') {
          const snap = { ...(currentSession.snapshot || {}) };
          if (Array.isArray(patch.cachedPermissions)) snap.permissions = patch.cachedPermissions;
          if (Array.isArray(patch.cachedAssignedAccounts)) snap.assignedAccounts = patch.cachedAssignedAccounts;
          if (Array.isArray(patch.cachedAccountsData)) snap.accountsData = patch.cachedAccountsData;
          if (Array.isArray(patch.cachedEmployeesData)) snap.employeesData = patch.cachedEmployeesData;
          if (typeof patch.cachedErpRole === 'string') snap.erpRole = patch.cachedErpRole;
          if (typeof patch.cachedErpExtraJson === 'string') snap.erpExtraJson = patch.cachedErpExtraJson;
          const emp = { ...currentSession.employee };
          if (patch.employeeId) emp.employee_id = patch.employeeId;
          if (patch.employeeName) emp.display_name = patch.employeeName;
          if (patch.employeeUsername) emp.username = patch.employeeUsername;
          currentSession = {
            ...currentSession,
            serverUrl: typeof patch.bossUrl === 'string' && patch.bossUrl ? patch.bossUrl.replace(/\/+$/, '') : currentSession.serverUrl,
            token: typeof patch.token === 'string' && patch.token ? patch.token : currentSession.token,
            employee: emp,
            snapshot: snap,
          };
          persistSession(currentSession);
        }
        return { success: true, workspace: buildRemoteWorkspace(currentSession) };
      },
      connectRemote: async (_workspaceId: string, bossUrl?: string, token?: string) => {
        const origin = (bossUrl || currentSession?.serverUrl || window.location.origin).replace(/\/+$/, '');
        const nextToken = token || currentSession?.token || '';
        if (!nextToken) {
          return { success: false, authExpired: true, error: 'Thiếu token đăng nhập' };
        }
        try {
          const res = await fetch(`${origin}/api/boot`, {
            method: 'GET',
            credentials: 'include',
            headers: { Authorization: `Bearer ${nextToken}` },
          });
          if (res.status === 401) {
            emitConnectionStatus({ connected: false, authExpired: true });
            return { success: false, authExpired: true, error: 'Phiên đăng nhập đã hết hạn' };
          }
          if (!res.ok) {
            return { success: false, error: `HTTP ${res.status}` };
          }
          const boot = await res.json().catch(() => null);
          const nextSession: WebSessionData = {
            serverUrl: origin,
            token: nextToken,
            employee: currentSession?.employee || {
              employee_id: 'web',
              username: 'web',
              display_name: 'Zagi Web',
            },
            snapshot: { ...(currentSession?.snapshot || {}), ...(boot?.data || {}) },
          };
          persistSession(nextSession);
          startRealtime(nextSession);
          broadcastActiveWorkspace(nextSession);
          return { success: true, workspace: buildRemoteWorkspace(nextSession) };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Không kết nối được tới máy chủ Zagi' };
        }
      },
      disconnectRemote: async () => {
        stopRealtime();
        emitConnectionStatus({ connected: false, reason: 'user-disconnect' });
        return { success: true };
      },
      rememberPassword: async () => ({ success: true, saved: false }),
      hasSavedPassword: async () => ({ success: true, saved: false }),
      refreshSnapshot: async () => {
        if (!currentSession) return { success: false };
        const res = await fetch(`${currentSession.serverUrl}/api/sync/snapshot`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${currentSession.token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (data?.snapshot) {
          currentSession.snapshot = data.snapshot;
          persistSession(currentSession);
        }
        return { success: res.ok, snapshot: data?.snapshot };
      },
      disconnect: async () => {
        await webLogout();
        return { success: true };
      },
    }),

    employee: wrapNamespace('employee', {
      connect: async (params: { username: string; password: string; serverUrl?: string }) => webLogin(params),
      disconnect: async () => {
        await webLogout();
        return { success: true };
      },
      getStatus: async () => ({
        connected: Boolean(currentSession && socket?.connected),
        employee: currentSession?.employee || null,
      }),
    }),

    log: wrapNamespace('log', {
      append: () => {},
    }, { desktopOnly: true }),

    // Desktop-only features gracefully stubbed (Proxy fallback prevents TypeError on unstubbed methods)
    plugins: wrapNamespace('plugins', {
      list: async () => ({ success: true, plugins: [] }),
      store: async () => ({ success: true, apps: [] }),
      getThreadBotCommands: (params: { accountId: string; threadId: string; topicId?: string | number | null }) =>
        proxyAction('plugins:getThreadBotCommands', params),
      onChanged: () => () => {},
    }, { desktopOnly: true }),
    mcp: wrapNamespace('mcp', {
      status: async () => ({ success: true, running: false }),
      approvalsList: async () => ({ success: true, approvals: [] }),
      approvalsDecide: desktopNoop,
      on: () => () => {},
      onApproval: () => () => {},
    }, { desktopOnly: true }),
    license: wrapNamespace('license', {
      getStatus: async () => ({ success: true, valid: true, mode: 'employee' }),
    }, { desktopOnly: true }),
    updater: wrapNamespace('updater', {
      check: desktopNoop,
      onStatus: () => () => {},
    }, { desktopOnly: true }),
    lock: wrapNamespace('lock', {
      getStatus: async () => ({ locked: false, enabled: false }),
    }, { desktopOnly: true }),
  };

  return new Proxy(baseApi, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      const ns = createProxyNamespace(prop);
      target[prop] = ns;
      return ns;
    },
  });
}

/**
 * Call once at the very start of `src/ui/main.tsx` before React mounts.
 * Safe no-op inside Electron Desktop.
 */
export function initWebElectronBridgeIfNeeded(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as any).electronAPI) return false;

  (window as any).__ZAGI_WEB_MODE__ = true;
  (window as any).electronAPI = buildWebElectronApi();
  return true;
}
