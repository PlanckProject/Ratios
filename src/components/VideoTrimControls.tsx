import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../constants/theme';
import type { MediaLayer } from '../types/collage';
import {
  formatVideoDuration,
  formatVideoTimestamp,
  resetVideoTrim,
  resolveTrimDragMode,
  resolveVideoTrim,
  setVideoSegmentEnd,
  setVideoSegmentLength,
  setVideoSegmentStart,
  shiftVideoSegment,
  type TrimDragMode,
} from '../utils/playback';
import { ChoiceChip } from './ChoiceChip';
import { PropertySlider } from './PropertySlider';

const HANDLE_WIDTH = 16;
const LENGTH_PRESETS_MS = [3000, 5000, 8000, 10000, 15000, 30000] as const;
const TIMELINE_TICKS = Array.from({ length: 19 }, (_, index) => index);

interface VideoTrimControlsProps {
  playback: MediaLayer['playback'];
  durationMs?: number;
  hasSource: boolean;
  onChange: (
    updater: (playback: MediaLayer['playback']) => MediaLayer['playback'],
    previewMs?: number,
  ) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}

export function VideoTrimControls({
  playback,
  durationMs,
  hasSource,
  onChange,
  onChangeStart,
  onChangeEnd,
}: VideoTrimControlsProps): React.JSX.Element {
  if (!hasSource) {
    return (
      <>
        <Text style={styles.label}>Video length</Text>
        <Text style={styles.hint}>Add a video to edit its length and segment.</Text>
      </>
    );
  }

  if (!durationMs || durationMs <= 0) {
    return (
      <>
        <Text style={styles.label}>Video length</Text>
        <Text style={styles.hint}>Loading video duration…</Text>
      </>
    );
  }

  return (
    <LoadedVideoTrimControls
      durationMs={durationMs}
      onChange={onChange}
      onChangeEnd={onChangeEnd}
      onChangeStart={onChangeStart}
      playback={playback}
    />
  );
}

