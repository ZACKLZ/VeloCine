import { config } from './config.js';
import type { UserSession } from './session.js';

export interface NormalizedStream {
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
  deliveryMethod?: string;
}

export interface MediaMarkers {
  introStartSec?: number;
  introEndSec?: number;
  creditsStartSec?: number;
}

export interface NormalizedMediaSource {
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
  videoStream: NormalizedStream | null;
  audioStreams: NormalizedStream[];
  subtitleStreams: NormalizedStream[];
}

const GRAPHICAL_SUB_CODECS = new Set(['pgssub', 'pgs', 'dvdsub', 'dvbsub', 'vobsub', 'hdmv_pgs_subtitle']);

export function buildEmbyAuthHeader(deviceId: string, token?: string): string {
  const base = `MediaBrowser Client="${config.clientName}", Device="CarBrowser", DeviceId="${deviceId}", Version="${config.clientVersion}"`;
  return token ? `${base}, Token="${token}"` : base;
}

async function embyFetch(
  path: string,
  options: {
    method?: string;
    session?: UserSession;
    deviceId?: string;
    body?: unknown;
    timeoutMs?: number;
    accept?: string;
  } = {}
): Promise<Response> {
  const url = `${config.embyUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: options.accept || 'application/json',
    'X-Emby-Authorization': buildEmbyAuthHeader(
      options.session?.deviceId || options.deviceId || 'velocine-default',
      options.session?.embyToken
    ),
  };
  if (options.session?.embyToken) {
    headers['X-Emby-Token'] = options.session.embyToken;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  try {
    return await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function embyJson<T>(
  path: string,
  options: Parameters<typeof embyFetch>[1] = {}
): Promise<T> {
  const res = await embyFetch(path, options);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby API ${res.status} on ${path}: ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
  if (res.status === 204) {
    return {} as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export async function getPublicInfo(): Promise<{
  ServerName?: string;
  Version?: string;
  Id?: string;
}> {
  return embyJson('/emby/System/Info/Public', { timeoutMs: 5000 });
}

export async function authenticateByName(
  username: string,
  password: string,
  deviceId: string
): Promise<{
  User: { Id: string; Name: string; Policy?: Record<string, unknown> };
  AccessToken: string;
}> {
  return embyJson('/emby/Users/AuthenticateByName', {
    method: 'POST',
    deviceId,
    body: { Username: username, Pw: password },
    timeoutMs: 10000,
  });
}

export async function getViews(session: UserSession) {
  return embyJson<{ Items: any[] }>(`/emby/Users/${session.embyUserId}/Views`, { session });
}

export async function getResume(session: UserSession, limit = 12) {
  const qs = new URLSearchParams({
    Limit: String(limit),
    Recursive: 'true',
    Fields:
      'PrimaryImageAspectRatio,BasicSyncInfo,Overview,MediaSources,ProductionYear,CommunityRating,Genres,RunTimeTicks,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId',
    ImageTypeLimit: '1',
    EnableImageTypes: 'Primary,Backdrop,Thumb,Logo',
    MediaTypes: 'Video',
  });
  return embyJson<{ Items: any[] }>(`/emby/Users/${session.embyUserId}/Items/Resume?${qs}`, {
    session,
  });
}

export async function getNextUp(session: UserSession, limit = 12) {
  const qs = new URLSearchParams({
    UserId: session.embyUserId,
    Limit: String(limit),
    Fields:
      'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId',
    ImageTypeLimit: '1',
    EnableImageTypes: 'Primary,Backdrop,Thumb,Logo',
  });
  return embyJson<{ Items: any[] }>(`/emby/Shows/NextUp?${qs}`, { session });
}

export async function getLatest(session: UserSession, parentId?: string, limit = 16) {
  const qs = new URLSearchParams({
    Limit: String(limit),
    Fields:
      'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,Genres,RunTimeTicks,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId',
    ImageTypeLimit: '1',
    EnableImageTypes: 'Primary,Backdrop,Thumb,Logo',
    IncludeItemTypes: 'Movie,Series,Episode',
  });
  if (parentId) qs.set('ParentId', parentId);
  return embyJson<any[]>(`/emby/Users/${session.embyUserId}/Items/Latest?${qs}`, { session });
}

export async function getItems(
  session: UserSession,
  params: {
    parentId?: string;
    searchTerm?: string;
    includeItemTypes?: string;
    sortBy?: string;
    sortOrder?: string;
    startIndex?: number;
    limit?: number;
  }
) {
  const qs = new URLSearchParams({
    Recursive: 'true',
    Fields:
      'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,Genres,RunTimeTicks,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId',
    ImageTypeLimit: '1',
    EnableImageTypes: 'Primary,Backdrop,Thumb,Logo',
    SortBy: params.sortBy || 'DateCreated,SortName',
    SortOrder: params.sortOrder || 'Descending',
    StartIndex: String(params.startIndex ?? 0),
    Limit: String(params.limit ?? 36),
  });
  if (params.parentId) qs.set('ParentId', params.parentId);
  if (params.searchTerm) qs.set('SearchTerm', params.searchTerm);
  if (params.includeItemTypes) {
    qs.set('IncludeItemTypes', params.includeItemTypes);
  } else {
    qs.set('IncludeItemTypes', 'Movie,Series,Video');
  }
  return embyJson<{ Items: any[]; TotalRecordCount: number }>(
    `/emby/Users/${session.embyUserId}/Items?${qs}`,
    { session }
  );
}

export async function getItemDetail(session: UserSession, itemId: string) {
  return embyJson<any>(
    `/emby/Users/${session.embyUserId}/Items/${encodeURIComponent(itemId)}?Fields=Overview,Genres,People,MediaSources,RunTimeTicks,ProductionYear,CommunityRating,OfficialRating,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId`,
    { session }
  );
}

export async function getSeasons(session: UserSession, seriesId: string) {
  const qs = new URLSearchParams({
    UserId: session.embyUserId,
    Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview',
  });
  return embyJson<{ Items: any[] }>(`/emby/Shows/${encodeURIComponent(seriesId)}/Seasons?${qs}`, {
    session,
  });
}

export async function getEpisodes(session: UserSession, seriesId: string, seasonId?: string) {
  const qs = new URLSearchParams({
    UserId: session.embyUserId,
    Fields:
      'Overview,MediaSources,RunTimeTicks,PrimaryImageAspectRatio,ParentBackdropItemId,ParentThumbItemId,BackdropImageTags',
    EnableImageTypes: 'Primary,Backdrop,Thumb',
  });
  if (seasonId) qs.set('SeasonId', seasonId);
  return embyJson<{ Items: any[] }>(`/emby/Shows/${encodeURIComponent(seriesId)}/Episodes?${qs}`, {
    session,
  });
}

function roundSec(sec: number): number {
  return Math.round(sec * 10) / 10;
}

export function extractMediaMarkers(chapters: any[] | undefined): MediaMarkers | null {
  if (!Array.isArray(chapters) || chapters.length === 0) return null;

  let introStartSec: number | undefined;
  let introEndSec: number | undefined;
  let creditsStartSec: number | undefined;

  for (const ch of chapters) {
    const markerType = String(ch?.MarkerType || '').toLowerCase();
    const rawTicks = Number(ch?.StartPositionTicks);
    if (!Number.isFinite(rawTicks) || rawTicks < 0) continue;
    const sec = rawTicks / 10_000_000;

    if (markerType === 'introstart' && introStartSec === undefined) {
      introStartSec = sec;
    } else if (
      markerType === 'introend' &&
      introEndSec === undefined &&
      sec > (introStartSec ?? 0)
    ) {
      introEndSec = sec;
    }
  }

  if (introEndSec !== undefined && introStartSec === undefined && introEndSec > 3) {
    introStartSec = 0;
  }

  const validIntro =
    introStartSec !== undefined &&
    introEndSec !== undefined &&
    introEndSec > introStartSec + 2;

  const finalIntroStart = validIntro ? roundSec(introStartSec!) : undefined;
  const finalIntroEnd = validIntro ? roundSec(introEndSec!) : undefined;

  for (const ch of chapters) {
    const markerType = String(ch?.MarkerType || '').toLowerCase();
    const rawTicks = Number(ch?.StartPositionTicks);
    if (!Number.isFinite(rawTicks) || rawTicks < 0) continue;
    const sec = rawTicks / 10_000_000;

    if (
      markerType === 'creditsstart' &&
      creditsStartSec === undefined &&
      sec > (finalIntroEnd ?? 0) + 30
    ) {
      creditsStartSec = roundSec(sec);
    }
  }

  if (
    finalIntroStart === undefined &&
    finalIntroEnd === undefined &&
    creditsStartSec === undefined
  ) {
    return null;
  }

  return {
    introStartSec: finalIntroStart,
    introEndSec: finalIntroEnd,
    creditsStartSec,
  };
}

export async function getItemMarkers(
  session: UserSession,
  itemId: string
): Promise<MediaMarkers | null> {
  try {
    const data = await embyJson<{ Chapters?: any[] }>(
      `/emby/Users/${session.embyUserId}/Items/${encodeURIComponent(itemId)}?Fields=Chapters`,
      { session, timeoutMs: 5000 }
    );
    return extractMediaMarkers(data?.Chapters);
  } catch {
    return null;
  }
}

export function normalizeMediaSource(raw: any): NormalizedMediaSource {
  const rawPath = String(raw.Path || '');
  const isHttp = /^https?:\/\//i.test(rawPath);
  const streams: NormalizedStream[] = (raw.MediaStreams || []).map((s: any) => {
    const codec = String(s.Codec || '').toLowerCase();
    const isGraphical =
      s.Type === 'Subtitle' &&
      (GRAPHICAL_SUB_CODECS.has(codec) || s.IsTextSubtitleStream === false);
    return {
      index: s.Index,
      type: s.Type,
      codec,
      profile: s.Profile,
      bitDepth: s.BitDepth,
      width: s.Width,
      height: s.Height,
      bitRate: s.BitRate,
      frameRate: s.AverageFrameRate || s.RealFrameRate,
      videoRange: s.VideoRange,
      videoRangeType: s.VideoRangeType,
      channels: s.Channels,
      language: s.Language,
      title: s.Title,
      displayTitle: s.DisplayTitle || s.Title || `${s.Language || ''} ${codec.toUpperCase()}`.trim(),
      isDefault: Boolean(s.IsDefault),
      isForced: Boolean(s.IsForced),
      isExternal: Boolean(s.IsExternal),
      isTextSubtitleStream: s.IsTextSubtitleStream,
      isGraphical,
      deliveryMethod: s.DeliveryMethod,
    };
  });

  return {
    id: String(raw.Id || ''),
    name: String(raw.Name || ''),
    path: rawPath,
    container: String(raw.Container || '').toLowerCase(),
    size: raw.Size,
    bitrate: raw.Bitrate,
    runTimeTicks: raw.RunTimeTicks,
    isStrm: isHttp,
    protocol: String(raw.Protocol || (isHttp ? 'Http' : 'File')),
    defaultAudioStreamIndex: raw.DefaultAudioStreamIndex,
    defaultSubtitleStreamIndex: raw.DefaultSubtitleStreamIndex,
    videoStream: streams.find((s) => s.type === 'Video') || null,
    audioStreams: streams.filter((s) => s.type === 'Audio'),
    subtitleStreams: streams.filter((s) => s.type === 'Subtitle'),
  };
}

export async function getPlaybackInfo(session: UserSession, itemId: string) {
  const qs = new URLSearchParams({
    UserId: session.embyUserId,
    AutoOpenLiveStream: 'false',
    IsPlayback: 'false',
  });
  const data = await embyJson<{ MediaSources?: any[]; PlaySessionId?: string }>(
    `/emby/Items/${encodeURIComponent(itemId)}/PlaybackInfo?${qs}`,
    {
      method: 'POST',
      session,
      body: {
        DeviceProfile: {
          MaxStreamingBitrate: 140000000,
          DirectPlayProfiles: [{ Type: 'Video' }, { Type: 'Audio' }],
          SubtitleProfiles: [
            { Format: 'vtt', Method: 'External' },
            { Format: 'srt', Method: 'External' },
            { Format: 'ass', Method: 'External' },
            { Format: 'ssa', Method: 'External' },
          ],
        },
      },
      timeoutMs: 15000,
    }
  );
  const sources = (data.MediaSources || []).map(normalizeMediaSource);
  return {
    playSessionId: data.PlaySessionId || '',
    mediaSources: sources,
  };
}

export async function reportPlayback(
  session: UserSession,
  kind: 'start' | 'progress' | 'stop',
  payload: {
    itemId: string;
    mediaSourceId?: string;
    positionTicks: number;
    isPaused?: boolean;
    playMethod?: 'DirectPlay' | 'DirectStream' | 'Transcode';
    playSessionId?: string;
  }
) {
  const endpoint =
    kind === 'start'
      ? '/emby/Sessions/Playing'
      : kind === 'progress'
        ? '/emby/Sessions/Playing/Progress'
        : '/emby/Sessions/Playing/Stopped';

  return embyFetch(endpoint, {
    method: 'POST',
    session,
    body: {
      ItemId: payload.itemId,
      MediaSourceId: payload.mediaSourceId || undefined,
      PositionTicks: Math.max(0, Math.floor(payload.positionTicks)),
      IsPaused: Boolean(payload.isPaused),
      PlayMethod: payload.playMethod || 'DirectPlay',
      PlaySessionId: payload.playSessionId || 'velocine-session',
      CanSeek: true,
    },
    timeoutMs: 6000,
  });
}

export async function fetchEmbyImage(
  session: UserSession,
  itemId: string,
  imageType: string,
  query: { maxWidth?: string; maxHeight?: string; tag?: string; quality?: string }
): Promise<Response> {
  const qs = new URLSearchParams();
  if (query.maxWidth) qs.set('maxWidth', query.maxWidth);
  if (query.maxHeight) qs.set('maxHeight', query.maxHeight);
  if (query.tag) qs.set('tag', query.tag);
  qs.set('quality', query.quality || '85');
  const safeType = encodeURIComponent(imageType || 'Primary');
  return embyFetch(`/emby/Items/${encodeURIComponent(itemId)}/Images/${safeType}?${qs}`, {
    session,
    accept: 'image/webp,image/avif,image/*,*/*;q=0.8',
    timeoutMs: 7000,
  });
}

export async function findSampleStrmItem(session: UserSession): Promise<{
  itemId: string;
  name: string;
  strmUrl: string;
} | null> {
  const res = await getItems(session, {
    includeItemTypes: 'Movie,Episode',
    limit: 20,
    sortBy: 'DateCreated',
    sortOrder: 'Descending',
  });
  for (const item of res.Items || []) {
    try {
      const info = await getPlaybackInfo(session, item.Id);
      const src = info.mediaSources.find((s) => s.isStrm && s.path.startsWith('http'));
      if (src) {
        return { itemId: item.Id, name: item.Name || item.Id, strmUrl: src.path };
      }
    } catch {
      // continue scanning
    }
  }
  return null;
}
