import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from './config.js';

export interface UserSession {
  sid: string;
  embyUserId: string;
  embyUsername: string;
  embyToken: string;
  deviceId: string;
  embyUrl?: string;
  embyServerName?: string;
  isCustomServer?: boolean;
  createdAt: number;
  lastActiveAt: number;
}

export function getSessionEmbyUrl(session?: UserSession | null): string {
  const raw = session?.embyUrl?.trim();
  const base = (raw || config.embyUrl).replace(/\/+$/, '');
  return base;
}

export function getSessionPrefKey(session: UserSession): string {
  if (!session.isCustomServer || !session.embyUrl) {
    return session.embyUserId;
  }
  const serverHash = crypto
    .createHash('sha256')
    .update(getSessionEmbyUrl(session).toLowerCase())
    .digest('hex')
    .slice(0, 10);
  return `srv_${serverHash}:${session.embyUserId}`;
}

export function normalizeAndValidateCustomEmbyUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入 Emby 服务器地址' };
  }
  let withScheme = trimmed;
  if (!/^https?:\/\//i.test(withScheme)) {
    withScheme = `http://${withScheme}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: '服务器地址格式不正确（示例：https://emby.example.com:8920）' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '仅支持 http:// 或 https:// 协议' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '服务器地址中不要包含用户名或密码' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopbackOrMeta =
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.endsWith('.internal');
  if (isLoopbackOrMeta) {
    return { ok: false, error: '不允许连接本机回环或内部保留地址' };
  }
  const isPrivateIp =
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local');
  if (isPrivateIp && !config.allowPrivateEmbyServers) {
    return { ok: false, error: '不允许连接内网地址（如需开启请在服务端配置 ALLOW_PRIVATE_EMBY_SERVERS=true）' };
  }
  // Clean accidental trailing /web or /web/index.html pasted from browser
  let pathname = parsed.pathname.replace(/\/+$/, '');
  pathname = pathname.replace(/\/web(\/index\.html)?$/i, '');
  const normalized = `${parsed.origin}${pathname}`.replace(/\/+$/, '');
  return { ok: true, url: normalized };
}

const sessions = new Map<string, UserSession>();

function loadSessionsFromDisk(): void {
  try {
    if (!fs.existsSync(config.sessionsFile)) return;
    const raw = fs.readFileSync(config.sessionsFile, 'utf-8');
    const parsed = JSON.parse(raw) as UserSession[];
    if (Array.isArray(parsed)) {
      const now = Date.now();
      const maxAgeMs = 30 * 24 * 3600 * 1000;
      for (const item of parsed) {
        if (item?.sid && item.embyToken && now - (item.lastActiveAt || item.createdAt || 0) < maxAgeMs) {
          sessions.set(item.sid, item);
        }
      }
    }
  } catch {
    // Ignore corrupted session file on startup
  }
}

function saveSessionsToDisk(): void {
  try {
    const data = JSON.stringify(Array.from(sessions.values()), null, 2);
    const tmp = `${config.sessionsFile}.tmp`;
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, config.sessionsFile);
  } catch {
    // Best-effort persistence
  }
}

loadSessionsFromDisk();

export function createSession(params: {
  embyUserId: string;
  embyUsername: string;
  embyToken: string;
  deviceId: string;
  embyUrl?: string;
  embyServerName?: string;
  isCustomServer?: boolean;
}): UserSession {
  const sid = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  const session: UserSession = {
    sid,
    embyUserId: params.embyUserId,
    embyUsername: params.embyUsername,
    embyToken: params.embyToken,
    deviceId: params.deviceId,
    ...(params.embyUrl ? { embyUrl: params.embyUrl.replace(/\/+$/, '') } : {}),
    ...(params.embyServerName ? { embyServerName: params.embyServerName } : {}),
    ...(params.isCustomServer ? { isCustomServer: true } : {}),
    createdAt: now,
    lastActiveAt: now,
  };
  sessions.set(sid, session);
  saveSessionsToDisk();
  return session;
}

export function getSession(sid: string | undefined): UserSession | null {
  if (!sid) return null;
  const session = sessions.get(sid);
  if (!session) return null;
  const now = Date.now();
  if (now - session.lastActiveAt > 3600_000) {
    session.lastActiveAt = now;
    saveSessionsToDisk();
  }
  return session;
}

export function deleteSession(sid: string | undefined): void {
  if (!sid) return;
  if (sessions.delete(sid)) {
    saveSessionsToDisk();
  }
}
