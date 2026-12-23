import { config } from './config.js';
import { getSessionEmbyUrl, type UserSession } from './session.js';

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
  const base = `MediaBrowser Client="${config.clientName}", Device="WebBrowser", DeviceId="${deviceId}", Version="${config.clientVersion}"`;
  return token ? `${base}, Token="${token}"` : base;
}

async function embyFetch(
  path: string,
  options: {
    method?: string;
    session?: UserSession;
    baseUrl?: string;
    deviceId?: string;
    body?: unknown;
    rawBody?: string | Uint8Array;
    contentType?: string;
    timeoutMs?: number;
    accept?: string;
  } = {}
): Promise<Response> {
  const baseUrl = (options.baseUrl || getSessionEmbyUrl(options.session)).replace(/\/+$/, '');
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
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
  let bodyPayload: BodyInit | undefined;
  if (options.rawBody !== undefined) {
    bodyPayload = options.rawBody as BodyInit;
    if (options.contentType) headers['Content-Type'] = options.contentType;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = options.contentType || 'application/json';
    bodyPayload = JSON.stringify(options.body);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  try {
    return await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: bodyPayload,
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

export async function getPublicInfo(baseUrl?: string): Promise<{
  ServerName?: string;
  Version?: string;
  Id?: string;
}> {
  return embyJson('/emby/System/Info/Public', { baseUrl, timeoutMs: 5000 });
}

export async function authenticateByName(
  username: string,
  password: string,
  deviceId: string,
  baseUrl?: string
): Promise<{
  User: { Id: string; Name: string; Policy?: Record<string, unknown> };
  AccessToken: string;
}> {
  return embyJson('/emby/Users/AuthenticateByName', {
    method: 'POST',
    baseUrl,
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
    `/emby/Users/${session.embyUserId}/Items/${encodeURIComponent(itemId)}?Fields=Overview,Genres,People,MediaSources,RunTimeTicks,ProductionYear,CommunityRating,OfficialRating,BackdropImageTags,ParentBackdropItemId,ParentThumbItemId,OriginalTitle,SortName,PremiereDate,Taglines,Studios,Tags,ProviderIds,LockedFields,LockData,Path,ExternalUrls,DateCreated`,
    { session }
  );
}

export async function getUserProfile(session: UserSession): Promise<{
  id: string;
  name: string;
  isAdmin: boolean;
  canDelete: boolean;
}> {
  const user = await embyJson<{
    Id: string;
    Name: string;
    Policy?: { IsAdministrator?: boolean; EnableContentDeletion?: boolean };
  }>(`/emby/Users/${encodeURIComponent(session.embyUserId)}`, { session, timeoutMs: 6000 });
  const isAdmin = Boolean(user.Policy?.IsAdministrator);
  const canDelete = isAdmin || Boolean(user.Policy?.EnableContentDeletion);
  return {
    id: user.Id,
    name: user.Name,
    isAdmin,
    canDelete,
  };
}

export async function setItemPlayed(
  session: UserSession,
  itemId: string,
  played: boolean
): Promise<any> {
  return embyJson<any>(
    `/emby/Users/${encodeURIComponent(session.embyUserId)}/PlayedItems/${encodeURIComponent(itemId)}`,
    { method: played ? 'POST' : 'DELETE', session, timeoutMs: 8000 }
  );
}

export async function setItemFavorite(
  session: UserSession,
  itemId: string,
  favorite: boolean
): Promise<any> {
  return embyJson<any>(
    `/emby/Users/${encodeURIComponent(session.embyUserId)}/FavoriteItems/${encodeURIComponent(itemId)}`,
    { method: favorite ? 'POST' : 'DELETE', session, timeoutMs: 8000 }
  );
}

export async function deleteEmbyItem(session: UserSession, itemId: string): Promise<void> {
  const res = await embyFetch(`/emby/Items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
    session,
    timeoutMs: 15000,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby delete failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

export interface EditableMetadataPatch {
  Name?: string;
  OriginalTitle?: string;
  SortName?: string;
  ProductionYear?: number | null;
  PremiereDate?: string | null;
  CommunityRating?: number | null;
  OfficialRating?: string;
  Overview?: string;
  Genres?: string[];
  Tags?: string[];
  Taglines?: string[];
  ProviderIds?: Record<string, string>;
  LockData?: boolean;
  LockedFields?: string[];
}

export async function updateEmbyItemMetadata(
  session: UserSession,
  itemId: string,
  patch: EditableMetadataPatch
): Promise<void> {
  // Always read the full Emby item first so POST /emby/Items/{id} preserves untouched fields
  const existing = await embyJson<Record<string, any>>(
    `/emby/Users/${encodeURIComponent(session.embyUserId)}/Items/${encodeURIComponent(itemId)}`,
    { session, timeoutMs: 10000 }
  );

  const merged: Record<string, any> = { ...existing };

  if (patch.Name !== undefined) merged.Name = patch.Name;
  if (patch.OriginalTitle !== undefined) merged.OriginalTitle = patch.OriginalTitle;
  if (patch.SortName !== undefined) {
    merged.SortName = patch.SortName;
    merged.ForcedSortName = patch.SortName;
  }
  if (patch.ProductionYear !== undefined) {
    merged.ProductionYear = patch.ProductionYear === null ? undefined : Number(patch.ProductionYear);
  }
  if (patch.PremiereDate !== undefined) {
    merged.PremiereDate = patch.PremiereDate || undefined;
  }
  if (patch.CommunityRating !== undefined) {
    merged.CommunityRating =
      patch.CommunityRating === null ? undefined : Number(patch.CommunityRating);
  }
  if (patch.OfficialRating !== undefined) merged.OfficialRating = patch.OfficialRating;
  if (patch.Overview !== undefined) merged.Overview = patch.Overview;
  if (patch.Genres !== undefined) merged.Genres = patch.Genres;
  if (patch.Tags !== undefined) {
    merged.TagItems = patch.Tags.map((name) => ({ Name: name }));
    merged.Tags = patch.Tags;
  }
  if (patch.Taglines !== undefined) merged.Taglines = patch.Taglines;
  if (patch.ProviderIds !== undefined) {
    const cleanProviders: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch.ProviderIds)) {
      const trimmed = String(v || '').trim();
      if (trimmed) cleanProviders[k] = trimmed;
    }
    merged.ProviderIds = cleanProviders;
  }
  if (patch.LockData !== undefined) merged.LockData = patch.LockData;
  if (patch.LockedFields !== undefined) merged.LockedFields = patch.LockedFields;

  const res = await embyFetch(`/emby/Items/${encodeURIComponent(itemId)}`, {
    method: 'POST',
    session,
    body: merged,
    timeoutMs: 15000,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby update failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

export async function refreshEmbyItem(
  session: UserSession,
  itemId: string,
  options: {
    mode?: 'Default' | 'FullRefresh';
    replaceMetadata?: boolean;
    replaceImages?: boolean;
  } = {}
): Promise<void> {
  const mode = options.mode === 'FullRefresh' ? 'FullRefresh' : 'Default';
  const qs = new URLSearchParams({
    Recursive: 'true',
    MetadataRefreshMode: mode,
    ImageRefreshMode: mode,
    ReplaceAllMetadata: options.replaceMetadata ? 'true' : 'false',
    ReplaceAllImages: options.replaceImages ? 'true' : 'false',
  });
  const res = await embyFetch(`/emby/Items/${encodeURIComponent(itemId)}/Refresh?${qs}`, {
    method: 'POST',
    session,
    timeoutMs: 12000,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby refresh failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

const VALID_REMOTE_SEARCH_TYPES = new Set([
  'Movie',
  'Series',
  'Season',
  'Episode',
  'BoxSet',
  'MusicAlbum',
  'MusicArtist',
  'Person',
]);

export async function remoteSearchItem(
  session: UserSession,
  itemId: string,
  itemType: string,
  search: { name?: string; year?: number; tmdbId?: string; tvdbId?: string; imdbId?: string }
): Promise<any[]> {
  const safeType = VALID_REMOTE_SEARCH_TYPES.has(itemType) ? itemType : 'Movie';
  const providerIds: Record<string, string> = {};
  if (search.tmdbId?.trim()) providerIds.Tmdb = search.tmdbId.trim();
  if (search.tvdbId?.trim()) providerIds.Tvdb = search.tvdbId.trim();
  if (search.imdbId?.trim()) providerIds.Imdb = search.imdbId.trim();

  const searchInfo: Record<string, any> = {};
  if (search.name?.trim()) searchInfo.Name = search.name.trim();
  if (search.year && Number.isFinite(search.year)) searchInfo.Year = search.year;
  if (Object.keys(providerIds).length > 0) searchInfo.ProviderIds = providerIds;

  return embyJson<any[]>(`/emby/Items/RemoteSearch/${safeType}`, {
    method: 'POST',
    session,
    body: {
      SearchInfo: searchInfo,
      ItemId: itemId,
      IncludeDisabledProviders: false,
    },
    timeoutMs: 20000,
  });
}

export async function applyRemoteSearch(
  session: UserSession,
  itemId: string,
  result: Record<string, any>,
  replaceAllImages = false
): Promise<void> {
  const qs = new URLSearchParams({
    ReplaceAllImages: replaceAllImages ? 'true' : 'false',
  });
  const res = await embyFetch(
    `/emby/Items/RemoteSearch/Apply/${encodeURIComponent(itemId)}?${qs}`,
    {
      method: 'POST',
      session,
      body: result,
      timeoutMs: 25000,
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby identify apply failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

export async function getEmbyItemImages(session: UserSession, itemId: string): Promise<any[]> {
  return embyJson<any[]>(`/emby/Items/${encodeURIComponent(itemId)}/Images`, {
    session,
    timeoutMs: 8000,
  });
}

export async function getEmbyRemoteImages(
  session: UserSession,
  itemId: string,
  type: string,
  startIndex = 0,
  limit = 24
): Promise<{ Images: any[]; TotalRecordCount: number; Providers: string[] }> {
  const qs = new URLSearchParams({
    type,
    startIndex: String(startIndex),
    limit: String(limit),
    IncludeAllLanguages: 'true',
  });
  return embyJson<{ Images: any[]; TotalRecordCount: number; Providers: string[] }>(
    `/emby/Items/${encodeURIComponent(itemId)}/RemoteImages?${qs}`,
    { session, timeoutMs: 20000 }
  );
}

export async function downloadEmbyRemoteImage(
  session: UserSession,
  itemId: string,
  type: string,
  imageUrl: string,
  providerName?: string
): Promise<void> {
  const qs = new URLSearchParams({
    Type: type,
    ImageUrl: imageUrl,
  });
  if (providerName) qs.set('ProviderName', providerName);
  const res = await embyFetch(
    `/emby/Items/${encodeURIComponent(itemId)}/RemoteImages/Download?${qs}`,
    {
      method: 'POST',
      session,
      timeoutMs: 25000,
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby image download failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

export async function uploadEmbyItemImage(
  session: UserSession,
  itemId: string,
  type: string,
  base64: string,
  contentType: string
): Promise<void> {
  const cleanBase64 = base64.replace(/^data:[^;]+;base64,/, '');
  const res = await embyFetch(
    `/emby/Items/${encodeURIComponent(itemId)}/Images/${encodeURIComponent(type)}`,
    {
      method: 'POST',
      session,
      rawBody: cleanBase64,
      contentType,
      timeoutMs: 25000,
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby image upload failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
}

export async function deleteEmbyItemImage(
  session: UserSession,
  itemId: string,
  type: string,
  index?: number
): Promise<void> {
  const suffix = index !== undefined && Number.isFinite(index) ? `/${index}` : '';
  const res = await embyFetch(
    `/emby/Items/${encodeURIComponent(itemId)}/Images/${encodeURIComponent(type)}${suffix}`,
    {
      method: 'DELETE',
      session,
      timeoutMs: 10000,
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Emby image delete failed (${res.status}): ${text.slice(0, 200)}`) as Error & {
      statusCode?: number;
    };
    err.statusCode = res.status;
    throw err;
  }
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

// ===== Admin Dashboard / Console APIs =====

export async function getSystemInfo(session: UserSession): Promise<any> {
  return embyJson<any>('/emby/System/Info', { session, timeoutMs: 8000 });
}

export async function getVirtualFolders(session: UserSession): Promise<any[]> {
  return embyJson<any[]>('/emby/Library/VirtualFolders', { session, timeoutMs: 8000 });
}

export async function refreshAllLibraries(session: UserSession): Promise<void> {
  const res = await embyFetch('/emby/Library/Refresh', {
    method: 'POST',
    session,
    timeoutMs: 10000,
  });
  if (!res.ok) {
    throw new Error(`Emby library refresh failed (${res.status})`);
  }
}

export async function getScheduledTasks(session: UserSession): Promise<any[]> {
  return embyJson<any[]>('/emby/ScheduledTasks', { session, timeoutMs: 8000 });
}

export async function startScheduledTask(session: UserSession, taskId: string): Promise<void> {
  const res = await embyFetch(`/emby/ScheduledTasks/Running/${encodeURIComponent(taskId)}`, {
    method: 'POST',
    session,
    timeoutMs: 10000,
  });
  if (!res.ok) {
    throw new Error(`Emby start task failed (${res.status})`);
  }
}

export async function stopScheduledTask(session: UserSession, taskId: string): Promise<void> {
  const res = await embyFetch(`/emby/ScheduledTasks/Running/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    session,
    timeoutMs: 10000,
  });
  if (!res.ok) {
    throw new Error(`Emby stop task failed (${res.status})`);
  }
}

export async function getActiveSessions(session: UserSession): Promise<any[]> {
  return embyJson<any[]>('/emby/Sessions', { session, timeoutMs: 8000 });
}

export async function stopSessionPlayback(session: UserSession, sessionId: string): Promise<void> {
  const res = await embyFetch(`/emby/Sessions/${encodeURIComponent(sessionId)}/Playing/Stop`, {
    method: 'POST',
    session,
    timeoutMs: 8000,
  });
  if (!res.ok) {
    throw new Error(`Emby stop session failed (${res.status})`);
  }
}

export async function getSystemLogs(session: UserSession): Promise<any[]> {
  return embyJson<any[]>('/emby/System/Logs', { session, timeoutMs: 8000 });
}

export async function getSystemLogContent(session: UserSession, name: string): Promise<string> {
  const res = await embyFetch(`/emby/System/Logs/Log?name=${encodeURIComponent(name)}`, {
    session,
    accept: 'text/plain, */*',
    timeoutMs: 12000,
  });
  if (!res.ok) {
    throw new Error(`Emby log fetch failed (${res.status})`);
  }
  const text = await res.text();
  // Return tail up to 250 lines / 40KB to keep mobile UI snappy
  const lines = text.split(/\r?\n/);
  const tail = lines.slice(-250).join('\n');
  return tail.length > 40000 ? tail.slice(-40000) : tail;
}

export async function getInstalledPlugins(session: UserSession): Promise<any[]> {
  return embyJson<any[]>('/emby/Plugins', { session, timeoutMs: 8000 });
}

export async function restartEmbyServer(session: UserSession): Promise<void> {
  const res = await embyFetch('/emby/System/Restart', {
    method: 'POST',
    session,
    timeoutMs: 10000,
  });
  if (!res.ok) {
    throw new Error(`Emby restart failed (${res.status})`);
  }
}
