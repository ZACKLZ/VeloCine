import type {
  AdminLogFile,
  AdminOverview,
  AdminScheduledTask,
  AdminSessionItem,
  AuthUser,
  DanmuAnime,
  DanmuComment,
  DanmuMatchResult,
  EditableMetadataPatch,
  EmbyImageInfo,
  EmbyItem,
  EmbyRemoteImageInfo,
  LibraryLatestSection,
  MediaMarkers,
  MediaSource,
  RemoteSearchResult,
  ServerDefaults,
  ServerDiagProbeResult,
  UserPreferences,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export function getOrCreateDeviceId(): string {
  const key = 'velocine_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `velocine-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function getEmbyImageUrl(
  itemId: string,
  imageType: 'Primary' | 'Backdrop' | 'Thumb' | 'Logo' = 'Primary',
  maxWidth = 480,
  tag?: string,
  bust?: number | string
): string {
  const qs = new URLSearchParams({ maxWidth: String(maxWidth), quality: '88' });
  if (tag) qs.set('tag', tag);
  if (bust !== undefined && bust !== '') qs.set('v', String(bust));
  return `/api/emby/image/${encodeURIComponent(itemId)}/${imageType}?${qs}`;
}

export function getRemoteImageProxyUrl(remoteUrl: string): string {
  return `/api/emby/remote-image-proxy?url=${encodeURIComponent(remoteUrl)}`;
}

export function formatTicks(ticks?: number): string {
  if (!ticks || ticks <= 0) return '';
  const totalSec = Math.floor(ticks / 10_000_000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const api = {
  getServerInfo: (serverUrl?: string) =>
    apiFetch<{
      ok: boolean;
      configured?: boolean;
      serverName: string;
      version: string;
      isCustom?: boolean;
      serverUrl?: string;
    }>(
      serverUrl?.trim()
        ? `/api/server/info?serverUrl=${encodeURIComponent(serverUrl.trim())}`
        : '/api/server/info'
    ),

  getMe: () =>
    apiFetch<{ authenticated: boolean; user: AuthUser }>('/api/auth/me'),

  login: (username: string, password: string, serverUrl?: string) =>
    apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        deviceId: getOrCreateDeviceId(),
        ...(serverUrl?.trim() ? { serverUrl: serverUrl.trim() } : {}),
      }),
    }),

  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getHome: () =>
    apiFetch<{
      views: EmbyItem[];
      resume: EmbyItem[];
      nextUp: EmbyItem[];
      latest: EmbyItem[];
      latestByLibrary: LibraryLatestSection[];
    }>('/api/home'),

  getLibraryItems: (
    libraryId: string,
    params: {
      searchTerm?: string;
      includeItemTypes?: string;
      sortBy?: string;
      sortOrder?: string;
      startIndex?: number;
      limit?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return apiFetch<{ Items: EmbyItem[]; TotalRecordCount: number }>(
      `/api/libraries/${encodeURIComponent(libraryId)}/items?${qs}`
    );
  },

  search: (q: string) =>
    apiFetch<{ Items: EmbyItem[]; TotalRecordCount: number }>(
      `/api/search?q=${encodeURIComponent(q)}`
    ),

  getItem: (itemId: string) =>
    apiFetch<EmbyItem>(`/api/items/${encodeURIComponent(itemId)}`),

  getSeasons: (seriesId: string) =>
    apiFetch<EmbyItem[]>(`/api/shows/${encodeURIComponent(seriesId)}/seasons`),

  getEpisodes: (seriesId: string, seasonId?: string) =>
    apiFetch<EmbyItem[]>(
      `/api/shows/${encodeURIComponent(seriesId)}/episodes${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ''}`
    ),

  getPlaybackInfo: (itemId: string) =>
    apiFetch<{ playSessionId: string; mediaSources: MediaSource[]; markers?: MediaMarkers | null }>(
      `/api/playback/${encodeURIComponent(itemId)}/info`
    ),

  reportProgress: (payload: {
    kind: 'start' | 'progress' | 'stop';
    itemId: string;
    mediaSourceId?: string;
    positionTicks: number;
    isPaused?: boolean;
    playMethod?: 'DirectPlay' | 'DirectStream' | 'Transcode';
    playSessionId?: string;
  }) =>
    apiFetch<{ ok: boolean }>('/api/playback/progress', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  diagProbe: (itemId?: string) =>
    apiFetch<ServerDiagProbeResult>(
      `/api/diag/probe${itemId ? `?itemId=${encodeURIComponent(itemId)}` : ''}`
    ),

  getPreferences: () =>
    apiFetch<{ preferences: UserPreferences; serverDefaults: ServerDefaults }>('/api/preferences'),

  updatePreferences: (patch: Partial<UserPreferences>) =>
    apiFetch<{ preferences: UserPreferences; serverDefaults: ServerDefaults }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  testDanmu: (payload: { mode: 'server' | 'custom'; url?: string; token?: string }) =>
    apiFetch<{ ok: boolean; status?: number; latencyMs?: number; error?: string }>(
      '/api/danmu/test',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  searchDanmu: (keyword: string) =>
    apiFetch<{ animes: DanmuAnime[] }>(`/api/danmu/search?keyword=${encodeURIComponent(keyword)}`),

  autoMatchDanmu: (params: {
    title: string;
    seriesName?: string;
    season?: number;
    episode?: number;
    year?: number;
  }) => {
    const qs = new URLSearchParams({ title: params.title });
    if (params.seriesName) qs.set('seriesName', params.seriesName);
    if (params.season !== undefined) qs.set('season', String(params.season));
    if (params.episode !== undefined) qs.set('episode', String(params.episode));
    if (params.year !== undefined) qs.set('year', String(params.year));
    return apiFetch<DanmuMatchResult>(`/api/danmu/auto?${qs}`);
  },

  getDanmuComments: (episodeId: number | string, simplified?: boolean) => {
    const qs = simplified === undefined ? '' : `?simplified=${simplified ? '1' : '0'}`;
    return apiFetch<{ episodeId: string; count: number; cached: boolean; comments: DanmuComment[] }>(
      `/api/danmu/comments/${encodeURIComponent(String(episodeId))}${qs}`
    );
  },

  setItemPlayed: (itemId: string, played: boolean) =>
    apiFetch<{ ok: boolean; userData: any }>(`/api/items/${encodeURIComponent(itemId)}/played`, {
      method: 'POST',
      body: JSON.stringify({ played }),
    }),

  setItemFavorite: (itemId: string, favorite: boolean) =>
    apiFetch<{ ok: boolean; userData: any }>(`/api/items/${encodeURIComponent(itemId)}/favorite`, {
      method: 'POST',
      body: JSON.stringify({ favorite }),
    }),

  deleteItem: (itemId: string) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),

  updateItemMetadata: (itemId: string, patch: EditableMetadataPatch) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}/metadata`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  refreshItem: (
    itemId: string,
    options: { mode?: 'Default' | 'FullRefresh'; replaceMetadata?: boolean; replaceImages?: boolean } = {}
  ) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}/refresh`, {
      method: 'POST',
      body: JSON.stringify(options),
    }),

  identifySearch: (
    itemId: string,
    payload: {
      itemType: string;
      name?: string;
      year?: number;
      tmdbId?: string;
      tvdbId?: string;
      imdbId?: string;
    }
  ) =>
    apiFetch<{ results: RemoteSearchResult[] }>(
      `/api/items/${encodeURIComponent(itemId)}/identify/search`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  identifyApply: (itemId: string, result: RemoteSearchResult, replaceAllImages = false) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}/identify/apply`, {
      method: 'POST',
      body: JSON.stringify({ result, replaceAllImages }),
    }),

  getItemImages: (itemId: string) =>
    apiFetch<{ images: EmbyImageInfo[] }>(`/api/items/${encodeURIComponent(itemId)}/images`),

  getRemoteImages: (itemId: string, type: string, startIndex = 0, limit = 24) => {
    const qs = new URLSearchParams({
      type,
      startIndex: String(startIndex),
      limit: String(limit),
    });
    return apiFetch<{ Images: EmbyRemoteImageInfo[]; TotalRecordCount: number; Providers: string[] }>(
      `/api/items/${encodeURIComponent(itemId)}/images/remote?${qs}`
    );
  },

  downloadRemoteImage: (itemId: string, type: string, imageUrl: string, providerName?: string) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}/images/remote/download`, {
      method: 'POST',
      body: JSON.stringify({ type, imageUrl, providerName }),
    }),

  uploadItemImage: (itemId: string, type: string, contentType: string, base64: string) =>
    apiFetch<{ ok: boolean }>(`/api/items/${encodeURIComponent(itemId)}/images/upload`, {
      method: 'POST',
      body: JSON.stringify({ type, contentType, base64 }),
    }),

  deleteItemImage: (itemId: string, type: string, index?: number) => {
    const qs = index !== undefined ? `?index=${index}` : '';
    return apiFetch<{ ok: boolean }>(
      `/api/items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(type)}${qs}`,
      { method: 'DELETE' }
    );
  },

  // Admin Console / Dashboard
  getAdminOverview: () => apiFetch<AdminOverview>('/api/admin/overview'),
  refreshAllLibraries: () =>
    apiFetch<{ ok: boolean }>('/api/admin/libraries/refresh', { method: 'POST' }),
  getAdminTasks: () => apiFetch<{ tasks: AdminScheduledTask[] }>('/api/admin/tasks'),
  startAdminTask: (taskId: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/tasks/${encodeURIComponent(taskId)}/start`, {
      method: 'POST',
    }),
  stopAdminTask: (taskId: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/tasks/${encodeURIComponent(taskId)}/stop`, {
      method: 'POST',
    }),
  getAdminSessions: () => apiFetch<{ sessions: AdminSessionItem[] }>('/api/admin/sessions'),
  stopAdminSession: (sessionId: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/sessions/${encodeURIComponent(sessionId)}/stop`, {
      method: 'POST',
    }),
  getAdminLogs: () => apiFetch<{ logs: AdminLogFile[] }>('/api/admin/logs'),
  getAdminLogContent: (name: string) =>
    apiFetch<{ name: string; content: string }>(
      `/api/admin/logs/content?name=${encodeURIComponent(name)}`
    ),
  restartEmby: () => apiFetch<{ ok: boolean }>('/api/admin/restart', { method: 'POST' }),
};
