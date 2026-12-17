import type { AnimationSpec, CollageLayer, MediaLayer, ShapeLayer } from '../types/collage';

export const MIN_VIDEO_SEGMENT_MS = 200;
export const DEFAULT_CANVAS_DURATION_MS = 8000;

export interface PlaybackClock {
  elapsedMs: number;
  startedAt: number | null;
}

export interface MediaRenderState {
  status: 'loading' | 'ready' | 'error';
  message?: string;
}

export type MediaStatusListener = (
  layerId: string,
  sourceUri: string,
  state: MediaRenderState,
) => void;

export type VideoDurationListener = (
  layerId: string,
  sourceUri: string,
  durationMs: number,
) => void;

export interface ResolvedVideoTrim {
  startMs: number;
  endMs: number;
  lengthMs: number;
  durationMs: number;
  minLengthMs: number;
  isTrimmed: boolean;
}

export type TrimDragMode = 'start' | 'end' | 'move' | 'jump';

export function isVideoLayer(layer: CollageLayer): boolean {
  return layer.type === 'media' &&
    (layer.mediaKind === 'video' || layer.source?.mimeType?.startsWith('video/') === true);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function resolveVideoTrim(
  playback: MediaLayer['playback'],
  durationMs: number,
): ResolvedVideoTrim {
  const safeDuration = Math.max(1, Math.round(durationMs));
  const minLengthMs = Math.min(MIN_VIDEO_SEGMENT_MS, safeDuration);
  const startMs = clamp(Math.round(playback.trimStartMs), 0, Math.max(0, safeDuration - minLengthMs));
  const rawEnd = playback.trimEndMs === undefined ? safeDuration : Math.round(playback.trimEndMs);
  const endMs = clamp(rawEnd, Math.min(safeDuration, startMs + minLengthMs), safeDuration);
  const lengthMs = Math.max(1, endMs - startMs);
  return {
    startMs,
    endMs,
    lengthMs,
    durationMs: safeDuration,
    minLengthMs,
    isTrimmed: startMs > 0 || endMs < safeDuration,
  };
}

function finalizeTrim(
  playback: MediaLayer['playback'],
  startMs: number,
  endMs: number,
  durationMs: number,
): MediaLayer['playback'] {
  const safeDuration = Math.max(1, Math.round(durationMs));
  const cleanStart = Math.max(0, Math.round(startMs));
  const cleanEnd = Math.min(safeDuration, Math.round(endMs));
  const full = cleanStart === 0 && cleanEnd >= safeDuration;
  return {
    ...playback,
    trimStartMs: cleanStart,
    trimEndMs: full ? undefined : cleanEnd,
  };
}

export function setVideoSegmentStart(
  playback: MediaLayer['playback'],
  nextStartMs: number,
  durationMs: number,
): MediaLayer['playback'] {
  const { endMs, durationMs: safeDuration, minLengthMs } = resolveVideoTrim(playback, durationMs);
  const startMs = clamp(Math.round(nextStartMs), 0, Math.max(0, endMs - minLengthMs));
  return finalizeTrim(playback, startMs, endMs, safeDuration);
}

export function setVideoSegmentEnd(
  playback: MediaLayer['playback'],
  nextEndMs: number,
  durationMs: number,
): MediaLayer['playback'] {
  const { startMs, durationMs: safeDuration, minLengthMs } = resolveVideoTrim(playback, durationMs);
  const endMs = clamp(Math.round(nextEndMs), Math.min(safeDuration, startMs + minLengthMs), safeDuration);
  return finalizeTrim(playback, startMs, endMs, safeDuration);
}

export function setVideoSegmentLength(
  playback: MediaLayer['playback'],
  nextLengthMs: number,
  durationMs: number,
): MediaLayer['playback'] {
  const { startMs: currentStart, durationMs: safeDuration, minLengthMs } = resolveVideoTrim(playback, durationMs);
  const lengthMs = clamp(Math.round(nextLengthMs), minLengthMs, safeDuration);
  const startMs = Math.min(currentStart, Math.max(0, safeDuration - lengthMs));
  return finalizeTrim(playback, startMs, startMs + lengthMs, safeDuration);
}

export function shiftVideoSegment(
  playback: MediaLayer['playback'],
  nextStartMs: number,
  durationMs: number,
): MediaLayer['playback'] {
  const { lengthMs, durationMs: safeDuration } = resolveVideoTrim(playback, durationMs);
  const startMs = clamp(Math.round(nextStartMs), 0, Math.max(0, safeDuration - lengthMs));
  return finalizeTrim(playback, startMs, startMs + lengthMs, safeDuration);
}

export function resetVideoTrim(playback: MediaLayer['playback']): MediaLayer['playback'] {
  return {
    ...playback,
    trimStartMs: 0,
    trimEndMs: undefined,
  };
}

export function resolveTrimDragMode(
  touchX: number,
  leftHandleCenter: number,
  rightHandleCenter: number,
  leftHandleRight: number,
  rightHandleLeft: number,
  handleHitSlop = 22,
): TrimDragMode {
  const insideWindow = touchX > leftHandleRight + 4 && touchX < rightHandleLeft - 4;
  if (insideWindow) {
    return 'move';
  }
  const distLeft = Math.abs(touchX - leftHandleCenter);
  const distRight = Math.abs(touchX - rightHandleCenter);
  if (distLeft <= handleHitSlop || distRight <= handleHitSlop) {
    if (distLeft < distRight) {
      return 'start';
    }
    if (distRight < distLeft) {
      return 'end';
    }
    return touchX <= leftHandleCenter ? 'start' : 'end';
  }
  if (touchX >= leftHandleRight && touchX <= rightHandleLeft) {
    return 'move';
  }
  return 'jump';
}

export function videoSegmentDurationMs(
  layer: CollageLayer,
  fallbackDurationMs?: number,
): number | null {
  if (layer.type !== 'media' || !isVideoLayer(layer) || !layer.source) {
    return null;
  }
  const sourceDuration = fallbackDurationMs && fallbackDurationMs > 0
    ? fallbackDurationMs
    : layer.source.durationMs;
  const speed = Math.max(layer.playback.speed, 0.1);
  if (sourceDuration && sourceDuration > 0) {
    const trim = resolveVideoTrim(layer.playback, sourceDuration);
    return Math.max(100, Math.round(trim.lengthMs / speed));
  }
  const start = Math.max(0, layer.playback.trimStartMs);
  if (layer.playback.trimEndMs !== undefined && layer.playback.trimEndMs > start) {
    return Math.max(100, Math.round((layer.playback.trimEndMs - start) / speed));
  }
  return null;
}

export function formatVideoTimestamp(ms: number): string {
  const safe = Math.max(0, ms);
  const totalTenths = Math.round(safe / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatVideoDuration(ms: number): string {
  const safe = Math.max(0, ms);
  const totalTenths = Math.round(safe / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  if (totalSeconds < 60) {
    return `${totalSeconds}.${tenths}s`;
  }
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}m ${seconds}.${tenths}s`;
}

export function mediaRenderKey(layer: ShapeLayer): string;
export function mediaRenderKey(layer: CollageLayer): string | null;
export function mediaRenderKey(layer: CollageLayer): string | null {
  if (layer.type === 'media' && layer.source && isVideoLayer(layer)) {
    return layer.source.uri;
  }
  if (layer.type === 'shape') {
    return layer.shape === 'svg' ? layer.svg ?? 'missing-svg' : `shape:${layer.shape}`;
  }
  return null;
}

export function playbackTime(clock: PlaybackClock, now = Date.now()): number {
  return clock.elapsedMs + (clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt));
}

export function setClockRunning(clock: PlaybackClock, running: boolean, now = Date.now()): void {
  if (running && clock.startedAt === null) {
    clock.startedAt = now;
  } else if (!running && clock.startedAt !== null) {
    clock.elapsedMs = playbackTime(clock, now);
    clock.startedAt = null;
  }
}

export function textAnimationPhase(animation: AnimationSpec, timelineMs: number): {
  progress: number;
  target: number;
  durationMs: number;
  delayMs: number;
  finished: boolean;
} {
  const duration = Math.max(animation.durationMs, 1);
  const elapsed = Math.max(0, timelineMs - animation.delayMs);
  const finished = !animation.loop && elapsed >= duration;
  const position = finished ? duration : elapsed % duration;
  const reversed = animation.direction === 'reverse' ||
    (animation.loop && animation.direction === 'alternate' && Math.floor(elapsed / duration) % 2 === 1);
  const progress = position / duration;
  return {
    progress: reversed ? 1 - progress : progress,
    target: reversed ? 0 : 1,
    durationMs: finished ? 0 : duration - position,
    delayMs: Math.max(0, animation.delayMs - timelineMs),
    finished,
  };
}

export function videoTimeMs(layer: MediaLayer, timelineMs: number, durationMs?: number): number {
  const duration = durationMs && durationMs > 0 ? durationMs : layer.source?.durationMs;
  const start = Math.max(0, Math.min(
    layer.playback.trimStartMs, duration === undefined ? Infinity : Math.max(0, duration - 1),
  ));
  const end = layer.playback.trimEndMs ?? duration;
  const localTime = Math.max(0, timelineMs - layer.timing.startMs) * layer.playback.speed;
  if (end === undefined) {
    return start + localTime;
  }
  const limit = Math.max(start, Math.min(end, duration ?? end));
  const lastFrame = Math.max(start, limit - 1);
  const length = Math.max(1, limit - start);
  const requested = layer.playback.loop ? start + localTime % length : start + localTime;
  return Math.min(requested, lastFrame);
}
