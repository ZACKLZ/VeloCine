import type {
  AudioLangPref,
  DanmuComment,
  DanmuDisplaySettings,
  EmbyStream,
  MediaSource,
  PreferredSourceType,
  SubtitleLangPref,
  UserPreferences,
} from '../types';

const PREFERRED_SOURCE_TYPE_KEY = 'velocine_preferred_source_type';
const DANMU_DISPLAY_KEY = 'velocine_danmu_display_v1';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  preferredSourceType: 'strm',
  defaultSubtitleLang: 'zh',
  defaultAudioLang: 'default',
  danmuSourceMode: 'server',
  customDanmuApiUrl: '',
  customDanmuApiToken: '',
  danmuEnabledByDefault: true,
  danmuConvertToSimplified: true,
  danmuDedup: true,
  danmuDedupWindowSec: 10,
  danmuBlockKeywords: '',
};

export const DEFAULT_DANMU_DISPLAY: DanmuDisplaySettings = {
  rollingLines: 6,
  topLines: 2,
  bottomLines: 0,
  area: 0.5,
  durationSec: 8.5,
  syncPlaybackRate: true,
  fontSizePx: 24,
  opacity: 0.85,
  strokeWidth: 3,
  density: 'normal',
  showMergeCount: true,
};

export function getPreferredSourceType(): PreferredSourceType {
  try {
    const val = localStorage.getItem(PREFERRED_SOURCE_TYPE_KEY);
    if (val === 'local' || val === 'strm') return val;
  } catch {
    // ignore storage error
  }
  return 'strm';
}

export function setPreferredSourceType(type: PreferredSourceType): void {
  try {
    localStorage.setItem(PREFERRED_SOURCE_TYPE_KEY, type);
  } catch {
    // ignore storage error
  }
}

