import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';
import {
  authenticateByName,
  fetchEmbyImage,
  findSampleStrmItem,
  getEpisodes,
  getItemDetail,
  getItemMarkers,
  getItems,
  getLatest,
  getNextUp,
  getPlaybackInfo,
  getPublicInfo,
  getResume,
  getSeasons,
  getViews,
  reportPlayback,
} from './emby.js';
import { encodeStrmUrl, proxyLocalFileStream, resolveDirectStream } from './directLink.js';
import { buildEmbyHlsMasterUrl, decodeProxyTarget, serveEmbyHlsResource, type HlsMode } from './hlsProxy.js';
import { createSession, deleteSession, getSession, type UserSession } from './session.js';
import { getSubtitleVtt } from './subtitles.js';
import {
  autoMatchDanmu,
  fetchDanmuComments,
  resolveEffectiveDanmuTarget,
  searchDanmuEpisodes,
  testDanmuConnection,
} from './danmu.js';
import {
  getServerDefaults,
  getUserPreferences,
  updateUserPreferences,
  type UserPreferences,
} from './userPrefs.js';

function requireSession(req: FastifyRequest, reply: FastifyReply): UserSession | null {
  const sid = req.cookies?.[config.cookieName];
  const session = getSession(sid);
  if (!session) {
    reply.code(401).send({ error: 'Not authenticated' });
    return null;
  }
  return session;
}

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => ({
    ok: true,
    service: 'VeloCine',
    time: new Date().toISOString(),
  }));

  app.get('/api/server/info', async (_req, reply) => {
    try {
      const info = await getPublicInfo();
      return {
        ok: true,
        serverName: info.ServerName || 'Emby Server',
        version: info.Version || '',
        serverId: info.Id || '',
      };
    } catch (err) {
      reply.code(502).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Cannot reach Emby server',
      });
    }
  });

  app.post<{ Body: { username?: string; password?: string; deviceId?: string } }>(
    '/api/auth/login',
    async (req, reply) => {
      const username = (req.body?.username || '').trim();
      const password = req.body?.password ?? '';
      if (!username) {
        return reply.code(400).send({ error: '请输入用户名' });
      }
      const deviceId =
        (req.body?.deviceId || '').trim() ||
        `velocine-${crypto.randomBytes(8).toString('hex')}`;

      try {
        const auth = await authenticateByName(username, password, deviceId);
        const session = createSession({
          embyUserId: auth.User.Id,
          embyUsername: auth.User.Name,
          embyToken: auth.AccessToken,
          deviceId,
        });

        // Do NOT force Secure: true so HTTP Lucky proxy (:86) works reliably on car browsers
        reply.setCookie(config.cookieName, session.sid, {
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          maxAge: 30 * 24 * 3600,
        });

        return {
          user: {
            id: session.embyUserId,
            name: session.embyUsername,
          },
        };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        return reply.code(status === 401 ? 401 : 502).send({
          error: status === 401 ? '用户名或密码错误' : '连接 Emby 登录失败',
        });
      }
    }
  );

  app.get('/api/auth/me', async (req, reply) => {
    const sid = req.cookies?.[config.cookieName];
    const session = getSession(sid);
    if (!session) {
      return reply.code(401).send({ authenticated: false });
    }
    return {
      authenticated: true,
      user: {
        id: session.embyUserId,
        name: session.embyUsername,
      },
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const sid = req.cookies?.[config.cookieName];
    deleteSession(sid);
    reply.clearCookie(config.cookieName, { path: '/' });
    return { ok: true };
  });

  app.get('/api/home', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const [views, resume, nextUp, latest] = await Promise.all([
      getViews(session),
      getResume(session, 12),
      getNextUp(session, 12),
      getLatest(session, undefined, 18),
    ]);

    const viewItems = views.Items || [];
    const perLibraryResults = await Promise.allSettled(
      viewItems.slice(0, 10).map(async (lib: any) => {
        const libLatest = await getLatest(session, lib.Id, 14);
        return {
          libraryId: String(lib.Id),
          libraryName: String(lib.Name || ''),
          collectionType: lib.CollectionType as string | undefined,
          items: Array.isArray(libLatest) ? libLatest : [],
        };
      })
    );

    const latestByLibrary = perLibraryResults.flatMap((r) =>
      r.status === 'fulfilled' && r.value.items.length > 0 ? [r.value] : []
    );

    return {
      views: viewItems,
      resume: resume.Items || [],
      nextUp: nextUp.Items || [],
      latest: Array.isArray(latest) ? latest : [],
      latestByLibrary,
    };
  });

  app.get<{
    Params: { id: string };
    Querystring: {
      searchTerm?: string;
      includeItemTypes?: string;
      sortBy?: string;
      sortOrder?: string;
      startIndex?: string;
      limit?: string;
    };
  }>('/api/libraries/:id/items', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    return getItems(session, {
      parentId: req.params.id === 'all' ? undefined : req.params.id,
      searchTerm: req.query.searchTerm,
      includeItemTypes: req.query.includeItemTypes,
      sortBy: req.query.sortBy,
      sortOrder: req.query.sortOrder,
      startIndex: req.query.startIndex ? Number(req.query.startIndex) : 0,
      limit: req.query.limit ? Number(req.query.limit) : 36,
    });
  });

  app.get<{ Querystring: { q?: string; limit?: string } }>('/api/search', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const q = (req.query.q || '').trim();
    if (!q) return { Items: [], TotalRecordCount: 0 };

    return getItems(session, {
      searchTerm: q,
      includeItemTypes: 'Movie,Series,Episode',
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit: req.query.limit ? Number(req.query.limit) : 36,
    });
  });

  app.get<{ Params: { id: string } }>('/api/items/:id', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const item = await getItemDetail(session, req.params.id);
    return item;
  });

  app.get<{ Params: { id: string } }>('/api/shows/:id/seasons', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const data = await getSeasons(session, req.params.id);
    return data.Items || [];
  });

  app.get<{ Params: { id: string }; Querystring: { seasonId?: string } }>(
    '/api/shows/:id/episodes',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;

      const data = await getEpisodes(session, req.params.id, req.query.seasonId);
      return data.Items || [];
    }
  );

  app.get<{ Params: { id: string } }>('/api/playback/:id/info', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const [info, markers] = await Promise.all([
      getPlaybackInfo(session, req.params.id),
      getItemMarkers(session, req.params.id),
    ]);
    const sources = info.mediaSources.map((src) => ({
      ...src,
      directStreamUrl: `/api/stream/direct/${encodeURIComponent(req.params.id)}?mediaSourceId=${encodeURIComponent(src.id)}`,
      hlsMasterBaseUrl: `/api/stream/hls/${encodeURIComponent(req.params.id)}/master.m3u8?mediaSourceId=${encodeURIComponent(src.id)}`,
      subtitleStreams: src.subtitleStreams.map((sub) => ({
        ...sub,
        vttUrl: sub.isGraphical
          ? null
          : `/api/subtitles/${encodeURIComponent(req.params.id)}/${encodeURIComponent(src.id)}/${sub.index}?codec=${encodeURIComponent(sub.codec)}`,
      })),
    }));

    return {
      playSessionId: info.playSessionId,
      mediaSources: sources,
      markers,
    };
  });

  app.post<{
    Body: {
      kind: 'start' | 'progress' | 'stop';
      itemId: string;
      mediaSourceId?: string;
      positionTicks: number;
      isPaused?: boolean;
      playMethod?: 'DirectPlay' | 'DirectStream' | 'Transcode';
      playSessionId?: string;
    };
  }>('/api/playback/progress', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const body = req.body;
    if (!body?.itemId) {
      return reply.code(400).send({ error: 'Missing itemId' });
    }
    await reportPlayback(session, body.kind || 'progress', body);
    return { ok: true };
  });

  app.get<{ Params: { id: string }; Querystring: { mediaSourceId?: string } }>(
    '/api/stream/direct/:id',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;

      const info = await getPlaybackInfo(session, req.params.id);
      const source =
        info.mediaSources.find((s) => s.id === req.query.mediaSourceId) ||
        info.mediaSources[0];

      if (!source) {
        return reply.code(404).send({ error: 'No media source found' });
      }

      req.log.info(
        {
          itemId: req.params.id,
          mediaSourceId: source.id,
          isStrm: source.isStrm,
          container: source.container,
          videoCodec: source.videoStream?.codec,
          audioCodec: source.audioStreams[0]?.codec,
          range: req.headers.range || null,
        },
        'direct stream dispatch'
      );

      if (source.isStrm && source.path) {
        const ua = String(req.headers['user-agent'] || 'Mozilla/5.0');
        const resolved = await resolveDirectStream(source.path, ua);
        reply.header('Cache-Control', 'no-store');
        return reply.redirect(resolved.location, 302);
      }

      return proxyLocalFileStream(req, reply, session, req.params.id, source.id);
    }
  );

  app.get<{
    Params: { id: string };
    Querystring: {
      mediaSourceId?: string;
      mode?: HlsMode;
      audioStreamIndex?: string;
      burnSubtitleIndex?: string;
    };
  }>('/api/stream/hls/:id/master.m3u8', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    let mediaSourceId = req.query.mediaSourceId || '';
    if (!mediaSourceId) {
      const info = await getPlaybackInfo(session, req.params.id);
      mediaSourceId = info.mediaSources[0]?.id || '';
    }
    if (!mediaSourceId) {
      return reply.code(404).send({ error: 'No media source found' });
    }

    const mode: HlsMode = req.query.mode || '1080p8m';
    const masterUrl = buildEmbyHlsMasterUrl({
      itemId: req.params.id,
      mediaSourceId,
      mode,
      session,
      audioStreamIndex: req.query.audioStreamIndex,
      burnSubtitleIndex: req.query.burnSubtitleIndex,
    });

    return serveEmbyHlsResource(req, reply, session, masterUrl);
  });

  app.get<{ Querystring: { u?: string } }>('/api/stream/hls-proxy', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const encoded = req.query.u;
    if (!encoded) {
      return reply.code(400).send({ error: 'Missing target url' });
    }
    try {
      const targetUrl = decodeProxyTarget(encoded);
      return serveEmbyHlsResource(req, reply, session, targetUrl);
    } catch (err) {
      return reply.code(403).send({
        error: err instanceof Error ? err.message : 'Invalid HLS target',
      });
    }
  });

  app.get<{
    Params: { itemId: string; mediaSourceId: string; streamIndex: string };
    Querystring: { codec?: string };
  }>('/api/subtitles/:itemId/:mediaSourceId/:streamIndex', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    try {
      const result = await getSubtitleVtt(
        session,
        req.params.itemId,
        req.params.mediaSourceId,
        req.params.streamIndex,
        req.query.codec
      );
      return reply
        .code(200)
        .header('Content-Type', 'text/vtt; charset=utf-8')
        .header('X-Subtitle-Cached', result.cached ? '1' : '0')
        .header('Cache-Control', 'public, max-age=3600')
        .send(result.vtt);
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'Subtitle load failed',
      });
    }
  });

  app.get<{
    Params: { itemId: string; imageType: string };
    Querystring: { maxWidth?: string; maxHeight?: string; tag?: string; quality?: string };
  }>('/api/emby/image/:itemId/:imageType', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    let upstream: Response;
    try {
      upstream = await fetchEmbyImage(
        session,
        req.params.itemId,
        req.params.imageType,
        req.query
      );
    } catch (err) {
      const status = err instanceof Error && err.name === 'AbortError' ? 504 : 502;
      req.log.warn(
        {
          itemId: req.params.itemId,
          imageType: req.params.imageType,
          err: err instanceof Error ? err.message : String(err),
        },
        'emby image fetch failed'
      );
      return reply.code(status).header('Cache-Control', 'no-store').send();
    }

    if (!upstream.ok) {
      upstream.body?.cancel().catch(() => {});
      return reply.code(upstream.status).header('Cache-Control', 'no-store').send();
    }
    reply.code(200);
    const ct = upstream.headers.get('content-type') || 'image/jpeg';
    reply.header('Content-Type', ct);
    reply.header('Cache-Control', 'public, max-age=86400');
    if (!upstream.body) return reply.send();
    return reply.send(Readable.fromWeb(upstream.body as any));
  });

  app.get<{ Querystring: { itemId?: string } }>('/api/diag/probe', async (req, reply) => {
    const sid = req.cookies?.[config.cookieName];
    const session = getSession(sid);
    const ua = String(req.headers['user-agent'] || 'Mozilla/5.0');

    // 1. Emby latency
    const embyCheck: Record<string, unknown> = { ok: false };
    try {
      const t0 = performance.now();
      const info = await getPublicInfo();
      embyCheck.ok = true;
      embyCheck.latencyMs = Math.round(performance.now() - t0);
      embyCheck.serverName = info.ServerName || 'Emby';
      embyCheck.version = info.Version || '';
    } catch (err) {
      embyCheck.error = err instanceof Error ? err.message : String(err);
    }

    // 2. Optional STRM service reachability
    const strmCheck: Record<string, unknown> = { ok: false };
    if (!config.strmBaseUrl) {
      strmCheck.skipped = true;
      strmCheck.reason = '未配置 STRM_BASE_URL（纯本地媒体库无需配置）';
    } else {
      try {
        const t0 = performance.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(config.strmBaseUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
          });
          strmCheck.ok = res.status < 500;
          strmCheck.status = res.status;
          strmCheck.latencyMs = Math.round(performance.now() - t0);
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        strmCheck.error = err instanceof Error ? err.message : String(err);
      }
    }

    // 3. Optional end-to-end 302 + CDN Range 206 check if logged in
    let directCheck: Record<string, unknown> | null = null;
    if (session) {
      directCheck = { ok: false };
      try {
        let sample: { itemId: string; name: string; strmUrl: string } | null = null;
        if (req.query.itemId) {
          const info = await getPlaybackInfo(session, req.query.itemId);
          const src = info.mediaSources.find((s) => s.isStrm && s.path.startsWith('http'));
          if (src) {
            sample = { itemId: req.query.itemId, name: src.name || req.query.itemId, strmUrl: src.path };
          }
        } else {
          sample = await findSampleStrmItem(session);
        }

        if (!sample) {
          directCheck.skipped = true;
          directCheck.reason = '未找到 .strm 样本影片';
        } else {
          const resolved = await resolveDirectStream(encodeStrmUrl(sample.strmUrl), ua, true);
          const cdnHost = new URL(resolved.location).hostname;
          const t0 = performance.now();
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            const r = await fetch(resolved.location, {
              method: 'GET',
              headers: {
                'User-Agent': ua,
                Range: 'bytes=0-65535',
              },
              signal: controller.signal,
            });
            const bytes = await r.arrayBuffer();
            const cdnMs = Math.round(performance.now() - t0);
            directCheck = {
              ok: r.status === 206 || r.status === 200,
              sampleName: sample.name,
              resolve302Ms: resolved.elapsedMs,
              cdnStatus: r.status,
              cdnHost,
              rangeLatencyMs: cdnMs,
              rangeBytes: bytes.byteLength,
              acceptRanges: r.headers.get('accept-ranges') || '',
            };
          } finally {
            clearTimeout(timer);
          }
        }
      } catch (err) {
        directCheck.error = err instanceof Error ? err.message : String(err);
      }
    }

    return {
      ok: true,
      timestamp: new Date().toISOString(),
      authenticated: Boolean(session),
      clientIp: req.ip,
      userAgent: ua,
      emby: embyCheck,
      strmService: strmCheck,
      directStream: directCheck,
    };
  });

  app.get('/api/preferences', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    return {
      preferences: getUserPreferences(session.embyUserId),
      serverDefaults: getServerDefaults(),
    };
  });

  app.put<{ Body: Partial<UserPreferences> }>('/api/preferences', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const updated = updateUserPreferences(session.embyUserId, req.body || {});
    return {
      preferences: updated,
      serverDefaults: getServerDefaults(),
    };
  });

  app.post<{ Body: { mode?: 'server' | 'custom'; url?: string; token?: string } }>(
    '/api/danmu/test',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;

      const mode = req.body?.mode || 'server';
      if (mode === 'custom') {
        const result = await testDanmuConnection(req.body?.url || '', req.body?.token || '');
        return result;
      }

      if (!config.danmuApiUrl) {
        return {
          ok: false,
          error: '服务器未配置默认弹幕源 (DANMU_API_URL)',
        };
      }
      return testDanmuConnection(config.danmuApiUrl, config.danmuApiToken);
    }
  );

  app.get<{ Querystring: { keyword?: string } }>('/api/danmu/search', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const prefs = getUserPreferences(session.embyUserId);
    const target = resolveEffectiveDanmuTarget(prefs);
    if (!target.configured || !target.baseUrl) {
      return reply.code(400).send({ error: target.reason || '弹幕源未配置' });
    }

    const keyword = (req.query.keyword || '').trim();
    if (!keyword) {
      return { animes: [] };
    }

    try {
      const animes = await searchDanmuEpisodes(
        { baseUrl: target.baseUrl, token: target.token },
        keyword
      );
      return { animes };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '弹幕搜索失败',
      });
    }
  });

  app.get<{
    Querystring: {
      title?: string;
      seriesName?: string;
      season?: string;
      episode?: string;
      year?: string;
    };
  }>('/api/danmu/auto', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const prefs = getUserPreferences(session.embyUserId);
    const target = resolveEffectiveDanmuTarget(prefs);
    if (!target.configured || !target.baseUrl) {
      return {
        configured: false,
        reason: target.reason || '弹幕源未配置',
        matched: null,
        animes: [],
      };
    }

    const title = (req.query.title || '').trim();
    if (!title && !req.query.seriesName) {
      return { configured: true, matched: null, animes: [] };
    }

    try {
      const result = await autoMatchDanmu(
        { baseUrl: target.baseUrl, token: target.token },
        {
          title,
          seriesName: req.query.seriesName?.trim() || undefined,
          season: req.query.season ? Number(req.query.season) : undefined,
          episode: req.query.episode ? Number(req.query.episode) : undefined,
          year: req.query.year ? Number(req.query.year) : undefined,
        }
      );
      return {
        configured: true,
        ...result,
      };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '弹幕自动匹配失败',
      });
    }
  });

  app.get<{ Params: { episodeId: string }; Querystring: { simplified?: string } }>(
    '/api/danmu/comments/:episodeId',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;

      const prefs = getUserPreferences(session.embyUserId);
      const target = resolveEffectiveDanmuTarget(prefs);
      if (!target.configured || !target.baseUrl) {
        return reply.code(400).send({ error: target.reason || '弹幕源未配置' });
      }

      const simplifiedParam = req.query.simplified;
      const convertToSimplified =
        simplifiedParam === '0' || simplifiedParam === 'false'
          ? false
          : simplifiedParam === '1' || simplifiedParam === 'true'
            ? true
            : prefs.danmuConvertToSimplified;

      try {
        const result = await fetchDanmuComments(
          { baseUrl: target.baseUrl, token: target.token },
          req.params.episodeId,
          { convertToSimplified }
        );
        return result;
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '弹幕拉取失败',
        });
      }
    }
  );
}
