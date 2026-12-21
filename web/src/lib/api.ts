import type {
  AuthUser,
  DanmuAnime,
  DanmuComment,
  DanmuMatchResult,
  EmbyItem,
  LibraryLatestSection,
  MediaMarkers,
  MediaSource,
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
  tag?: string
): string {
  const qs = new URLSearchParams({ maxWidth: String(maxWidth), quality: '88' });
  if (tag) qs.set('tag', tag);
  return `/api/emby/image/${encodeURIComponent(itemId)}/${imageType}?${qs}`;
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
  getServerInfo: () =>
    apiFetch<{ ok: boolean; serverName: string; version: string }>('/api/server/info'),

  getMe: () =>
    apiFetch<{ authenticated: boolean; user: AuthUser }>('/api/auth/me'),

  login: (username: string, password: string) =>
    apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, deviceId: getOrCreateDeviceId() }),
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
};