function LoadedVideoTrimControls({
  playback,
  durationMs,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  playback: MediaLayer['playback'];
  durationMs: number;
  onChange: (
    updater: (playback: MediaLayer['playback']) => MediaLayer['playback'],
    previewMs?: number,
  ) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}): React.JSX.Element {
  const trim = resolveVideoTrim(playback, durationMs);
  const { startMs, endMs, lengthMs, durationMs: safeDuration, minLengthMs, isTrimmed } = trim;
  const maxStartMs = Math.max(0, safeDuration - lengthMs);
  const presets = useMemo(
    () => LENGTH_PRESETS_MS.filter((preset) => preset >= minLengthMs && preset < safeDuration - 100),
    [minLengthMs, safeDuration],
  );

  const applyImmediate = useCallback(
    (
      updater: (current: MediaLayer['playback']) => MediaLayer['playback'],
      previewMs?: number,
    ) => {
      onChangeStart();
      onChange(updater, previewMs);
      onChangeEnd();
    },
    [onChange, onChangeEnd, onChangeStart],
  );

  return (
    <>
      <View style={styles.headerRow}>
        <Text style={[styles.label, styles.headerLabel]}>Video length</Text>
        {isTrimmed ? (
          <Pressable
            accessibilityLabel="Reset video length to full clip"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => applyImmediate(resetVideoTrim, 0)}
            style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}
          >
            <Text style={styles.resetButtonText}>Reset</Text>
          </Pressable>
        ) : null}
      </View>

      <SegmentRangeBar
        durationMs={safeDuration}
        endMs={endMs}
        lengthMs={lengthMs}
        onChange={onChange}
        onChangeEnd={onChangeEnd}
        onChangeStart={onChangeStart}
        playback={playback}
        startMs={startMs}
      />

      <View style={styles.readoutRow}>
        <View style={styles.readoutCell}>
          <Text style={styles.readoutTitle}>Start</Text>
          <Text style={styles.readoutValue}>{formatVideoTimestamp(startMs)}</Text>
        </View>
        <View style={[styles.readoutCell, styles.readoutCenter]}>
          <Text style={styles.readoutTitle}>Length</Text>
          <Text style={styles.readoutAccent}>{formatVideoDuration(lengthMs)}</Text>
        </View>
        <View style={[styles.readoutCell, styles.readoutRight]}>
          <Text style={styles.readoutTitle}>End</Text>
          <Text style={styles.readoutValue}>{formatVideoTimestamp(endMs)}</Text>
        </View>
      </View>
      <Text style={styles.hint}>
        Drag the handles to trim or drag the highlighted bar to choose the segment.
      </Text>

      {presets.length > 0 ? (
        <View style={styles.presets}>
          {presets.map((presetMs) => {
            const active = Math.abs(lengthMs - presetMs) <= 60;
            return (
              <ChoiceChip
                active={active}
                key={presetMs}
                label={`${presetMs / 1000}s`}
                onPress={() => applyImmediate(
                  (current) => setVideoSegmentLength(current, presetMs, safeDuration),
                )}
              />
            );
          })}
          <ChoiceChip
            active={!isTrimmed}
            label="Full"
            onPress={() => applyImmediate(resetVideoTrim)}
          />
        </View>
      ) : null}

      {safeDuration > minLengthMs ? (
        <PropertySlider
          label="Length"
          maximum={safeDuration}
          minimum={minLengthMs}
          onChange={(nextLength) => {
            const preview = resolveVideoTrim(
              setVideoSegmentLength(playback, nextLength, safeDuration),
              safeDuration,
            ).endMs;
            onChange((current) => setVideoSegmentLength(current, nextLength, safeDuration), preview);
          }}
          onChangeEnd={onChangeEnd}
          onChangeStart={onChangeStart}
          onReset={() => onChange(resetVideoTrim, 0)}
          value={lengthMs}
          valueLabel={`${formatVideoDuration(lengthMs)} / ${formatVideoDuration(safeDuration)}`}
        />
      ) : null}

      {maxStartMs >= 100 ? (
        <PropertySlider
          label="Segment start"
          maximum={maxStartMs}
          minimum={0}
          onChange={(nextStart) => {
            const preview = resolveVideoTrim(
              shiftVideoSegment(playback, nextStart, safeDuration),
              safeDuration,
            ).startMs;
            onChange((current) => shiftVideoSegment(current, nextStart, safeDuration), preview);
          }}
          onChangeEnd={onChangeEnd}
          onChangeStart={onChangeStart}
          onReset={() => onChange((current) => shiftVideoSegment(current, 0, safeDuration), 0)}
          value={startMs}
          valueLabel={`${formatVideoTimestamp(startMs)} – ${formatVideoTimestamp(endMs)}`}
        />
      ) : null}
    </>
  );
}

