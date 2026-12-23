import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';
import {
  applyRemoteSearch,
  authenticateByName,
  deleteEmbyItem,
  deleteEmbyItemImage,
  downloadEmbyRemoteImage,
  fetchEmbyImage,
  findSampleStrmItem,
  getActiveSessions,
  getEmbyItemImages,
  getEmbyRemoteImages,
  getEpisodes,
  getInstalledPlugins,
  getItemDetail,
  getItemMarkers,
  getItems,
  getLatest,
  getNextUp,
  getPlaybackInfo,
  getPublicInfo,
  getResume,
  getScheduledTasks,
  getSeasons,
  getSystemInfo,
  getSystemLogContent,
  getSystemLogs,
  getUserProfile,
  getViews,
  getVirtualFolders,
  refreshAllLibraries,
  refreshEmbyItem,
  remoteSearchItem,
  reportPlayback,
  restartEmbyServer,
  setItemFavorite,
  setItemPlayed,
  startScheduledTask,
  stopScheduledTask,
  stopSessionPlayback,
  updateEmbyItemMetadata,
  uploadEmbyItemImage,
  type EditableMetadataPatch,
} from './emby.js';
import { encodeStrmUrl, proxyLocalFileStream, resolveDirectStream } from './directLink.js';
import { buildEmbyHlsMasterUrl, decodeProxyTarget, serveEmbyHlsResource, type HlsMode } from './hlsProxy.js';
import {
  createSession,
  deleteSession,
  getSession,
  getSessionEmbyUrl,
  getSessionPrefKey,
  normalizeAndValidateCustomEmbyUrl,
  type UserSession,
} from './session.js';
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

