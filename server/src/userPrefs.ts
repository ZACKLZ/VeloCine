import fs from 'node:fs';
import { config } from './config.js';

export type PreferredSourceType = 'strm' | 'local';
export type SubtitleLangPref = 'zh' | 'zh_en' | 'en' | 'ja' | 'default' | 'off';
export type AudioLangPref = 'default' | 'zh' | 'en' | 'ja' | 'ko';
export type SkipMarkerMode = 'auto' | 'prompt' | 'off';
export type DanmuSourceMode = 'server' | 'custom' | 'off';
export type DanmuDedupWindowSec = 5 | 10 | 20;

export interface UserPreferences {
  preferredSourceType: PreferredSourceType;
  defaultSubtitleLang: SubtitleLangPref;
  defaultAudioLang: AudioLangPref;
  defaultPlaybackRate: number;
  skipIntroMode: SkipMarkerMode;
  skipCreditsMode: SkipMarkerMode;
  danmuSourceMode: DanmuSourceMode;
  customDanmuApiUrl: string;
  customDanmuApiToken: string;
  danmuEnabledByDefault: boolean;
  danmuConvertToSimplified: boolean;
  danmuDedup: boolean;
  danmuDedupWindowSec: DanmuDedupWindowSec;
  danmuBlockKeywords: string;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  preferredSourceType: 'strm',
  defaultSubtitleLang: 'zh',
  defaultAudioLang: 'default',
  defaultPlaybackRate: 1,
  skipIntroMode: 'auto',
  skipCreditsMode: 'auto',
  danmuSourceMode: 'server',
  customDanmuApiUrl: '',
  customDanmuApiToken: '',
  danmuEnabledByDefault: true,
  danmuConvertToSimplified: true,
  danmuDedup: true,
  danmuDedupWindowSec: 10,
  danmuBlockKeywords: '',
};

const VALID_SOURCE_TYPES = new Set<PreferredSourceType>(['strm', 'local']);
const VALID_SUBTITLE_PREFS = new Set<SubtitleLangPref>(['zh', 'zh_en', 'en', 'ja', 'default', 'off']);
const VALID_AUDIO_PREFS = new Set<AudioLangPref>(['default', 'zh', 'en', 'ja', 'ko']);
const VALID_PLAYBACK_RATES = new Set<number>([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]);
const VALID_SKIP_MODES = new Set<SkipMarkerMode>(['auto', 'prompt', 'off']);
const VALID_DANMU_MODES = new Set<DanmuSourceMode>(['server', 'custom', 'off']);
const VALID_DEDUP_WINDOWS = new Set<DanmuDedupWindowSec>([5, 10, 20]);

let prefsStore: Record<string, UserPreferences> = {};

function sanitizeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

function normalizePrefs(raw: Partial<UserPreferences> | undefined): UserPreferences {
  const input = raw || {};
  const rawWindow = Number(input.danmuDedupWindowSec) as DanmuDedupWindowSec;
  return {
    preferredSourceType: VALID_SOURCE_TYPES.has(input.preferredSourceType as PreferredSourceType)
      ? (input.preferredSourceType as PreferredSourceType)
      : DEFAULT_USER_PREFERENCES.preferredSourceType,
    defaultSubtitleLang: VALID_SUBTITLE_PREFS.has(input.defaultSubtitleLang as SubtitleLangPref)
      ? (input.defaultSubtitleLang as SubtitleLangPref)
      : DEFAULT_USER_PREFERENCES.defaultSubtitleLang,
    defaultAudioLang: VALID_AUDIO_PREFS.has(input.defaultAudioLang as AudioLangPref)
      ? (input.defaultAudioLang as AudioLangPref)
      : DEFAULT_USER_PREFERENCES.defaultAudioLang,
    defaultPlaybackRate: VALID_PLAYBACK_RATES.has(Number(input.defaultPlaybackRate))
      ? Number(input.defaultPlaybackRate)
      : DEFAULT_USER_PREFERENCES.defaultPlaybackRate,
    skipIntroMode: VALID_SKIP_MODES.has(input.skipIntroMode as SkipMarkerMode)
      ? (input.skipIntroMode as SkipMarkerMode)
      : DEFAULT_USER_PREFERENCES.skipIntroMode,
    skipCreditsMode: VALID_SKIP_MODES.has(input.skipCreditsMode as SkipMarkerMode)
      ? (input.skipCreditsMode as SkipMarkerMode)
      : DEFAULT_USER_PREFERENCES.skipCreditsMode,
    danmuSourceMode: VALID_DANMU_MODES.has(input.danmuSourceMode as DanmuSourceMode)
      ? (input.danmuSourceMode as DanmuSourceMode)
      : DEFAULT_USER_PREFERENCES.danmuSourceMode,
    customDanmuApiUrl: sanitizeUrl(input.customDanmuApiUrl),
    customDanmuApiToken: typeof input.customDanmuApiToken === 'string' ? input.customDanmuApiToken.trim() : '',
    danmuEnabledByDefault:
      typeof input.danmuEnabledByDefault === 'boolean'
        ? input.danmuEnabledByDefault
        : DEFAULT_USER_PREFERENCES.danmuEnabledByDefault,
    danmuConvertToSimplified:
      typeof input.danmuConvertToSimplified === 'boolean'
        ? input.danmuConvertToSimplified
        : DEFAULT_USER_PREFERENCES.danmuConvertToSimplified,
    danmuDedup:
      typeof input.danmuDedup === 'boolean'
        ? input.danmuDedup
        : DEFAULT_USER_PREFERENCES.danmuDedup,
    danmuDedupWindowSec: VALID_DEDUP_WINDOWS.has(rawWindow)
      ? rawWindow
      : DEFAULT_USER_PREFERENCES.danmuDedupWindowSec,
    danmuBlockKeywords:
      typeof input.danmuBlockKeywords === 'string'
        ? input.danmuBlockKeywords.trim().slice(0, 500)
        : '',
  };
}

function loadPrefsFromDisk(): void {
  try {
    if (!fs.existsSync(config.userPrefsFile)) return;
    const raw = fs.readFileSync(config.userPrefsFile, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, Partial<UserPreferences>>;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const next: Record<string, UserPreferences> = {};
      for (const [userId, val] of Object.entries(parsed)) {
        if (userId) {
          next[userId] = normalizePrefs(val);
        }
      }
      prefsStore = next;
    }
  } catch {
    // Ignore corrupted preferences file on startup
  }
}

function savePrefsToDisk(): void {
  try {
    const tmp = `${config.userPrefsFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(prefsStore, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, config.userPrefsFile);
  } catch {
    // Best-effort persistence
  }
}

loadPrefsFromDisk();

export function getUserPreferences(embyUserId: string): UserPreferences {
  const existing = prefsStore[embyUserId];
  return existing ? { ...existing } : { ...DEFAULT_USER_PREFERENCES };
}

export function updateUserPreferences(
  embyUserId: string,
  patch: Partial<UserPreferences>
): UserPreferences {
  const current = getUserPreferences(embyUserId);
  const merged = normalizePrefs({
    ...current,
    ...patch,
  });
  prefsStore[embyUserId] = merged;
  savePrefsToDisk();
  return { ...merged };
}

export function getServerDefaults(): { danmuConfigured: boolean } {
  return {
    danmuConfigured: Boolean(config.danmuApiUrl),
  };
}