function SegmentRangeBar({
  playback,
  durationMs,
  startMs,
  endMs,
  lengthMs,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  playback: MediaLayer['playback'];
  durationMs: number;
  startMs: number;
  endMs: number;
  lengthMs: number;
  onChange: (
    updater: (playback: MediaLayer['playback']) => MediaLayer['playback'],
    previewMs?: number,
  ) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}): React.JSX.Element {
  const [trackWidth, setTrackWidth] = useState(0);
  const usableWidth = Math.max(trackWidth - HANDLE_WIDTH * 2, 1);
  const startLeft = (startMs / durationMs) * usableWidth;
  const rightHandleLeft = HANDLE_WIDTH + (endMs / durationMs) * usableWidth;
  const windowWidth = Math.max(rightHandleLeft - startLeft + HANDLE_WIDTH, HANDLE_WIDTH * 2);

  const stateRef = useRef({
    playback,
    durationMs,
    startMs,
    endMs,
    lengthMs,
    startLeft,
    rightHandleLeft,
    usableWidth,
    onChange,
    onChangeStart,
    onChangeEnd,
  });
  stateRef.current = {
    playback,
    durationMs,
    startMs,
    endMs,
    lengthMs,
    startLeft,
    rightHandleLeft,
    usableWidth,
    onChange,
    onChangeStart,
    onChangeEnd,
  };

  const dragOrigin = useRef<{
    mode: Exclude<TrimDragMode, 'jump'>;
    playback: MediaLayer['playback'];
    startMs: number;
    endMs: number;
  } | null>(null);
  const pendingUpdate = useRef<{ playback: MediaLayer['playback']; previewMs: number } | null>(null);
  const frameRef = useRef<number | null>(null);

  const flushUpdate = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    const pending = pendingUpdate.current;
    pendingUpdate.current = null;
    if (pending) {
      stateRef.current.onChange(() => pending.playback, pending.previewMs);
    }
  }, []);

  const scheduleUpdate = useCallback((nextPlayback: MediaLayer['playback'], previewMs: number) => {
    pendingUpdate.current = { playback: nextPlayback, previewMs };
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(flushUpdate);
    }
  }, [flushUpdate]);

  useEffect(() => () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    pendingUpdate.current = null;
  }, []);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => trackWidth > HANDLE_WIDTH * 2,
    onMoveShouldSetPanResponder: () => trackWidth > HANDLE_WIDTH * 2,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: ({ nativeEvent }) => {
      const current = stateRef.current;
      const touchX = nativeEvent.locationX;
      const leftCenter = current.startLeft + HANDLE_WIDTH / 2;
      const rightCenter = current.rightHandleLeft + HANDLE_WIDTH / 2;
      const mode = resolveTrimDragMode(
        touchX,
        leftCenter,
        rightCenter,
        current.startLeft + HANDLE_WIDTH,
        current.rightHandleLeft,
      );
      current.onChangeStart();
      if (mode === 'jump') {
        const fraction = Math.min(Math.max((touchX - HANDLE_WIDTH) / current.usableWidth, 0), 1);
        const centeredStart = fraction * current.durationMs - current.lengthMs / 2;
        const shifted = shiftVideoSegment(current.playback, centeredStart, current.durationMs);
        const resolved = resolveVideoTrim(shifted, current.durationMs);
        dragOrigin.current = {
          mode: 'move',
          playback: shifted,
          startMs: resolved.startMs,
          endMs: resolved.endMs,
        };
        current.onChange(() => shifted, resolved.startMs);
      } else {
        dragOrigin.current = {
          mode,
          playback: current.playback,
          startMs: current.startMs,
          endMs: current.endMs,
        };
        current.onChange((value) => value, mode === 'end' ? current.endMs : current.startMs);
      }
    },
    onPanResponderMove: (_, { dx }) => {
      const origin = dragOrigin.current;
      if (!origin) {
        return;
      }
      const current = stateRef.current;
      const deltaMs = (dx / current.usableWidth) * current.durationMs;
      if (origin.mode === 'start') {
        const next = setVideoSegmentStart(origin.playback, origin.startMs + deltaMs, current.durationMs);
        const resolved = resolveVideoTrim(next, current.durationMs);
        scheduleUpdate(next, resolved.startMs);
      } else if (origin.mode === 'end') {
        const next = setVideoSegmentEnd(origin.playback, origin.endMs + deltaMs, current.durationMs);
        const resolved = resolveVideoTrim(next, current.durationMs);
        scheduleUpdate(next, resolved.endMs);
      } else {
        const next = shiftVideoSegment(origin.playback, origin.startMs + deltaMs, current.durationMs);
        const resolved = resolveVideoTrim(next, current.durationMs);
        scheduleUpdate(next, resolved.startMs);
      }
    },
    onPanResponderRelease: () => {
      flushUpdate();
      dragOrigin.current = null;
      stateRef.current.onChangeEnd();
    },
    onPanResponderTerminate: () => {
      flushUpdate();
      dragOrigin.current = null;
      stateRef.current.onChangeEnd();
    },
  }), [flushUpdate, scheduleUpdate, trackWidth]);

  return (
    <View
      {...responder.panHandlers}
      accessibilityLabel={`Video segment from ${formatVideoTimestamp(startMs)} to ${formatVideoTimestamp(endMs)}`}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      pointerEvents="box-only"
      style={styles.timelineTouchArea}
    >
      <View style={styles.timelineTrack}>
        <View style={styles.ticksRow}>
          {TIMELINE_TICKS.map((tick) => (
            <View
              key={tick}
              style={[styles.tick, tick % 3 === 0 && styles.tickMajor]}
            />
          ))}
        </View>
        {trackWidth > 0 ? (
          <>
            {startLeft > 0 ? (
              <View style={[styles.dimMask, styles.dimLeft, { width: startLeft + HANDLE_WIDTH / 2 }]} />
            ) : null}
            {rightHandleLeft + HANDLE_WIDTH < trackWidth ? (
              <View
                style={[
                  styles.dimMask,
                  styles.dimRight,
                  { left: rightHandleLeft + HANDLE_WIDTH / 2, right: 0 },
                ]}
              />
            ) : null}
            <View
              style={[
                styles.selectionWindow,
                { left: startLeft, width: windowWidth },
              ]}
            >
              <View style={[styles.handle, styles.handleLeft]}>
                <View style={styles.handleGrip} />
              </View>
              <View style={styles.selectionCenter}>
                {windowWidth >= 68 ? <View style={styles.centerBar} /> : null}
              </View>
              <View style={[styles.handle, styles.handleRight]}>
                <View style={styles.handleGrip} />
              </View>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 20,
  },
  headerLabel: {
    marginBottom: 0,
    marginTop: 0,
  },
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 12,
    marginTop: 20,
    textTransform: 'uppercase',
  },
  resetButton: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  resetButtonText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
  timelineTouchArea: {
    height: 54,
    justifyContent: 'center',
    width: '100%',
  },
  timelineTrack: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    height: 44,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  ticksRow: {
    alignItems: 'center',
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    left: HANDLE_WIDTH,
    position: 'absolute',
    right: HANDLE_WIDTH,
    top: 0,
  },
  tick: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 1,
    height: 10,
    width: 1.5,
  },
  tickMajor: {
    backgroundColor: 'rgba(255,255,255,0.28)',
    height: 18,
  },
  dimMask: {
    backgroundColor: 'rgba(0,0,0,0.58)',
    bottom: 0,
    position: 'absolute',
    top: 0,
  },
  dimLeft: {
    left: 0,
  },
  dimRight: {
    right: 0,
  },
  selectionWindow: {
    backgroundColor: 'rgba(221, 252, 114, 0.14)',
    borderBottomColor: colors.accent,
    borderBottomWidth: 2,
    borderRadius: radius.sm,
    borderTopColor: colors.accent,
    borderTopWidth: 2,
    bottom: 0,
    flexDirection: 'row',
    position: 'absolute',
    top: 0,
  },
  handle: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    height: '100%',
    justifyContent: 'center',
    width: HANDLE_WIDTH,
  },
  handleLeft: {
    borderBottomLeftRadius: radius.sm - 2,
    borderTopLeftRadius: radius.sm - 2,
  },
  handleRight: {
    borderBottomRightRadius: radius.sm - 2,
    borderTopRightRadius: radius.sm - 2,
  },
  handleGrip: {
    backgroundColor: colors.accentInk,
    borderRadius: 2,
    height: 16,
    width: 3,
  },
  selectionCenter: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  centerBar: {
    backgroundColor: 'rgba(221, 252, 114, 0.55)',
    borderRadius: 2,
    height: 3,
    width: 24,
  },
  readoutRow: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  readoutCell: {
    flex: 1,
  },
  readoutCenter: {
    alignItems: 'center',
  },
  readoutRight: {
    alignItems: 'flex-end',
  },
  readoutTitle: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  readoutValue: {
    color: colors.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    marginTop: 2,
  },
  readoutAccent: {
    color: colors.accent,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
    marginTop: 2,
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
});
