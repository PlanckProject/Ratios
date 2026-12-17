import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../constants/theme';
import { createSliderGesture } from '../utils/sliderGesture';

interface PropertySliderProps {
  label: string;
  value: number;
  valueLabel: string;
  minimum: number;
  maximum: number;
  onChange: (value: number) => void;
  onReset?: (value: number) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}

export function PropertySlider({
  label,
  value,
  valueLabel,
  minimum,
  maximum,
  onChange,
  onReset,
  onChangeStart,
  onChangeEnd,
}: PropertySliderProps): React.JSX.Element {
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const initial = useRef({ value, onReset });
  const pendingValue = useRef<number | null>(null);
  const lastValue = useRef(value);
  const frame = useRef<number | null>(null);
  const callbacks = useRef({ onChange, onChangeStart, onChangeEnd, value });
  callbacks.current = { onChange, onChangeStart, onChangeEnd, value };

  const flushChange = useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    const next = pendingValue.current;
    pendingValue.current = null;
    if (next !== null && next !== lastValue.current) {
      lastValue.current = next;
      callbacks.current.onChange(next);
    }
  }, []);

  const changeOnce = useCallback((next: number, restore?: PropertySliderProps['onChange']) => {
    const current = callbacks.current;
    if (restore || next !== current.value) {
      current.onChangeStart();
      (restore ?? current.onChange)(next);
      current.onChangeEnd();
    }
  }, []);

  const reset = useCallback(() => {
    changeOnce(initial.current.value, initial.current.onReset);
  }, [changeOnce]);

  useEffect(() => {
    if (!dragging) {
      lastValue.current = value;
      const span = maximum - minimum;
      progress.setValue(span > 0 ? Math.min(Math.max((value - minimum) / span, 0), 1) : 0);
    }
  }, [dragging, maximum, minimum, progress, value]);

  const responder = useMemo(() => {
    const fractionAt = (x: number) => Math.min(Math.max((x - 12) / Math.max(width - 24, 1), 0), 1);
    const gesture = createSliderGesture({
      onTap: (x) => changeOnce(minimum + fractionAt(x) * (maximum - minimum)),
      onReset: reset,
      onDragStart: () => {
        setDragging(true);
        callbacks.current.onChangeStart();
      },
      onDrag: (x) => {
        const fraction = fractionAt(x);
        progress.setValue(fraction);
        pendingValue.current = minimum + fraction * (maximum - minimum);
        if (frame.current === null) {
          frame.current = requestAnimationFrame(flushChange);
        }
      },
      onDragEnd: () => {
        flushChange();
        setDragging(false);
        callbacks.current.onChangeEnd();
      },
    });
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => width > 24,
      onMoveShouldSetPanResponder: () => width > 24,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: ({ nativeEvent }) => gesture.start(nativeEvent.locationX, nativeEvent.locationY),
      onPanResponderMove: (_, { dx, dy }) => gesture.move(dx, dy),
      onPanResponderRelease: (_, { dx, dy }) => gesture.end(dx, dy),
      onPanResponderTerminate: gesture.cancel,
    });
    return { panHandlers: pan.panHandlers, cancel: gesture.cancel };
  }, [changeOnce, flushChange, maximum, minimum, progress, reset, width]);

  useEffect(() => responder.cancel, [responder]);

  const offset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(width - 24, 0)],
  });

  return (
    <View style={styles.property}>
      <View style={styles.heading}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{valueLabel}</Text>
      </View>
      <View
        {...responder.panHandlers}
        accessibilityActions={[
          { name: 'increment' }, { name: 'decrement' }, { name: 'activate', label: 'Reset' },
        ]}
        accessibilityHint="Double-tap to reset to the starting value."
        accessibilityLabel={label}
        accessibilityRole="adjustable"
        accessibilityValue={{
          min: minimum,
          max: maximum,
          now: Math.min(Math.max(value, minimum), maximum),
          text: valueLabel,
        }}
        accessible
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'activate') {
            reset();
            return;
          }
          const direction = event.nativeEvent.actionName === 'increment'
            ? 1
            : event.nativeEvent.actionName === 'decrement' ? -1 : 0;
          if (!direction) {
            return;
          }
          changeOnce(Math.min(Math.max(
            callbacks.current.value + (direction * (maximum - minimum)) / 100,
            minimum,
          ), maximum));
        }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        pointerEvents="box-only"
        style={styles.touchArea}
      >
        <View style={styles.track} />
        <Animated.View style={[styles.fill, { width: offset }]} />
        <Animated.View style={[styles.thumb, { transform: [{ translateX: offset }] }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  property: {
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  value: {
    color: colors.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  touchArea: {
    height: 44,
    width: '100%',
  },
  track: {
    backgroundColor: colors.border,
    borderRadius: radius.pill,
    height: 4,
    left: 12,
    position: 'absolute',
    right: 12,
    top: 20,
  },
  fill: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    height: 4,
    left: 12,
    position: 'absolute',
    top: 20,
  },
  thumb: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    height: 24,
    left: 0,
    position: 'absolute',
    top: 10,
    width: 24,
  },
});
