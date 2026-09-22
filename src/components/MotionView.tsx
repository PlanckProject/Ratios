import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

const ReducedMotionContext = createContext(true);

export function MotionProvider({ children }: React.PropsWithChildren): React.JSX.Element {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    let changed = false;
    const update = (value: boolean) => {
      changed = true;
      if (active) {
        setReduced(value);
      }
    };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active && !changed) {
        setReduced(value);
      }
    }).catch((error: unknown) => {
      console.warn('Unable to read motion preference', error);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return <ReducedMotionContext.Provider value={reduced}>{children}</ReducedMotionContext.Provider>;
}

export function useReducedMotion(): boolean {
  return useContext(ReducedMotionContext);
}

export function MotionView({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>): React.JSX.Element {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);

  return (
    <Animated.View style={[
      style,
      {
        opacity: progress,
        transform: [{
          translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }),
        }],
      },
    ]}>
      {children}
    </Animated.View>
  );
}