async function requireAdmin(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<UserSession | null> {
  const session = requireSession(req, reply);
  if (!session) return null;
  try {
    const profile = await getUserProfile(session);
    if (!profile.isAdmin) {
      reply.code(403).send({ error: '需要 Emby 管理员权限' });
      return null;
    }
    return session;
  } catch {
    reply.code(502).send({ error: '无法校验 Emby 权限' });
    return null;
  }
}

async function requireDeletePermission(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<UserSession | null> {
  const session = requireSession(req, reply);
  if (!session) return null;
  try {
    const profile = await getUserProfile(session);
    if (!profile.canDelete) {
      reply.code(403).send({ error: '当前账号无删除媒体权限' });
      return null;
    }
    return session;
  } catch {
    reply.code(502).send({ error: '无法校验 Emby 权限' });
    return null;
  }
}

function isSafePublicImageUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => ({
    ok: true,
    service: 'VeloCine',
    time: new Date().toISOString(),
  }));

  app.get<{ Querystring: { serverUrl?: string } }>('/api/server/info', async (req, reply) => {
    const rawServerUrl = (req.query?.serverUrl || '').trim();
    const hasDefault = Boolean(config.embyUrl);
    let targetBaseUrl: string | undefined;
    let isCustom = false;

    if (rawServerUrl) {
      const checked = normalizeAndValidateCustomEmbyUrl(rawServerUrl);
      if (!checked.ok) {
        return reply.code(400).send({ ok: false, configured: hasDefault, error: checked.error });
      }
      targetBaseUrl = checked.url;
      isCustom = !hasDefault || targetBaseUrl.toLowerCase() !== config.embyUrl.toLowerCase();
    } else if (!hasDefault) {
      return {
        ok: false,
        configured: false,
        isCustom: false,
        serverName: '',
        version: '',
        serverId: '',
      };
    }

    try {
      const info = await getPublicInfo(targetBaseUrl);
      return {
        ok: true,
        configured: hasDefault,
        serverName: info.ServerName || 'Emby Server',
        version: info.Version || '',
        serverId: info.Id || '',
        isCustom,
        ...(isCustom && targetBaseUrl ? { serverUrl: targetBaseUrl } : {}),
      };
    } catch (err) {
      reply.code(502).send({
        ok: false,
        configured: hasDefault,
        error: err instanceof Error ? err.message : 'Cannot reach Emby server',
      });
    }
  });

  app.post<{
    Body: { username?: string; password?: string; deviceId?: string; serverUrl?: string };
  }>(
    '/api/auth/login',
    async (req, reply) => {
      const username = (req.body?.username || '').trim();
      const password = req.body?.password ?? '';
      const rawServerUrl = (req.body?.serverUrl || '').trim();
      if (!username) {
        return reply.code(400).send({ error: '请输入用户名' });
      }

      const hasDefault = Boolean(config.embyUrl);
      let customUrl: string | undefined;
      let isCustomServer = false;
      if (rawServerUrl) {
        const checked = normalizeAndValidateCustomEmbyUrl(rawServerUrl);
        if (!checked.ok) {
          return reply.code(400).send({ error: checked.error });
        }
        if (!hasDefault || checked.url.toLowerCase() !== config.embyUrl.toLowerCase()) {
          customUrl = checked.url;
          isCustomServer = true;
        }
      } else if (!hasDefault) {
        return reply.code(400).send({ error: '请输入 Emby 服务器地址' });
      }

      const deviceId =
        (req.body?.deviceId || '').trim() ||
        `velocine-${crypto.randomBytes(8).toString('hex')}`;

      try {
        let serverName = '';
        try {
          const info = await getPublicInfo(customUrl);
          serverName = info.ServerName || '';
        } catch {
          // Proceed to login even if public info lookup fails
        }

        const auth = await authenticateByName(username, password, deviceId, customUrl);
        const session = createSession({
          embyUserId: auth.User.Id,
          embyUsername: auth.User.Name,
          embyToken: auth.AccessToken,
          deviceId,
          embyUrl: customUrl,
          embyServerName: serverName || undefined,
          isCustomServer,
        });

        // Do NOT force Secure: true so HTTP Lucky proxy (:86) works reliably on car browsers
        reply.setCookie(config.cookieName, session.sid, {
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          maxAge: 30 * 24 * 3600,
        });

        const policy = (auth.User.Policy || {}) as {
          IsAdministrator?: boolean;
          EnableContentDeletion?: boolean;
        };
        const isAdmin = Boolean(policy.IsAdministrator);
        const canDelete = isAdmin || Boolean(policy.EnableContentDeletion);

        return {
          user: {
            id: session.embyUserId,
            name: session.embyUsername,
            isAdmin,
            canDelete,
            serverName: session.embyServerName || undefined,
            isCustomServer: Boolean(session.isCustomServer),
            ...(session.isCustomServer && session.embyUrl ? { serverUrl: session.embyUrl } : {}),
          },
        };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        return reply.code(status === 401 ? 401 : 502).send({
          error: status === 401 ? '用户名或密码错误' : '连接 Emby 登录失败，请检查服务器地址与网络',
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
    let isAdmin = false;
    let canDelete = false;
    let serverName = session.embyServerName || '';
    try {
      const profile = await getUserProfile(session);
      isAdmin = profile.isAdmin;
      canDelete = profile.canDelete;
    } catch {
      // Keep session alive even if Emby profile call temporarily fails
    }
    if (!serverName) {
      try {
        const info = await getPublicInfo(getSessionEmbyUrl(session));
        serverName = info.ServerName || '';
      } catch {
        // ignore
      }
    }
    return {
      authenticated: true,
      user: {
        id: session.embyUserId,
        name: session.embyUsername,
        isAdmin,
        canDelete,
        serverName: serverName || undefined,
        isCustomServer: Boolean(session.isCustomServer),
        ...(session.isCustomServer && session.embyUrl ? { serverUrl: session.embyUrl } : {}),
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
      const targetUrl = decodeProxyTarget(encoded, session);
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
      const targetDiagUrl = getSessionEmbyUrl(session);
      if (!targetDiagUrl) throw new Error('未配置 Emby 服务器地址');
      const info = await getPublicInfo(targetDiagUrl);
      embyCheck.ok = true;
      embyCheck.latencyMs = Math.round(performance.now() - t0);
      embyCheck.serverName = info.ServerName || 'Emby';
      embyCheck.version = info.Version || '';
    } catch (err) {
      embyCheck.error = err instanceof Error ? err.message : String(err);
    }

    // 2. Optional STRM service reachability
    const strmCheck: Record<string, unknown> = { ok: false };
    if (session?.isCustomServer) {
      strmCheck.skipped = true;
      strmCheck.reason = '当前连接第三方 Emby 服务器，已跳过默认 STRM 地址检测';
    } else if (!config.strmBaseUrl) {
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
      preferences: getUserPreferences(getSessionPrefKey(session)),
      serverDefaults: getServerDefaults(),
    };
  });

  app.put<{ Body: Partial<UserPreferences> }>('/api/preferences', async (req, reply) => {
    const session = requireSession(req, reply);
    if (!session) return;

    const updated = updateUserPreferences(getSessionPrefKey(session), req.body || {});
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

    const prefs = getUserPreferences(getSessionPrefKey(session));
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

    const prefs = getUserPreferences(getSessionPrefKey(session));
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

      const prefs = getUserPreferences(getSessionPrefKey(session));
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

  // ===== Media User Actions (Played / Favorite) =====

  app.post<{ Params: { id: string }; Body: { played?: boolean } }>(
    '/api/items/:id/played',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;
      try {
        const data = await setItemPlayed(session, req.params.id, Boolean(req.body?.played));
        return { ok: true, userData: data };
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '更新观看状态失败',
        });
      }
    }
  );

  app.post<{ Params: { id: string }; Body: { favorite?: boolean } }>(
    '/api/items/:id/favorite',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;
      try {
        const data = await setItemFavorite(session, req.params.id, Boolean(req.body?.favorite));
        return { ok: true, userData: data };
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '更新收藏状态失败',
        });
      }
    }
  );

  // ===== Media Management (Delete / Metadata / Identify / Images) =====

  app.delete<{ Params: { id: string } }>('/api/items/:id', async (req, reply) => {
    const session = await requireDeletePermission(req, reply);
    if (!session) return;
    try {
      await deleteEmbyItem(session, req.params.id);
      return { ok: true };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 502;
      return reply.code(status >= 400 && status < 600 ? status : 502).send({
        error: err instanceof Error ? err.message : '删除媒体失败',
      });
    }
  });

  app.put<{ Params: { id: string }; Body: EditableMetadataPatch }>(
    '/api/items/:id/metadata',
    async (req, reply) => {
      const session = await requireAdmin(req, reply);
      if (!session) return;
      try {
        await updateEmbyItemMetadata(session, req.params.id, req.body || {});
        return { ok: true };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode || 502;
        return reply.code(status >= 400 && status < 600 ? status : 502).send({
          error: err instanceof Error ? err.message : '保存元数据失败',
        });
      }
    }
  );

  app.post<{
    Params: { id: string };
    Body: { mode?: 'Default' | 'FullRefresh'; replaceMetadata?: boolean; replaceImages?: boolean };
  }>('/api/items/:id/refresh', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      await refreshEmbyItem(session, req.params.id, req.body || {});
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '刷新元数据失败',
      });
    }
  });

  app.post<{
    Params: { id: string };
    Body: {
      itemType?: string;
      name?: string;
      year?: number;
      tmdbId?: string;
      tvdbId?: string;
      imdbId?: string;
    };
  }>('/api/items/:id/identify/search', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    const b = req.body || {};
    try {
      const results = await remoteSearchItem(session, req.params.id, b.itemType || 'Movie', {
        name: b.name,
        year: b.year ? Number(b.year) : undefined,
        tmdbId: b.tmdbId,
        tvdbId: b.tvdbId,
        imdbId: b.imdbId,
      });
      return { results: Array.isArray(results) ? results : [] };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '搜索匹配元数据失败',
      });
    }
  });

  app.post<{
    Params: { id: string };
    Body: { result?: Record<string, any>; replaceAllImages?: boolean };
  }>('/api/items/:id/identify/apply', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    if (!req.body?.result || typeof req.body.result !== 'object') {
      return reply.code(400).send({ error: '缺少匹配结果对象' });
    }
    try {
      await applyRemoteSearch(
        session,
        req.params.id,
        req.body.result,
        Boolean(req.body.replaceAllImages)
      );
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '应用匹配结果失败',
      });
    }
  });

  app.get<{ Params: { id: string } }>('/api/items/:id/images', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const images = await getEmbyItemImages(session, req.params.id);
      return { images: Array.isArray(images) ? images : [] };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '读取当前图片列表失败',
      });
    }
  });

  app.get<{
    Params: { id: string };
    Querystring: { type?: string; startIndex?: string; limit?: string };
  }>('/api/items/:id/images/remote', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const data = await getEmbyRemoteImages(
        session,
        req.params.id,
        req.query.type || 'Primary',
        req.query.startIndex ? Number(req.query.startIndex) : 0,
        req.query.limit ? Number(req.query.limit) : 24
      );
      return data;
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '获取在线候选图片失败',
      });
    }
  });

  app.post<{
    Params: { id: string };
    Body: { type?: string; imageUrl?: string; providerName?: string };
  }>('/api/items/:id/images/remote/download', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    const type = req.body?.type || 'Primary';
    const imageUrl = (req.body?.imageUrl || '').trim();
    if (!imageUrl || !isSafePublicImageUrl(imageUrl)) {
      return reply.code(400).send({ error: '无效的远程图片地址' });
    }
    try {
      await downloadEmbyRemoteImage(
        session,
        req.params.id,
        type,
        imageUrl,
        req.body?.providerName
      );
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '应用远程图片失败',
      });
    }
  });

  app.post<{
    Params: { id: string };
    Body: { type?: string; contentType?: string; base64?: string };
  }>('/api/items/:id/images/upload', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    const type = req.body?.type || 'Primary';
    const contentType = req.body?.contentType || 'image/jpeg';
    const base64 = req.body?.base64 || '';
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(contentType)) {
      return reply.code(400).send({ error: '仅支持 JPG / PNG / WebP 图片格式' });
    }
    if (!base64) {
      return reply.code(400).send({ error: '图片内容为空' });
    }
    try {
      await uploadEmbyItemImage(session, req.params.id, type, base64, contentType);
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '上传图片失败',
      });
    }
  });

  app.delete<{
    Params: { id: string; type: string };
    Querystring: { index?: string };
  }>('/api/items/:id/images/:type', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    const idx = req.query.index !== undefined ? Number(req.query.index) : undefined;
    try {
      await deleteEmbyItemImage(session, req.params.id, req.params.type, idx);
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '删除图片失败',
      });
    }
  });

  app.get<{ Querystring: { url?: string } }>(
    '/api/emby/remote-image-proxy',
    async (req, reply) => {
      const session = requireSession(req, reply);
      if (!session) return;
      const rawUrl = (req.query.url || '').trim();
      const safeUrl = isSafePublicImageUrl(rawUrl);
      if (!safeUrl) {
        return reply.code(400).send({ error: 'Invalid remote image URL' });
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(safeUrl.toString(), {
          signal: controller.signal,
          headers: { Accept: 'image/webp,image/avif,image/*,*/*;q=0.8' },
        });
        if (!res.ok) {
          res.body?.cancel().catch(() => {});
          return reply.code(res.status).header('Cache-Control', 'no-store').send();
        }
        const ct = res.headers.get('content-type') || 'image/jpeg';
        if (!ct.toLowerCase().startsWith('image/')) {
          res.body?.cancel().catch(() => {});
          return reply.code(415).send();
        }
        reply.code(200);
        reply.header('Content-Type', ct);
        reply.header('Cache-Control', 'public, max-age=3600');
        if (!res.body) return reply.send();
        return reply.send(Readable.fromWeb(res.body as any));
      } catch {
        return reply.code(502).header('Cache-Control', 'no-store').send();
      } finally {
        clearTimeout(timer);
      }
    }
  );

  // ===== Admin Emby Dashboard / Console =====

  app.get('/api/admin/overview', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const [sysInfo, plugins, libraries] = await Promise.all([
        getSystemInfo(session),
        getInstalledPlugins(session).catch(() => []),
        getVirtualFolders(session).catch(() => []),
      ]);
      return {
        systemInfo: {
          serverName: sysInfo.ServerName || 'Emby Server',
          version: sysInfo.Version || '',
          operatingSystem: sysInfo.OperatingSystemDisplayName || sysInfo.OperatingSystem || '',
          hasUpdateAvailable: Boolean(sysInfo.HasUpdateAvailable),
          id: sysInfo.Id || '',
        },
        plugins: (Array.isArray(plugins) ? plugins : []).map((p: any) => ({
          id: p.Id,
          name: p.Name,
          version: p.Version,
          description: p.Description,
        })),
        libraries: (Array.isArray(libraries) ? libraries : []).map((lib: any) => ({
          itemId: lib.ItemId,
          name: lib.Name,
          collectionType: lib.CollectionType || 'mixed',
          locations: Array.isArray(lib.Locations) ? lib.Locations : [],
          refreshProgress: lib.RefreshProgress ?? null,
          refreshStatus: lib.RefreshStatus || '',
        })),
      };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '获取控制台概览失败',
      });
    }
  });

  app.post('/api/admin/libraries/refresh', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      await refreshAllLibraries(session);
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '触发媒体库扫描失败',
      });
    }
  });

  app.get('/api/admin/tasks', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const tasks = await getScheduledTasks(session);
      return {
        tasks: (Array.isArray(tasks) ? tasks : []).map((t: any) => ({
          id: t.Id,
          name: t.Name,
          category: t.Category || '',
          description: t.Description || '',
          state: t.State || 'Idle',
          progress: typeof t.CurrentProgressPercentage === 'number' ? t.CurrentProgressPercentage : null,
          lastExecution: t.LastExecutionResult
            ? {
                status: t.LastExecutionResult.Status,
                endTimeUtc: t.LastExecutionResult.EndTimeUtc,
                errorMessage: t.LastExecutionResult.ErrorMessage,
              }
            : null,
        })),
      };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '获取计划任务失败',
      });
    }
  });

  app.post<{ Params: { taskId: string } }>(
    '/api/admin/tasks/:taskId/start',
    async (req, reply) => {
      const session = await requireAdmin(req, reply);
      if (!session) return;
      try {
        await startScheduledTask(session, req.params.taskId);
        return { ok: true };
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '启动任务失败',
        });
      }
    }
  );

  app.post<{ Params: { taskId: string } }>(
    '/api/admin/tasks/:taskId/stop',
    async (req, reply) => {
      const session = await requireAdmin(req, reply);
      if (!session) return;
      try {
        await stopScheduledTask(session, req.params.taskId);
        return { ok: true };
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '停止任务失败',
        });
      }
    }
  );

  app.get('/api/admin/sessions', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const list = await getActiveSessions(session);
      return {
        sessions: (Array.isArray(list) ? list : []).map((s: any) => ({
          id: s.Id,
          userName: s.UserName || '',
          client: s.Client || '',
          deviceName: s.DeviceName || '',
          appVersion: s.ApplicationVersion || '',
          lastActivityDate: s.LastActivityDate || '',
          nowPlaying: s.NowPlayingItem
            ? {
                name: s.NowPlayingItem.Name,
                seriesName: s.NowPlayingItem.SeriesName || '',
                type: s.NowPlayingItem.Type || '',
                playMethod: s.PlayState?.PlayMethod || '',
                positionTicks: s.PlayState?.PositionTicks || 0,
                runTimeTicks: s.NowPlayingItem.RunTimeTicks || 0,
                isPaused: Boolean(s.PlayState?.IsPaused),
              }
            : null,
        })),
      };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '获取活跃会话失败',
      });
    }
  });

  app.post<{ Params: { sessionId: string } }>(
    '/api/admin/sessions/:sessionId/stop',
    async (req, reply) => {
      const session = await requireAdmin(req, reply);
      if (!session) return;
      try {
        await stopSessionPlayback(session, req.params.sessionId);
        return { ok: true };
      } catch (err) {
        return reply.code(502).send({
          error: err instanceof Error ? err.message : '停止播放会话失败',
        });
      }
    }
  );

  app.get('/api/admin/logs', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      const logs = await getSystemLogs(session);
      return {
        logs: (Array.isArray(logs) ? logs : []).map((l: any) => ({
          name: l.Name,
          dateModified: l.DateModified,
          size: l.Size || 0,
        })),
      };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '获取日志列表失败',
      });
    }
  });

  app.get<{ Querystring: { name?: string } }>('/api/admin/logs/content', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    const name = (req.query.name || '').trim();
    if (!name) return reply.code(400).send({ error: '缺少日志文件名' });
    try {
      const content = await getSystemLogContent(session, name);
      return { name, content };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '读取日志失败',
      });
    }
  });

  app.post('/api/admin/restart', async (req, reply) => {
    const session = await requireAdmin(req, reply);
    if (!session) return;
    try {
      await restartEmbyServer(session);
      return { ok: true };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : '重启 Emby 失败',
      });
    }
  });
}
