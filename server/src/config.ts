import path from 'node:path';
import fs from 'node:fs';

function loadDotEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

loadDotEnvIfPresent();

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

const resolvedDataDir = path.resolve(
  process.env.DATA_DIR || path.resolve(process.cwd(), 'data')
);

export const config = {
  embyUrl: stripTrailingSlash(process.env.EMBY_URL || ''),
  allowPrivateEmbyServers: /^(1|true|yes)$/i.test(process.env.ALLOW_PRIVATE_EMBY_SERVERS || ''),
  strmBaseUrl: stripTrailingSlash(process.env.STRM_BASE_URL || ''),
  danmuApiUrl: stripTrailingSlash(process.env.DANMU_API_URL || ''),
  danmuApiToken: (process.env.DANMU_API_TOKEN || '').trim(),
  port: Number(process.env.PORT || 18200),
  host: process.env.HOST || '0.0.0.0',
  dataDir: resolvedDataDir,
  subtitlesCacheDir: path.join(resolvedDataDir, 'subtitles-cache'),
  danmuCacheDir: path.join(resolvedDataDir, 'danmu-cache'),
  sessionsFile: path.join(resolvedDataDir, 'sessions.json'),
  userPrefsFile: path.join(resolvedDataDir, 'user-prefs.json'),
  cookieName: 'velocine_sid',
  clientName: 'VeloCine',
  clientVersion: '1.0.0',
};

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.subtitlesCacheDir, { recursive: true });
fs.mkdirSync(config.danmuCacheDir, { recursive: true });
