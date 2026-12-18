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
