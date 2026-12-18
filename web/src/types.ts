export interface AuthUser {
  id: string;
  name: string;
}

export interface EmbyStream {
  index: number;
  type: 'Video' | 'Audio' | 'Subtitle' | string;
  codec: string;
  profile?: string;
  bitDepth?: number;
  width?: number;
  height?: number;
  bitRate?: number;
  frameRate?: number;
  videoRange?: string;
  videoRangeType?: string;
  channels?: number;
  language?: string;
  title?: string;
  displayTitle?: string;
  isDefault?: boolean;
  isForced?: boolean;
  isExternal?: boolean;
  isTextSubtitleStream?: boolean;
  isGraphical?: boolean;
  vttUrl?: string | null;
}

export interface MediaSource {
  id: string;
  name: string;
  path: string;
  container: string;
  size?: number;
  bitrate?: number;
  runTimeTicks?: number;
  isStrm: boolean;
  protocol: string;
  defaultAudioStreamIndex?: number;
  defaultSubtitleStreamIndex?: number;
  videoStream: EmbyStream | null;
  audioStreams: EmbyStream[];
  subtitleStreams: EmbyStream[];
  directStreamUrl: string;
  hlsMasterBaseUrl: string;
}

export interface EmbyPerson {
  Id: string;
  Name: string;
  Role?: string;
  Type?: string;
  PrimaryImageTag?: string;
}

export interface EmbyItem {
  Id: string;
  Name: string;
  Type: string;
  SeriesId?: string;
  SeriesName?: string;
  SeriesPrimaryImageTag?: string;
  SeasonId?: string;
  SeasonName?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  ProductionYear?: number;
  CommunityRating?: number;
  OfficialRating?: string;
  Overview?: string;
  RunTimeTicks?: number;
  Genres?: string[];
  People?: EmbyPerson[];
  ImageTags?: Record<string, string>;
  BackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  ParentBackdropImageTags?: string[];
  ParentThumbItemId?: string;
  ParentThumbImageTag?: string;
  CollectionType?: string;
  UserData?: {
    PlaybackPositionTicks?: number;
    PlayedPercentage?: number;
    Played?: boolean;
  };
  MediaSources?: any[];
}

export interface LibraryLatestSection {
  libraryId: string;
  libraryName: string;
  collectionType?: string;
  items: EmbyItem[];
}

export type PlayerMode = 'direct' | 'remux' | '1080p8m' | '1080p4m' | '720p4m';

export interface CodecSupportStatus {
  id: string;
  label: string;
  category: 'video' | 'audio' | 'container';
  canPlayType: string;
  mediaCapabilitiesSupported: boolean | null;
  mediaCapabilitiesSmooth: boolean | null;
  mediaCapabilitiesPowerEfficient: boolean | null;
  supported: boolean;
  hardwareHint: 'hardware' | 'software' | 'unsupported';
}

export interface ClientProbeResult {
  probedAt: string;
  userAgent: string;
  browserName: string;
  chromiumVersion: string | null;
  platform: string;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  hardwareConcurrency: number;
  isSecureContext: boolean;
  apis: {
    mediaCapabilities: boolean;
    mediaSource: boolean;
    webCodecs: boolean;
    sharedArrayBuffer: boolean;
    wakeLock: boolean;
    fullscreen: boolean;
  };
  codecs: Record<string, CodecSupportStatus>;
}

export interface CompatibilityAssessment {
  compatible: boolean;
  level: 'direct' | 'audio_remux' | 'transcode';
  reasons: string[];
  warnings: string[];
  recommendedMode: PlayerMode;
}

export interface ServerDiagProbeResult {
  ok: boolean;
  timestamp: string;
  authenticated: boolean;
  clientIp: string;
  userAgent: string;
  emby: {
    ok: boolean;
    latencyMs?: number;
    serverName?: string;
    version?: string;
    error?: string;
  };
  strmService: {
    ok: boolean;
    skipped?: boolean;
    reason?: string;
    status?: number;
    latencyMs?: number;
    error?: string;
  };
  directStream: {
    ok: boolean;
    skipped?: boolean;
    reason?: string;
    sampleName?: string;
    resolve302Ms?: number;
    cdnStatus?: number;
    cdnHost?: string;
    rangeLatencyMs?: number;
    rangeBytes?: number;
    acceptRanges?: string;
    error?: string;
  } | null;
}

export type PreferredSourceType = 'strm' | 'local';
export type SubtitleLangPref = 'zh' | 'zh_en' | 'en' | 'ja' | 'default' | 'off';
export type AudioLangPref = 'default' | 'zh' | 'en' | 'ja' | 'ko';
export type DanmuSourceMode = 'server' | 'custom' | 'off';

export interface UserPreferences {
  preferredSourceType: PreferredSourceType;
  defaultSubtitleLang: SubtitleLangPref;
  defaultAudioLang: AudioLangPref;
  danmuSourceMode: DanmuSourceMode;
  customDanmuApiUrl: string;
  customDanmuApiToken: string;
  danmuEnabledByDefault: boolean;
}

export interface ServerDefaults {
  danmuConfigured: boolean;
}

export interface DanmuDisplaySettings {
  opacity: 0.5 | 0.75 | 0.9 | 1;
  fontSize: 'sm' | 'md' | 'lg';
  area: 0.25 | 0.5 | 1;
  speed: 'slow' | 'normal' | 'fast';
  density: 'low' | 'normal' | 'full';
}

export interface DanmuEpisode {
  episodeId: number;
  episodeTitle: string;
}

export interface DanmuAnime {
  animeId: number;
  animeTitle: string;
  type: string;
  episodes: DanmuEpisode[];
}

export interface DanmuComment {
  cid: number;
  time: number;
  mode: 1 | 4 | 5;
  color: string;
  text: string;
}

export interface DanmuMatchResult {
  configured?: boolean;
  reason?: string;
  matched: {
    animeId: number;
    animeTitle: string;
    episodeId: number;
    episodeTitle: string;
  } | null;
  animes: DanmuAnime[];
}
