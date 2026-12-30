/**
 * pluginCatalog: types and pure helpers for the app store (catalog of Zagi apps hosted on GitHub).
 * Shared by main (PluginStore) and the renderer. No Node / Electron imports.
 */

export interface PluginCatalogEntry {
    /** Manifest id of the app (reverse-DNS). */
    id: string;
    name: string;
    /** 'owner/repo' on GitHub; the app zip comes from the latest release. */
    repo: string;
    summary: string;
    author?: string;
    category?: string;
    /** https URL on raw.githubusercontent.com or github.com/<o>/<r>/raw/... */
    icon?: string;
    homepage?: string;
    featured?: boolean;
    minZagiVersion?: string;
    i18n?: Record<string, { name?: string; summary?: string }>;
}

export interface PluginCatalog {
    version: 1;
    apps: PluginCatalogEntry[];
}

export const DEFAULT_CATALOG_URL = 'https://raw.githubusercontent.com/trithucnen-max/zagi-apps/main/catalog.json';
export const LOCAL_AI_PLUGIN_ID = 'io.github.trithucnen-max.aitrenmay';

/** Used when the remote list cannot be read, and merged under it (remote wins by id). Display strings are wrapped in tr() where drawn. */
export const BUNDLED_CATALOG: PluginCatalogEntry[] = [
    {
        id: LOCAL_AI_PLUGIN_ID,
        name: 'Trợ lý AI trên máy',
        repo: 'trithucnen-max/local-ai-zagi-app',
        summary: 'Dùng ChatGPT, Claude Code hoặc Google Antigravity bạn đã có làm trợ lý AI cho Zagi, không cần API key.',
        author: 'Zagi Community',
        category: 'ai',
        featured: true,
        i18n: {
            en: { name: 'On-device AI assistant', summary: "Use the ChatGPT, Claude Code or Google Antigravity you already have as Zagi's AI assistant, no API key needed." },
            'zh-CN': { name: '本机 AI 助手', summary: '把你已有的 ChatGPT、Claude Code 或 Google Antigravity 用作 Zagi 的 AI 助手，无需 API 密钥。' },
        },
    },
    {
        id: 'io.github.trithucnen-max.call-transcriber',
        name: 'Zagi Call Transcriber (tinyasr)',
        repo: 'trithucnen-max/zagi-call-transcriber',
        summary: 'Chép lời ghi âm cuộc gọi & tin nhắn thoại cục bộ (0 token) bằng tinyasr, tổng hợp AI, lưu CRM, tạo Task ERP có hạn xử lý và node Workflow.',
        author: 'Zagi Community',
        category: 'ai',
        featured: true,
        i18n: {
            en: { name: 'Zagi Call Transcriber (tinyasr)', summary: 'Transcribe call recordings & voice notes locally (0 tokens) with tinyasr, AI summary, CRM notes, ERP tasks with due dates, and a Workflow node.' },
            'zh-CN': { name: 'Zagi Call Transcriber (tinyasr)', summary: '使用 tinyasr 本地转录通话录音和语音消息（零 token），支持 AI 总结、CRM 备注、带截止日期的 ERP 任务及工作流节点。' },
        },
    },
    {
        id: 'io.github.trithucnen-max.fintrack',
        name: 'FinTrack',
        repo: 'trithucnen-max/fintrack-zagi-app',
        summary: 'Theo dõi thu chi và đối soát giao dịch ngay trong Zagi.',
        author: 'Zagi Community',
        category: 'finance',
        i18n: {
            en: { name: 'FinTrack', summary: 'Track income and expenses and reconcile transactions right inside Zagi.' },
            'zh-CN': { name: 'FinTrack', summary: '在 Zagi 中直接记录收支并核对交易。' },
        },
    },
];

const ID_RE = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

function str(v: unknown, max: number): string | undefined {
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    return t ? t.slice(0, max) : undefined;
}

function httpsUrl(v: unknown): string | undefined {
    const s = str(v, 500);
    if (!s) return undefined;
    try {
        const u = new URL(s);
        return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : undefined;
    } catch {
        return undefined;
    }
}

function iconUrl(v: unknown): string | undefined {
    const s = httpsUrl(v);
    if (!s) return undefined;
    const u = new URL(s);
    if (u.hostname === 'raw.githubusercontent.com') return s;
    if (u.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/raw\//.test(u.pathname)) return s;
    return undefined;
}

export function validateEntry(raw: any): PluginCatalogEntry | null {
    if (!raw || typeof raw !== 'object') return null;
    const id = str(raw.id, 100);
    const repo = str(raw.repo, 140);
    const name = str(raw.name, 80);
    if (!id || !ID_RE.test(id) || !repo || !REPO_RE.test(repo) || !name) return null;
    const entry: PluginCatalogEntry = { id, name, repo, summary: str(raw.summary, 300) || '' };
    const author = str(raw.author, 80);
    if (author) entry.author = author;
    const category = str(raw.category, 40);
    if (category) entry.category = category;
    const icon = iconUrl(raw.icon);
    if (icon) entry.icon = icon;
    const homepage = httpsUrl(raw.homepage);
    if (homepage) entry.homepage = homepage;
    if (raw.featured === true) entry.featured = true;
    const min = str(raw.minZagiVersion, 40);
    if (min && /^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/.test(min)) entry.minZagiVersion = min;
    if (raw.i18n && typeof raw.i18n === 'object') {
        const out: Record<string, { name?: string; summary?: string }> = {};
        for (const [lang, v] of Object.entries(raw.i18n as Record<string, any>).slice(0, 20)) {
            if (!LANG_RE.test(lang) || !v || typeof v !== 'object') continue;
            const n = str(v.name, 80);
            const s = str(v.summary, 300);
            if (n || s) out[lang] = { ...(n ? { name: n } : {}), ...(s ? { summary: s } : {}) };
        }
        if (Object.keys(out).length) entry.i18n = out;
    }
    return entry;
}

/** Keeps only the valid entries (first wins on duplicate ids). */
export function validateCatalog(json: unknown): PluginCatalogEntry[] {
    const apps = (json as any)?.apps;
    if (!json || typeof json !== 'object' || (json as any).version !== 1 || !Array.isArray(apps)) return [];
    const seen = new Set<string>();
    const out: PluginCatalogEntry[] = [];
    for (const raw of apps.slice(0, 200)) {
        const e = validateEntry(raw);
        if (!e || seen.has(e.id)) continue;
        seen.add(e.id);
        out.push(e);
    }
    return out;
}

/** Remote entries win by id; bundled entries not in the remote list stay (after the remote ones). */
export function mergeCatalog(remote: PluginCatalogEntry[]): PluginCatalogEntry[] {
    const ids = new Set(remote.map(e => e.id));
    return [...remote, ...BUNDLED_CATALOG.filter(e => !ids.has(e.id))];
}

/** Accepts 'owner/repo', 'github.com/owner/repo', 'https://github.com/owner/repo(.git)(/...)'. */
export function parseGithubRepo(input: string): { owner: string; repo: string } | null {
    let s = String(input ?? '').trim();
    if (!s) return null;
    s = s.replace(/^https:\/\//i, '').replace(/^www\./i, '');
    if (/^[a-z]+:\/\//i.test(s)) return null;
    if (/^github\.com\//i.test(s)) s = s.slice('github.com/'.length);
    else if (/^[^/]*\./.test(s.split('/')[0]) && s.includes('/')) return null; // another host
    const parts = s.split(/[?#]/)[0].split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!REPO_RE.test(`${owner}/${repo}`) || repo === '.' || repo === '..') return null;
    return { owner, repo };
}
