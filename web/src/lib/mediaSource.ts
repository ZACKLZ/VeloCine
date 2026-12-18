import type { MediaSource } from '../types';

const PREFERRED_SOURCE_TYPE_KEY = 'velocine_preferred_source_type';

export type PreferredSourceType = 'strm' | 'local';

export function getPreferredSourceType(): PreferredSourceType {
  try {
    const val = localStorage.getItem(PREFERRED_SOURCE_TYPE_KEY);
    if (val === 'local' || val === 'strm') return val;
  } catch {
    // ignore storage error
  }
  return 'strm';
}

export function setPreferredSourceType(type: PreferredSourceType): void {
  try {
    localStorage.setItem(PREFERRED_SOURCE_TYPE_KEY, type);
  } catch {
    // ignore storage error
  }
}

export function pickDefaultMediaSource(
  sources: MediaSource[],
  preferredId?: string
): MediaSource | null {
  if (!sources || sources.length === 0) return null;

  if (preferredId) {
    const exact = sources.find((s) => s.id === preferredId);
    if (exact) return exact;
  }

  const prefType = getPreferredSourceType();
  const preferred =
    prefType === 'strm'
      ? sources.find((s) => s.isStrm)
      : sources.find((s) => !s.isStrm);

  return preferred || sources[0];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export function formatMediaSourceMeta(src: MediaSource): {
  sourceTypeLabel: 'STRM 直链' | 'NAS 本地';
  resolutionLabel: string;
  sizeLabel: string;
  summaryLine: string;
  audioSummary: string;
} {
  const sourceTypeLabel = src.isStrm ? 'STRM 直链' : 'NAS 本地';
  const w = src.videoStream?.width || 0;
  const h = src.videoStream?.height || 0;

  let resolutionLabel = '';
  if (h >= 2000 || w >= 3600) {
    resolutionLabel = '4K';
  } else if (h >= 1000 || w >= 1800) {
    resolutionLabel = '1080P';
  } else if (h >= 680 || w >= 1200) {
    resolutionLabel = '720P';
  } else if (w > 0 && h > 0) {
    resolutionLabel = `${w}×${h}`;
  }

  const videoCodec = src.videoStream?.codec ? src.videoStream.codec.toUpperCase() : '';
  const bitDepth = src.videoStream?.bitDepth ? `${src.videoStream.bitDepth}bit` : '';
  const codecPart = [videoCodec, bitDepth].filter(Boolean).join(' ');
  const containerLabel = src.container ? src.container.toUpperCase() : '';
  const sizeLabel = formatFileSize(src.size);

  const summaryLine = [resolutionLabel, codecPart, containerLabel, sizeLabel]
    .filter(Boolean)
    .join(' · ');

  const defaultAudio =
    src.audioStreams.find((a) => a.index === src.defaultAudioStreamIndex) ||
    src.audioStreams.find((a) => a.isDefault) ||
    src.audioStreams[0];

  let audioSummary = '';
  if (defaultAudio) {
    const ac = (defaultAudio.codec || '').toUpperCase();
    const ch = defaultAudio.channels;
    const chText = ch === 6 ? '5.1' : ch === 8 ? '7.1' : ch ? `${ch}ch` : '';
    audioSummary = [ac, chText].filter(Boolean).join(' ');
  }

  return {
    sourceTypeLabel,
    resolutionLabel,
    sizeLabel,
    summaryLine,
    audioSummary,
  };
}