export function pickDefaultMediaSource(
  sources: MediaSource[],
  preferredId?: string,
  fallbackPrefType?: PreferredSourceType
): MediaSource | null {
  if (!sources || sources.length === 0) return null;

  if (preferredId) {
    const exact = sources.find((s) => s.id === preferredId);
    if (exact) return exact;
  }

  const prefType = fallbackPrefType || getPreferredSourceType();
  const preferred =
    prefType === 'strm'
      ? sources.find((s) => s.isStrm)
      : sources.find((s) => !s.isStrm);

  return preferred || sources[0];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export function formatMediaSourceMeta(src: MediaSource): {
  sourceTypeLabel: 'STRM 直链' | 'NAS 本地';
  resolutionLabel: string;
  sizeLabel: string;
  summaryLine: string;
  audioSummary: string;
} {
  const sourceTypeLabel = src.isStrm ? 'STRM 直链' : 'NAS 本地';
  const w = src.videoStream?.width || 0;
  const h = src.videoStream?.height || 0;

  let resolutionLabel = '';
  if (h >= 2000 || w >= 3600) {
    resolutionLabel = '4K';
  } else if (h >= 1000 || w >= 1800) {
    resolutionLabel = '1080P';
  } else if (h >= 680 || w >= 1200) {
    resolutionLabel = '720P';
  } else if (w > 0 && h > 0) {
    resolutionLabel = `${w}×${h}`;
  }

  const videoCodec = src.videoStream?.codec ? src.videoStream.codec.toUpperCase() : '';
  const bitDepth = src.videoStream?.bitDepth ? `${src.videoStream.bitDepth}bit` : '';
  const codecPart = [videoCodec, bitDepth].filter(Boolean).join(' ');
  const containerLabel = src.container ? src.container.toUpperCase() : '';
  const sizeLabel = formatFileSize(src.size);

  const summaryLine = [resolutionLabel, codecPart, containerLabel, sizeLabel]
    .filter(Boolean)
    .join(' · ');

  const defaultAudio =
    src.audioStreams.find((a) => a.index === src.defaultAudioStreamIndex) ||
    src.audioStreams.find((a) => a.isDefault) ||
    src.audioStreams[0];

  let audioSummary = '';
  if (defaultAudio) {
    const ac = (defaultAudio.codec || '').toUpperCase();
    const ch = defaultAudio.channels;
    const chText = ch === 6 ? '5.1' : ch === 8 ? '7.1' : ch ? `${ch}ch` : '';
    audioSummary = [ac, chText].filter(Boolean).join(' ');
  }

  return {
    sourceTypeLabel,
    resolutionLabel,
    sizeLabel,
    summaryLine,
    audioSummary,
  };
}

function streamText(s: EmbyStream): string {
  return `${s.language || ''} ${s.displayTitle || ''} ${s.title || ''}`.toLowerCase();
}

function isChineseStream(s: EmbyStream): boolean {
  return /^(chi|zho|zh|chs|cht|cmn)/i.test(s.language || '') || /中|简|繁|国语|粤语|chs|cht|chi|zh/.test(streamText(s));
}

function isBilingualStream(s: EmbyStream): boolean {
  return /双语|中英|特效|简英|繁英|bilingual|chs.*eng|eng.*chs/i.test(streamText(s));
}

function isEnglishStream(s: EmbyStream): boolean {
  return /^(eng|en)/i.test(s.language || '') || /\benglish\b|英语|英文/.test(streamText(s));
}

function isJapaneseStream(s: EmbyStream): boolean {
  return /^(jpn|ja)/i.test(s.language || '') || /日语|日文|japanese|\bjpn\b/.test(streamText(s));
}

function isKoreanStream(s: EmbyStream): boolean {
  return /^(kor|ko)/i.test(s.language || '') || /韩语|韩文|korean|\bkor\b/.test(streamText(s));
}

export function pickPreferredSubtitle(
  subs: EmbyStream[],
  pref: SubtitleLangPref = 'zh',
  embyDefaultIdx?: number
): number | null {
  if (pref === 'off') return null;
  const textSubs = subs.filter((s) => !s.isGraphical);
  if (textSubs.length === 0) return null;

  const fallback =
    textSubs.find((s) => s.index === embyDefaultIdx) ||
    textSubs.find((s) => s.isDefault) ||
    textSubs[0];

  if (pref === 'default') return fallback.index;
  if (pref === 'zh_en') {
    const bi = textSubs.find(isBilingualStream);
    if (bi) return bi.index;
    const zh = textSubs.find(isChineseStream);
    return (zh || fallback).index;
  }
  if (pref === 'zh') {
    const zh = textSubs.find(isChineseStream);
    return (zh || fallback).index;
  }
  if (pref === 'en') {
    const en = textSubs.find(isEnglishStream);
    return (en || fallback).index;
  }
  if (pref === 'ja') {
    const ja = textSubs.find(isJapaneseStream);
    return (ja || fallback).index;
  }
  return fallback.index;
}

export function isBrowserCompatibleAudioCodec(codec?: string): boolean {
  const c = (codec || '').toLowerCase();
  return c === 'aac' || c === 'mp4a' || c === 'mp3' || c === 'opus' || c === 'flac' || c === 'vorbis';
}

export function pickCompatibleAudioForRemux(
  audioStreams: EmbyStream[],
  currentAudioIdx: number | undefined,
  pref: AudioLangPref = 'default'
): number | undefined {
  if (!audioStreams || audioStreams.length === 0) return currentAudioIdx;

  const current = audioStreams.find((a) => a.index === currentAudioIdx);
  if (current && isBrowserCompatibleAudioCodec(current.codec)) {
    return current.index;
  }

  const compatible = audioStreams.filter((a) => isBrowserCompatibleAudioCodec(a.codec));
  if (compatible.length === 0) {
    return currentAudioIdx;
  }

  // Prefer matching language of current track first
  const curLang = (current?.language || '').toLowerCase();
  if (curLang) {
    const sameLang = compatible.find((a) => (a.language || '').toLowerCase() === curLang);
    if (sameLang) return sameLang.index;
  }

  return pickPreferredAudio(compatible, compatible[0].index, pref) ?? compatible[0].index;
}

export function pickPreferredAudio(
  audioStreams: EmbyStream[],
  embyDefaultIdx: number | undefined,
  pref: AudioLangPref = 'default'
): number | undefined {
  if (!audioStreams || audioStreams.length === 0) return undefined;
  const fallback =
    audioStreams.find((a) => a.index === embyDefaultIdx) ||
    audioStreams.find((a) => a.isDefault) ||
    audioStreams[0];

  if (pref === 'default') return fallback.index;
  if (pref === 'zh') return (audioStreams.find(isChineseStream) || fallback).index;
  if (pref === 'en') return (audioStreams.find(isEnglishStream) || fallback).index;
  if (pref === 'ja') return (audioStreams.find(isJapaneseStream) || fallback).index;
  if (pref === 'ko') return (audioStreams.find(isKoreanStream) || fallback).index;
  return fallback.index;
}

function pickNearest<T extends number>(val: unknown, allowed: readonly T[], fallback: T): T {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  if (allowed.includes(num as T)) return num as T;
  let best = fallback;
  let minDiff = Infinity;
  for (const a of allowed) {
    const diff = Math.abs(a - num);
    if (diff < minDiff) {
      minDiff = diff;
      best = a;
    }
  }
  return best;
}

export function loadDanmuDisplaySettings(): DanmuDisplaySettings {
  try {
    const raw = localStorage.getItem(DANMU_DISPLAY_KEY);
    if (!raw) return { ...DEFAULT_DANMU_DISPLAY };
    const parsed = JSON.parse(raw) as Record<string, unknown>;

    // Migrate v1 fontSize ('sm'|'md'|'lg') / speed ('slow'|'normal'|'fast') if present
    let migratedFontSize = parsed.fontSizePx;
    if (migratedFontSize === undefined && typeof parsed.fontSize === 'string') {
      migratedFontSize = parsed.fontSize === 'sm' ? 20 : parsed.fontSize === 'lg' ? 28 : 24;
    }
    let migratedDuration = parsed.durationSec;
    if (migratedDuration === undefined && typeof parsed.speed === 'string') {
      migratedDuration = parsed.speed === 'slow' ? 10.5 : parsed.speed === 'fast' ? 6.5 : 8.5;
    }

    return {
      rollingLines: pickNearest(
        parsed.rollingLines,
        [0, 2, 4, 6, 8, 10, 99] as const,
        DEFAULT_DANMU_DISPLAY.rollingLines
      ),
      topLines: pickNearest(
        parsed.topLines,
        [0, 1, 2, 3, 4] as const,
        DEFAULT_DANMU_DISPLAY.topLines
      ),
      bottomLines: pickNearest(
        parsed.bottomLines,
        [0, 1, 2, 3] as const,
        DEFAULT_DANMU_DISPLAY.bottomLines
      ),
      area: pickNearest(parsed.area, [0.25, 0.5, 0.75, 1] as const, DEFAULT_DANMU_DISPLAY.area),
      durationSec: pickNearest(
        migratedDuration,
        [13, 10.5, 8.5, 6.5, 4.5] as const,
        DEFAULT_DANMU_DISPLAY.durationSec
      ),
      syncPlaybackRate:
        typeof parsed.syncPlaybackRate === 'boolean'
          ? parsed.syncPlaybackRate
          : DEFAULT_DANMU_DISPLAY.syncPlaybackRate,
      fontSizePx: pickNearest(
        migratedFontSize,
        [16, 20, 24, 28, 32] as const,
        DEFAULT_DANMU_DISPLAY.fontSizePx
      ),
      opacity: pickNearest(
        parsed.opacity,
        [0.3, 0.5, 0.7, 0.85, 1] as const,
        DEFAULT_DANMU_DISPLAY.opacity
      ),
      strokeWidth: pickNearest(
        parsed.strokeWidth,
        [0, 1.5, 3, 4.5] as const,
        DEFAULT_DANMU_DISPLAY.strokeWidth
      ),
      density: (['low', 'normal', 'full'].includes(String(parsed.density))
        ? parsed.density
        : DEFAULT_DANMU_DISPLAY.density) as DanmuDisplaySettings['density'],
      showMergeCount:
        typeof parsed.showMergeCount === 'boolean'
          ? parsed.showMergeCount
          : DEFAULT_DANMU_DISPLAY.showMergeCount,
    };
  } catch {
    return { ...DEFAULT_DANMU_DISPLAY };
  }
}

export function saveDanmuDisplaySettings(next: DanmuDisplaySettings): void {
  try {
    localStorage.setItem(DANMU_DISPLAY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage error
  }
}

function normalizeDanmuTextForDedup(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '')
    .replace(/[!！?？~～.。,，]+$/g, '');
}

export function processDanmuComments(
  comments: DanmuComment[],
  options: {
    dedup: boolean;
    dedupWindowSec: number;
    blockKeywords: string;
  }
): DanmuComment[] {
  if (!comments || comments.length === 0) return [];

  const blocked = options.blockKeywords
    .split(/[,，\n]/)
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  const filtered =
    blocked.length === 0
      ? comments
      : comments.filter((c) => {
          const lower = c.text.toLowerCase();
          return !blocked.some((kw) => lower.includes(kw));
        });

  if (!options.dedup) {
    return filtered;
  }

  const windowSec = Math.max(1, options.dedupWindowSec || 10);
  const lastSeenMap = new Map<string, { index: number; time: number }>();
  const result: DanmuComment[] = [];

  for (const item of filtered) {
    const norm = normalizeDanmuTextForDedup(item.text) || item.text.trim();
    const key = `${item.mode}::${norm}`;
    const prev = lastSeenMap.get(key);

    if (prev && item.time - prev.time <= windowSec) {
      const target = result[prev.index];
      target.repeatCount = (target.repeatCount || 1) + 1;
      continue;
    }

    const nextIdx = result.length;
    result.push({ ...item, repeatCount: 1 });
    lastSeenMap.set(key, { index: nextIdx, time: item.time });
  }

  return result;
}
