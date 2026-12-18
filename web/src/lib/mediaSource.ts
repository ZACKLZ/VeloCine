import type {
  AudioLangPref,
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
};

export const DEFAULT_DANMU_DISPLAY: DanmuDisplaySettings = {
  opacity: 0.9,
  fontSize: 'md',
  area: 0.5,
  speed: 'normal',
  density: 'normal',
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

export function loadDanmuDisplaySettings(): DanmuDisplaySettings {
  try {
    const raw = localStorage.getItem(DANMU_DISPLAY_KEY);
    if (!raw) return { ...DEFAULT_DANMU_DISPLAY };
    const parsed = JSON.parse(raw) as Partial<DanmuDisplaySettings>;
    return {
      opacity: ([0.5, 0.75, 0.9, 1].includes(Number(parsed.opacity))
        ? parsed.opacity
        : DEFAULT_DANMU_DISPLAY.opacity) as DanmuDisplaySettings['opacity'],
      fontSize: (['sm', 'md', 'lg'].includes(String(parsed.fontSize))
        ? parsed.fontSize
        : DEFAULT_DANMU_DISPLAY.fontSize) as DanmuDisplaySettings['fontSize'],
      area: ([0.25, 0.5, 1].includes(Number(parsed.area))
        ? parsed.area
        : DEFAULT_DANMU_DISPLAY.area) as DanmuDisplaySettings['area'],
      speed: (['slow', 'normal', 'fast'].includes(String(parsed.speed))
        ? parsed.speed
        : DEFAULT_DANMU_DISPLAY.speed) as DanmuDisplaySettings['speed'],
      density: (['low', 'normal', 'full'].includes(String(parsed.density))
        ? parsed.density
        : DEFAULT_DANMU_DISPLAY.density) as DanmuDisplaySettings['density'],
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
