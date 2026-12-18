import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from './config.js';

export interface UserSession {
  sid: string;
  embyUserId: string;
  embyUsername: string;
  embyToken: string;
  deviceId: string;
  createdAt: number;
  lastActiveAt: number;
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
}): UserSession {
  const sid = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  const session: UserSession = {
    sid,
    embyUserId: params.embyUserId,
    embyUsername: params.embyUsername,
    embyToken: params.embyToken,
    deviceId: params.deviceId,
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
