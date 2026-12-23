import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { buildEmbyAuthHeader } from './emby.js';
import { getSessionEmbyUrl, type UserSession } from './session.js';

export type HlsMode = 'remux' | '1080p8m' | '1080p4m' | '720p4m';

export function buildEmbyHlsMasterUrl(params: {
  itemId: string;
  mediaSourceId: string;
  mode: HlsMode;
  session: UserSession;
  audioStreamIndex?: string;
  burnSubtitleIndex?: string;
}): string {
  const playSessionId = `velocine-${crypto.createHash('md5').update(`${params.session.sid}-${params.itemId}-${params.mode}`).digest('hex').slice(0, 12)}`;

  const qs = new URLSearchParams({
    MediaSourceId: params.mediaSourceId,
    DeviceId: params.session.deviceId,
    PlaySessionId: playSessionId,
    api_key: params.session.embyToken,
    AudioCodec: 'aac',
    TranscodingMaxAudioChannels: '2',
    SegmentContainer: params.mode === 'remux' ? 'mp4' : 'ts',
    MinSegments: '1',
    BreakOnNonKeyFrames: 'True',
    RequireAvc: 'false',
  });

  if (params.mode === 'remux') {
    qs.set('VideoCodec', 'h264,hevc');
    qs.set('AllowVideoStreamCopy', 'true');
    qs.set('AudioBitrate', '192000');
  } else if (params.mode === '1080p8m') {
    qs.set('VideoCodec', 'h264');
    qs.set('AllowVideoStreamCopy', 'false');
    qs.set('MaxWidth', '1920');
    qs.set('MaxHeight', '1080');
    qs.set('VideoBitrate', '8000000');
    qs.set('AudioBitrate', '192000');
  } else if (params.mode === '1080p4m') {
    qs.set('VideoCodec', 'h264');
    qs.set('AllowVideoStreamCopy', 'false');
    qs.set('MaxWidth', '1920');
    qs.set('MaxHeight', '1080');
    qs.set('VideoBitrate', '4000000');
    qs.set('AudioBitrate', '160000');
  } else {
    qs.set('VideoCodec', 'h264');
    qs.set('AllowVideoStreamCopy', 'false');
    qs.set('MaxWidth', '1280');
    qs.set('MaxHeight', '720');
    qs.set('VideoBitrate', '3500000');
    qs.set('AudioBitrate', '128000');
  }

  if (params.audioStreamIndex !== undefined && params.audioStreamIndex !== '') {
    qs.set('AudioStreamIndex', params.audioStreamIndex);
  }
  if (params.burnSubtitleIndex !== undefined && params.burnSubtitleIndex !== '') {
    qs.set('SubtitleStreamIndex', params.burnSubtitleIndex);
    qs.set('SubtitleMethod', 'Encode');
  }

  return `${getSessionEmbyUrl(params.session)}/emby/Videos/${encodeURIComponent(params.itemId)}/master.m3u8?${qs}`;
}

function encodeProxyTarget(targetUrl: string): string {
  return `/api/stream/hls-proxy?u=${Buffer.from(targetUrl, 'utf-8').toString('base64url')}`;
}

export function decodeProxyTarget(encoded: string, session?: UserSession): string {
  const raw = Buffer.from(encoded, 'base64url').toString('utf-8');
  const parsed = new URL(raw);
  const embyOrigin = new URL(getSessionEmbyUrl(session)).origin;
  if (parsed.origin !== embyOrigin) {
    throw new Error('Forbidden HLS proxy origin');
  }
  return parsed.toString();
}

function rewritePlaylist(content: string, baseUrl: string): string {
  const lines = content.split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
          const abs = new URL(uri, baseUrl).toString();
          return `URI="${encodeProxyTarget(abs)}"`;
        });
      }
      const abs = new URL(trimmed, baseUrl).toString();
      return encodeProxyTarget(abs);
    })
    .join('\n');
}

export async function serveEmbyHlsResource(
  req: FastifyRequest,
  reply: FastifyReply,
  session: UserSession,
  targetUrl: string
): Promise<FastifyReply> {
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
      headers: {
        'X-Emby-Token': session.embyToken,
        'X-Emby-Authorization': buildEmbyAuthHeader(session.deviceId, session.embyToken),
      },
      signal: controller.signal,
    });

    if (!upstream.ok) {
      req.raw.off('close', onClientClose);
      const errText = await upstream.text().catch(() => '');
      return reply
        .code(upstream.status)
        .send({ error: `Emby HLS error ${upstream.status}`, detail: errText.slice(0, 200) });
    }

    const contentType = upstream.headers.get('content-type') || '';
    const isPlaylist =
      targetUrl.includes('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('application/x-mpegURL');

    if (isPlaylist) {
      const text = await upstream.text();
      req.raw.off('close', onClientClose);
      const rewritten = rewritePlaylist(text, targetUrl);
      return reply
        .code(200)
        .header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
        .header('Cache-Control', 'no-store')
        .send(rewritten);
    }

    reply.code(upstream.status);
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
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
