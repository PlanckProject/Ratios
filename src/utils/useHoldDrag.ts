import { useEffect, useMemo, useRef } from 'react';
import { PanResponder, type PanResponderGestureState } from 'react-native';

interface HoldDragCallbacks {
  onHold: () => void;
  onDrag: (gesture: PanResponderGestureState) => void;
  onFinish: () => void;
  onTap: () => void;
}

export function useHoldDrag(callbacks: HoldDragCallbacks) {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);

  const responder = useMemo(() => {
    const clearHold = () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };

    const finish = (gesture?: PanResponderGestureState) => {
      const wasPending = timer.current !== null;
      clearHold();
      if (dragging.current) {
        dragging.current = false;
        latest.current.onFinish();
      } else if (gesture && wasPending && Math.hypot(gesture.dx, gesture.dy) <= 8) {
        latest.current.onTap();
      }
    };

    const pan = PanResponder.create({
      onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length === 1,
      // Let the native ScrollView recognize swipes while the hold is pending.
      onShouldBlockNativeResponder: () => false,
      onPanResponderTerminationRequest: () => !dragging.current,
      onPanResponderGrant: () => {
        timer.current = setTimeout(() => {
          timer.current = null;
          dragging.current = true;
          latest.current.onHold();
        }, 360);
      },
      onPanResponderReject: clearHold,
      onPanResponderStart: (event) => {
        if (event.nativeEvent.touches.length > 1) {
          clearHold();
        }
      },
      onPanResponderMove: (_, gesture) => {
        if (dragging.current) {
          latest.current.onDrag(gesture);
        } else if (Math.hypot(gesture.dx, gesture.dy) > 8) {
          clearHold();
        }
      },
      onPanResponderRelease: (_, gesture) => finish(gesture),
      onPanResponderTerminate: () => finish(),
    });

    return { panHandlers: pan.panHandlers, cancel: () => finish() };
  }, []);

  useEffect(() => responder.cancel, [responder]);

  return responder.panHandlers;
}
