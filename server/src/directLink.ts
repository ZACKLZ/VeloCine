import { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';
import { buildEmbyAuthHeader } from './emby.js';
import type { UserSession } from './session.js';

interface CacheEntry {
  location: string;
  expiresAt: number;
}

const DIRECT_CACHE_TTL_MS = 180_000; // 3 minutes
const directCache = new Map<string, CacheEntry>();

export function encodeStrmUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  return parsed.toString();
}

function cleanExpiredCache(): void {
  if (directCache.size < 200) return;
  const now = Date.now();
  for (const [key, val] of directCache.entries()) {
    if (val.expiresAt <= now) {
      directCache.delete(key);
    }
  }
}

export async function resolveDirectStream(
  strmUrl: string,
  clientUserAgent: string,
  bypassCache = false
): Promise<{
  location: string;
  cached: boolean;
  elapsedMs: number;
  encodedUrl: string;
}> {
  const encodedUrl = encodeStrmUrl(strmUrl);
  const cacheKey = `${encodedUrl}::${clientUserAgent}`;
  const now = Date.now();

  if (!bypassCache) {
    const hit = directCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return {
        location: hit.location,
        cached: true,
        elapsedMs: 0,
        encodedUrl,
      };
    }
  }

  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(encodedUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': clientUserAgent,
        Accept: '*/*',
      },
      signal: controller.signal,
    });

    const elapsedMs = Math.round(performance.now() - startedAt);
    const location = res.headers.get('location');

    if (res.body) {
      res.body.cancel().catch(() => {});
    }

    if (res.status >= 300 && res.status < 400 && location) {
      const resolvedLocation = new URL(location, encodedUrl).toString();
      cleanExpiredCache();
      directCache.set(cacheKey, {
        location: resolvedLocation,
        expiresAt: now + DIRECT_CACHE_TTL_MS,
      });
      return {
        location: resolvedLocation,
        cached: false,
        elapsedMs,
        encodedUrl,
      };
    }

    if (res.ok) {
      return {
        location: encodedUrl,
        cached: false,
        elapsedMs,
        encodedUrl,
      };
    }

    throw new Error(`STRM direct-link server returned HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function proxyLocalFileStream(
  req: FastifyRequest,
  reply: FastifyReply,
  session: UserSession,
  itemId: string,
  mediaSourceId: string
): Promise<FastifyReply> {
  const qs = new URLSearchParams({
    static: 'true',
    MediaSourceId: mediaSourceId,
    DeviceId: session.deviceId,
  });
  const targetUrl = `${config.embyUrl}/emby/Videos/${encodeURIComponent(itemId)}/stream?${qs}`;
  const headers: Record<string, string> = {
    'X-Emby-Token': session.embyToken,
    'X-Emby-Authorization': buildEmbyAuthHeader(session.deviceId, session.embyToken),
  };
  if (req.headers.range) {
    headers.Range = String(req.headers.range);
  }

  const controller = new AbortController();
  const onClientClose = () => {
    if (!reply.raw.writableEnded) {
      controller.abort();
    }
  };
  req.raw.on('close', onClientClose);

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    reply.code(upstream.status);
    for (const name of [
      'content-type',
      'content-length',
      'content-range',
      'accept-ranges',
      'etag',
      'last-modified',
    ]) {
      const val = upstream.headers.get(name);
      if (val) reply.header(name, val);
    }
    reply.header('Cache-Control', 'no-store');

    if (!upstream.body) {
      req.raw.off('close', onClientClose);
      return reply.send();
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    const cleanup = () => {
      req.raw.off('close', onClientClose);
    };
    nodeStream.once('end', cleanup);
    nodeStream.once('close', cleanup);
    nodeStream.once('error', () => {
      cleanup();
      controller.abort();
    });

    return reply.send(nodeStream);
  } catch (err) {
    req.raw.off('close', onClientClose);
    if ((err as { name?: string })?.name === 'AbortError' || controller.signal.aborted) {
      return reply;
    }
    throw err;
  }
}
