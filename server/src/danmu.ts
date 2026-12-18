import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Converter } from 'opencc-js';
import { config } from './config.js';
import type { UserPreferences } from './userPrefs.js';

let t2sConverter: ((text: string) => string) | null = null;
function toSimplified(text: string): string {
  const conv = t2sConverter ?? (t2sConverter = Converter({ from: 't', to: 'cn' }));
  return conv(text);
}

export interface DanmuTarget {
  configured: boolean;
  baseUrl?: string;
  token?: string;
  reason?: string;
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
  matched: {
    animeId: number;
    animeTitle: string;
    episodeId: number;
    episodeTitle: string;
  } | null;
  animes: DanmuAnime[];
}

interface SearchCacheEntry {
  animes: DanmuAnime[];
  expiresAt: number;
}

interface CommentCacheFile {
  cachedAt: number;
  episodeId: string;
  comments: DanmuComment[];
}

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const COMMENT_CACHE_TTL_MS = 24 * 3600 * 1000; // 24 hours
const MAX_DANMU_COMMENTS = 12_000;

const searchCache = new Map<string, SearchCacheEntry>();

function isBlockedMetadataHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === '169.254.169.254' ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata' ||
    lower.endsWith('.internal') && lower.startsWith('metadata.')
  );
}

export function validateDanmuBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('弹幕 API 地址不能为空');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('弹幕 API 地址格式无效，需包含 http:// 或 https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('弹幕 API 仅支持 http 或 https 协议');
  }
  if (isBlockedMetadataHost(parsed.hostname)) {
    throw new Error('不允许访问该主机地址');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function resolveEffectiveDanmuTarget(prefs: UserPreferences): DanmuTarget {
  if (prefs.danmuSourceMode === 'off') {
    return { configured: false, reason: '弹幕已在设置中关闭' };
  }
  if (prefs.danmuSourceMode === 'custom') {
    if (!prefs.customDanmuApiUrl) {
      return {
        configured: false,
        reason: '已选择自定义弹幕源，但尚未填写 API 地址',
      };
    }
    try {
      const baseUrl = validateDanmuBaseUrl(prefs.customDanmuApiUrl);
      return {
        configured: true,
        baseUrl,
        token: prefs.customDanmuApiToken || '',
      };
    } catch (err) {
      return {
        configured: false,
        reason: err instanceof Error ? err.message : '自定义弹幕 API 地址无效',
      };
    }
  }

  if (!config.danmuApiUrl) {
    return {
      configured: false,
      reason: '服务器未配置默认弹幕源，可在「设置」中填写自定义弹幕 API',
    };
  }

  return {
    configured: true,
    baseUrl: config.danmuApiUrl,
    token: config.danmuApiToken,
  };
}

export function buildDanmuUrl(baseUrl: string, token: string | undefined, apiPath: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanToken = (token || '').trim();
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;

  if (cleanToken && !cleanBase.endsWith(`/${cleanToken}`)) {
    return `${cleanBase}/${encodeURIComponent(cleanToken)}${cleanPath}`;
  }
  return `${cleanBase}${cleanPath}`;
}

async function fetchDanmuJson<T>(url: string, timeoutMs = 12_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`弹幕接口 HTTP ${res.status}: ${body.slice(0, 120)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function cleanExpiredSearchCache(): void {
  if (searchCache.size < 200) return;
  const now = Date.now();
  for (const [k, v] of searchCache.entries()) {
    if (v.expiresAt <= now) {
      searchCache.delete(k);
    }
  }
}

export async function searchDanmuEpisodes(
  target: { baseUrl: string; token?: string },
  keyword: string
): Promise<DanmuAnime[]> {
  const trimmed = keyword.trim();
  if (!trimmed) return [];

  const cacheKey = `${target.baseUrl}::${trimmed}`;
  const now = Date.now();
  const hit = searchCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.animes;
  }

  const url = buildDanmuUrl(
    target.baseUrl,
    target.token,
    `/api/v2/search/episodes?anime=${encodeURIComponent(trimmed)}`
  );
  const data = await fetchDanmuJson<{ animes?: any[] }>(url, 12_000);
  const animes: DanmuAnime[] = (Array.isArray(data.animes) ? data.animes : []).map((a) => ({
    animeId: Number(a.animeId || 0),
    animeTitle: String(a.animeTitle || ''),
    type: String(a.typeDescription || a.type || ''),
    episodes: (Array.isArray(a.episodes) ? a.episodes : []).map((e: any) => ({
      episodeId: Number(e.episodeId || 0),
      episodeTitle: String(e.episodeTitle || ''),
    })),
  }));

  cleanExpiredSearchCache();
  searchCache.set(cacheKey, {
    animes,
    expiresAt: now + SEARCH_CACHE_TTL_MS,
  });
  return animes;
}

function normalizeTitleForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\(\d{4}\)|\[\d{4}\]/g, '')
    .replace(/【[^】]*】|\[[^\]]*\]/g, '')
    .replace(/from\s+.+$/i, '')
    .replace(/[\s·\-_:：,.，。!！?？'"]/g, '')
    .trim();
}

function buildSearchKeyword(title: string, seriesName?: string): string {
  const raw = (seriesName || title || '').trim();
  return raw
    .replace(/\s*[\(\[（]\d{4}[\)\]）]\s*$/g, '')
    .replace(/\s*第[一二三四五六七八九十\d]+季\s*$/g, '')
    .replace(/\s+Season\s+\d+\s*$/i, '')
    .trim();
}

function scoreAnime(
  anime: DanmuAnime,
  cleanQuery: string,
  year?: number,
  isSeries?: boolean
): number {
  let score = 0;
  const cleanCandidate = normalizeTitleForMatch(anime.animeTitle);
  if (cleanCandidate === cleanQuery) score += 100;
  else if (cleanCandidate.includes(cleanQuery) || cleanQuery.includes(cleanCandidate)) score += 60;

  if (year && anime.animeTitle.includes(String(year))) {
    score += 20;
  }
  const typeText = anime.type.toLowerCase();
  if (isSeries) {
    if (/电视|剧|番|动漫|anime|tv/.test(typeText)) score += 15;
  } else if (/电影|movie|剧场/.test(typeText)) {
    score += 15;
  }
  if (anime.episodes.length > 0) score += 5;
  return score;
}

function pickEpisodeFromAnime(anime: DanmuAnime, episodeNum?: number): DanmuEpisode | null {
  if (!anime.episodes.length) return null;
  if (!episodeNum || episodeNum <= 0) {
    return anime.episodes[0];
  }

  const epStr = String(episodeNum);
  const reStrict = new RegExp(
    `第\\s*0*${epStr}\\s*[集话期]|(?:^|\\b)(?:EP?|S\\d+E)0*${epStr}(?!\\d)`,
    'i'
  );
  const strictHit = anime.episodes.find((ep) => reStrict.test(ep.episodeTitle));
  if (strictHit) return strictHit;

  const reLoose = new RegExp(`(?:^|\\D)0*${epStr}(?:\\D|$)`);
  const looseHit = anime.episodes.find((ep) => reLoose.test(ep.episodeTitle));
  if (looseHit) return looseHit;

  if (episodeNum - 1 < anime.episodes.length) {
    return anime.episodes[episodeNum - 1];
  }
  return anime.episodes[0];
}

export async function autoMatchDanmu(
  target: { baseUrl: string; token?: string },
  params: {
    title: string;
    seriesName?: string;
    season?: number;
    episode?: number;
    year?: number;
  }
): Promise<DanmuMatchResult> {
  const keyword = buildSearchKeyword(params.title, params.seriesName);
  if (!keyword) return { matched: null, animes: [] };

  const animes = await searchDanmuEpisodes(target, keyword);
  if (animes.length === 0) return { matched: null, animes: [] };

  const cleanQuery = normalizeTitleForMatch(keyword);
  const isSeries = Boolean(params.seriesName || params.episode);
  const ranked = [...animes].sort(
    (a, b) =>
      scoreAnime(b, cleanQuery, params.year, isSeries) -
      scoreAnime(a, cleanQuery, params.year, isSeries)
  );

  for (const anime of ranked) {
    const ep = pickEpisodeFromAnime(anime, params.episode);
    if (ep && ep.episodeId) {
      return {
        matched: {
          animeId: anime.animeId,
          animeTitle: anime.animeTitle,
          episodeId: ep.episodeId,
          episodeTitle: ep.episodeTitle,
        },
        animes: ranked,
      };
    }
  }

  return { matched: null, animes: ranked };
}

function intToHexColor(raw: string | undefined): string {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 0xffffff) return '#ffffff';
  return `#${Math.floor(num).toString(16).padStart(6, '0')}`;
}

function normalizeDanmuComments(
  rawComments: any[],
  convertToSimplified: boolean
): DanmuComment[] {
  const parsed: DanmuComment[] = [];
  for (let i = 0; i < rawComments.length; i++) {
    const item = rawComments[i];
    let text = String(item?.m || '').trim();
    if (!text) continue;
    if (convertToSimplified) {
      text = toSimplified(text);
    }

    const parts = String(item?.p || '').split(',');
    const timeVal = Number(parts[0] ?? item?.t ?? 0);
    if (!Number.isFinite(timeVal) || timeVal < 0) continue;

    const rawMode = Number(parts[1] ?? 1);
    const mode: 1 | 4 | 5 = rawMode === 4 ? 4 : rawMode === 5 ? 5 : 1;
    const color = intToHexColor(parts[2]);

    parsed.push({
      cid: Number(item?.cid ?? i + 1),
      time: Math.round(timeVal * 100) / 100,
      mode,
      color,
      text,
    });
  }

  parsed.sort((a, b) => a.time - b.time);

  if (parsed.length <= MAX_DANMU_COMMENTS) {
    return parsed;
  }

  const sampled: DanmuComment[] = [];
  const step = parsed.length / MAX_DANMU_COMMENTS;
  for (let i = 0; i < MAX_DANMU_COMMENTS; i++) {
    sampled.push(parsed[Math.floor(i * step)]);
  }
  return sampled;
}

export async function fetchDanmuComments(
  target: { baseUrl: string; token?: string },
  episodeId: string,
  options?: { convertToSimplified?: boolean }
): Promise<{
  episodeId: string;
  count: number;
  cached: boolean;
  comments: DanmuComment[];
}> {
  const convertToSimplified = options?.convertToSimplified !== false;
  const chConvert = convertToSimplified ? 1 : 0;
  const cleanEpisodeId = episodeId.trim();
  const cacheKey = crypto
    .createHash('sha1')
    .update(`${target.baseUrl}::${cleanEpisodeId}::cc${chConvert}`)
    .digest('hex');
  const cachePath = path.join(config.danmuCacheDir, `${cacheKey}.json`);

  try {
    if (fs.existsSync(cachePath)) {
      const raw = JSON.parse(fs.readFileSync(cachePath, 'utf-8')) as CommentCacheFile;
      if (
        raw &&
        Array.isArray(raw.comments) &&
        Date.now() - (raw.cachedAt || 0) < COMMENT_CACHE_TTL_MS
      ) {
        return {
          episodeId: cleanEpisodeId,
          count: raw.comments.length,
          cached: true,
          comments: raw.comments,
        };
      }
    }
  } catch {
    // Cache read miss; proceed to fetch
  }

  const url = buildDanmuUrl(
    target.baseUrl,
    target.token,
    `/api/v2/comment/${encodeURIComponent(cleanEpisodeId)}?withRelated=true&chConvert=${chConvert}`
  );
  const data = await fetchDanmuJson<{ comments?: any[] }>(url, 15_000);
  const comments = normalizeDanmuComments(
    Array.isArray(data.comments) ? data.comments : [],
    convertToSimplified
  );

  try {
    const payload: CommentCacheFile = {
      cachedAt: Date.now(),
      episodeId: cleanEpisodeId,
      comments,
    };
    fs.writeFileSync(cachePath, JSON.stringify(payload), 'utf-8');
  } catch {
    // Best-effort disk cache
  }

  return {
    episodeId: cleanEpisodeId,
    count: comments.length,
    cached: false,
    comments,
  };
}

export async function testDanmuConnection(
  baseUrl: string,
  token?: string
): Promise<{ ok: boolean; status?: number; latencyMs?: number; error?: string }> {
  let cleanBase: string;
  try {
    cleanBase = validateDanmuBaseUrl(baseUrl);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '地址无效' };
  }

  const testUrl = buildDanmuUrl(cleanBase, token, '/api/v2/search/anime?keyword=test');
  const t0 = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    let res = await fetch(testUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 404) {
      res = await fetch(cleanBase, { method: 'GET', signal: controller.signal });
    }
    const latencyMs = Math.round(performance.now() - t0);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '无法连接到弹幕服务',
    };
  } finally {
    clearTimeout(timer);
  }
}
