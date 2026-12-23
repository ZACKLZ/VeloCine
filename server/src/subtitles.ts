import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { buildEmbyAuthHeader } from './emby.js';
import { getSessionEmbyUrl, type UserSession } from './session.js';

function decodeBufferWithFallback(buf: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const clean = utf8.replace(/^\uFEFF/, '');
  if (!clean.includes('\uFFFD')) {
    return clean;
  }
  try {
    return new TextDecoder('gb18030', { fatal: false }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    return clean;
  }
}

function srtTimeToVtt(ts: string): string {
  // 00:01:23,456 -> 00:01:23.456
  const norm = ts.trim().replace(',', '.');
  const parts = norm.split(':');
  if (parts.length === 2) {
    return `00:${parts[0].padStart(2, '0')}:${parts[1]}`;
  }
  if (parts.length === 3) {
    return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:${parts[2]}`;
  }
  return norm;
}

function srtToVtt(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const blocks = normalized.split(/\n{2,}/);
  const cues: string[] = ['WEBVTT', ''];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    if (lines.length === 0) continue;
    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const timeMatch = lines[timeLineIdx].match(
      /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/
    );
    if (!timeMatch) continue;

    const textLines = lines
      .slice(timeLineIdx + 1)
      .map((l) => l.replace(/\{[^}]*\}/g, '').replace(/<font[^>]*>|<\/font>/gi, '').trim())
      .filter(Boolean);

    if (textLines.length === 0) continue;

    cues.push(`${srtTimeToVtt(timeMatch[1])} --> ${srtTimeToVtt(timeMatch[2])}`);
    cues.push(...textLines);
    cues.push('');
  }

  return cues.join('\n');
}

function assTimeToVtt(ts: string): string {
  // H:MM:SS.cc -> HH:MM:SS.cc0
  const m = ts.trim().match(/^(\d+):(\d{2}):(\d{2})\.(\d{1,3})$/);
  if (!m) return '00:00:00.000';
  const hh = m[1].padStart(2, '0');
  const mm = m[2];
  const ss = m[3];
  const ms = (m[4].length === 2 ? `${m[4]}0` : m[4].padEnd(3, '0')).slice(0, 3);
  return `${hh}:${mm}:${ss}.${ms}`;
}

function assToVtt(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let formatFields: string[] = [
    'Layer',
    'Start',
    'End',
    'Style',
    'Name',
    'MarginL',
    'MarginR',
    'MarginV',
    'Effect',
    'Text',
  ];
  let inEvents = false;
  const cues: string[] = ['WEBVTT', ''];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\[Events\]/i.test(trimmed)) {
      inEvents = true;
      continue;
    }
    if (/^\[.+\]/.test(trimmed) && !/^\[Events\]/i.test(trimmed)) {
      inEvents = false;
      continue;
    }
    if (!inEvents) continue;

    if (/^Format:/i.test(trimmed)) {
      formatFields = trimmed
        .slice(trimmed.indexOf(':') + 1)
        .split(',')
        .map((f) => f.trim());
      continue;
    }

    if (!/^Dialogue:/i.test(trimmed)) continue;
    const body = trimmed.slice(trimmed.indexOf(':') + 1).trimStart();
    const parts: string[] = [];
    let current = '';
    for (let i = 0; i < body.length; i++) {
      if (body[i] === ',' && parts.length < formatFields.length - 1) {
        parts.push(current.trim());
        current = '';
      } else {
        current += body[i];
      }
    }
    parts.push(current);

    const startIdx = formatFields.findIndex((f) => f.toLowerCase() === 'start');
    const endIdx = formatFields.findIndex((f) => f.toLowerCase() === 'end');
    const textIdx = formatFields.findIndex((f) => f.toLowerCase() === 'text');
    if (startIdx < 0 || endIdx < 0 || textIdx < 0) continue;

    const start = parts[startIdx];
    const end = parts[endIdx];
    const rawText = parts[textIdx] || '';
    const cleanedText = rawText
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();

    if (!cleanedText) continue;

    cues.push(`${assTimeToVtt(start)} --> ${assTimeToVtt(end)}`);
    cues.push(cleanedText);
    cues.push('');
  }

  return cues.join('\n');
}

function normalizeToVtt(rawText: string, codecHint?: string): string {
  const trimmed = rawText.trimStart();
  if (/^WEBVTT/i.test(trimmed)) {
    return trimmed;
  }
  const lower = (codecHint || '').toLowerCase();
  if (lower === 'ass' || lower === 'ssa' || /^\[Script Info\]/i.test(trimmed) || /\nDialogue:/i.test(trimmed)) {
    return assToVtt(rawText);
  }
  return srtToVtt(rawText);
}

function sanitizeCacheSegment(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function getSubtitleVtt(
  session: UserSession,
  itemId: string,
  mediaSourceId: string,
  streamIndex: string,
  codecHint?: string
): Promise<{ vtt: string; cached: boolean }> {
  const embyBaseUrl = getSessionEmbyUrl(session);
  const cachePrefix = session.isCustomServer
    ? `s_${crypto.createHash('sha256').update(embyBaseUrl.toLowerCase()).digest('hex').slice(0, 8)}_`
    : '';
  const cacheName = `${cachePrefix}${sanitizeCacheSegment(itemId)}_${sanitizeCacheSegment(mediaSourceId)}_${sanitizeCacheSegment(streamIndex)}.vtt`;
  const cachePath = path.join(config.subtitlesCacheDir, cacheName);

  if (fs.existsSync(cachePath)) {
    const cachedText = fs.readFileSync(cachePath, 'utf-8');
    if (cachedText.startsWith('WEBVTT') && cachedText.length > 20) {
      return { vtt: cachedText, cached: true };
    }
  }

  const normalizedCodec = (codecHint || '').toLowerCase();
  const candidates = Array.from(
    new Set(
      [
        normalizedCodec && ['srt', 'ass', 'ssa', 'vtt', 'subrip'].includes(normalizedCodec)
          ? normalizedCodec === 'subrip'
            ? 'srt'
            : normalizedCodec
          : 'vtt',
        'vtt',
        'srt',
      ].filter(Boolean)
    )
  );

  let lastError: Error | null = null;

  for (const ext of candidates) {
    const url = `${embyBaseUrl}/emby/Videos/${encodeURIComponent(itemId)}/${encodeURIComponent(mediaSourceId)}/Subtitles/${encodeURIComponent(streamIndex)}/Stream.${ext}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-Emby-Token': session.embyToken,
          'X-Emby-Authorization': buildEmbyAuthHeader(session.deviceId, session.embyToken),
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        lastError = new Error(`Emby subtitle HTTP ${res.status} (${ext})`);
        continue;
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0) {
        lastError = new Error(`Empty subtitle response (${ext})`);
        continue;
      }

      const decoded = decodeBufferWithFallback(buf);
      const vtt = normalizeToVtt(decoded, ext);

      if (vtt.startsWith('WEBVTT')) {
        try {
          fs.writeFileSync(cachePath, vtt, 'utf-8');
        } catch {
          // ignore cache write failure
        }
        return { vtt, cached: false };
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Failed to load subtitle from Emby');
}
