import { useEffect, useRef, type RefObject } from 'react';
import type { DanmuComment, DanmuDisplaySettings } from '../types';

interface DanmuOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  comments: DanmuComment[];
  enabled: boolean;
  playing: boolean;
  offsetSec: number;
  style: DanmuDisplaySettings;
}

interface ActiveDanmu {
  cid: number;
  text: string;
  color: string;
  mode: 1 | 4 | 5;
  emitTime: number;
  durationSec: number;
  speedPxPerSec: number;
  width: number;
  y: number;
  lane: number;
}

const FONT_PX: Record<DanmuDisplaySettings['fontSize'], number> = {
  sm: 18,
  md: 23,
  lg: 28,
};

const BASE_DURATION_SEC: Record<DanmuDisplaySettings['speed'], number> = {
  slow: 11.5,
  normal: 8.5,
  fast: 6.0,
};

const MAX_ACTIVE: Record<DanmuDisplaySettings['density'], number> = {
  low: 25,
  normal: 55,
  full: 110,
};

function lowerBoundTime(comments: DanmuComment[], targetTime: number): number {
  let lo = 0;
  let hi = comments.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (comments[mid].time < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function DanmuOverlay({
  videoRef,
  comments,
  enabled,
  playing,
  offsetSec,
  style,
}: DanmuOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 1280,
    height: 720,
    dpr: 1,
  });
  const activeRef = useRef<ActiveDanmu[]>([]);
  const nextIndexRef = useRef(0);
  const lastVideoTimeRef = useRef(0);

  // Keep canvas size synced with container
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      sizeRef.current = { width: w, height: h, dpr };
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // Reset active pool on seek, disable, or new comment list
  useEffect(() => {
    const vTime = (videoRef.current?.currentTime || 0) + offsetSec;
    activeRef.current = [];
    nextIndexRef.current = lowerBoundTime(comments, Math.max(0, vTime - 0.5));
    lastVideoTimeRef.current = vTime;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx && !enabled) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [comments, enabled, offsetSec, videoRef]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onSeeked = () => {
      const t = v.currentTime + offsetSec;
      activeRef.current = [];
      nextIndexRef.current = lowerBoundTime(comments, Math.max(0, t - 0.5));
      lastVideoTimeRef.current = t;
    };
    v.addEventListener('seeked', onSeeked);
    return () => v.removeEventListener('seeked', onSeeked);
  }, [comments, offsetSec, videoRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!enabled || comments.length === 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    const fontPx = FONT_PX[style.fontSize];
    const lineHeight = Math.round(fontPx * 1.38);
    const maxCap = MAX_ACTIVE[style.density];
    const baseDur = BASE_DURATION_SEC[style.speed];

    const renderFrame = () => {
      const { width, height, dpr } = sizeRef.current;
      const vTime = (videoRef.current?.currentTime || 0) + offsetSec;

      // Handle backward jump not covered by seeked event
      if (vTime < lastVideoTimeRef.current - 1.2) {
        activeRef.current = [];
        nextIndexRef.current = lowerBoundTime(comments, Math.max(0, vTime - 0.5));
      }
      lastVideoTimeRef.current = vTime;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      ctx.font = `600 ${fontPx}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.globalAlpha = style.opacity;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, Math.round(fontPx * 0.14));
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';

      // Prune expired items
      activeRef.current = activeRef.current.filter((d) => {
        const elapsed = vTime - d.emitTime;
        return elapsed >= -0.2 && elapsed <= d.durationSec;
      });

      const areaHeight = Math.max(lineHeight, height * style.area - 20);
      const maxRollingLanes = Math.max(1, Math.floor(areaHeight / lineHeight));
      const maxStaticLanes = Math.max(1, Math.min(4, Math.floor((height * 0.35) / lineHeight)));

      // Emit new comments whose timestamp reached vTime
      let idx = nextIndexRef.current;
      while (idx < comments.length && comments[idx].time <= vTime + 0.05) {
        const c = comments[idx];
        idx++;

        // Skip stale comments when jumping ahead
        if (vTime - c.time > 1.8) continue;
        if (activeRef.current.length >= maxCap) continue;

        const textWidth = Math.ceil(ctx.measureText(c.text).width);

        if (c.mode === 1) {
          const speedPx = (width + textWidth) / baseDur;
          let chosenLane = -1;

          for (let lane = 0; lane < maxRollingLanes; lane++) {
            const laneItems = activeRef.current.filter((a) => a.mode === 1 && a.lane === lane);
            if (laneItems.length === 0) {
              chosenLane = lane;
              break;
            }
            const last = laneItems[laneItems.length - 1];
            const lastElapsed = vTime - last.emitTime;
            const lastX = width - lastElapsed * last.speedPxPerSec;
            const tailClear = lastX + last.width + 28 < width;
            if (!tailClear) continue;

            const prevRemainingSec = last.durationSec - lastElapsed;
            const newEnterTimeSec = width / speedPx;
            if (speedPx <= last.speedPxPerSec || newEnterTimeSec >= prevRemainingSec) {
              chosenLane = lane;
              break;
            }
          }

          if (chosenLane >= 0) {
            activeRef.current.push({
              cid: c.cid,
              text: c.text,
              color: c.color,
              mode: 1,
              emitTime: c.time,
              durationSec: baseDur,
              speedPxPerSec: speedPx,
              width: textWidth,
              y: 12 + chosenLane * lineHeight,
              lane: chosenLane,
            });
          }
        } else {
          // Top (5) or bottom (4) fixed danmu
          let chosenLane = -1;
          for (let lane = 0; lane < maxStaticLanes; lane++) {
            const occupied = activeRef.current.some((a) => a.mode === c.mode && a.lane === lane);
            if (!occupied) {
              chosenLane = lane;
              break;
            }
          }
          if (chosenLane >= 0) {
            const y =
              c.mode === 5
                ? 12 + chosenLane * lineHeight
                : Math.max(12, height - 64 - (chosenLane + 1) * lineHeight);
            activeRef.current.push({
              cid: c.cid,
              text: c.text,
              color: c.color,
              mode: c.mode,
              emitTime: c.time,
              durationSec: 4.0,
              speedPxPerSec: 0,
              width: textWidth,
              y,
              lane: chosenLane,
            });
          }
        }
      }
      nextIndexRef.current = idx;

      // Draw active danmu
      for (const d of activeRef.current) {
        let x: number;
        if (d.mode === 1) {
          x = width - (vTime - d.emitTime) * d.speedPxPerSec;
        } else {
          x = (width - d.width) / 2;
        }
        ctx.strokeText(d.text, x, d.y);
        ctx.fillStyle = d.color || '#ffffff';
        ctx.fillText(d.text, x, d.y);
      }

      ctx.globalAlpha = 1;
    };

    const tick = () => {
      renderFrame();
      if (playing) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    renderFrame();
    if (playing) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [comments, enabled, playing, offsetSec, style, videoRef]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
