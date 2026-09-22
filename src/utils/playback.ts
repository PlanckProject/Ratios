import type { AnimationSpec, CollageLayer, MediaLayer, ShapeLayer } from '../types/collage';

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

export function mediaRenderKey(layer: ShapeLayer): string;
export function mediaRenderKey(layer: CollageLayer): string | null;
export function mediaRenderKey(layer: CollageLayer): string | null {
  if (layer.type === 'media' && layer.source &&
    (layer.mediaKind === 'video' || layer.source.mimeType?.startsWith('video/'))) {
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
