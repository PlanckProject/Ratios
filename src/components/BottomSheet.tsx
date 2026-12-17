import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius } from '../constants/theme';
import { AppNotice } from './AppDialogs';
import { IconButton } from './IconButton';
import { useReducedMotion } from './MotionView';

interface BottomSheetProps extends React.PropsWithChildren {
  title: string;
  onClose: () => void;
  scrollable?: boolean;
  expanded?: boolean;
  dimBackdrop?: boolean;
}

export function BottomSheet({
  title,
  onClose,
  children,
  scrollable = true,
  expanded = false,
  dimBackdrop = true,
}: BottomSheetProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const reduced = useReducedMotion();
  const closeCallback = useRef(onClose);
  closeCallback.current = onClose;
  const close = useCallback(() => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    if (reduced) {
      closeCallback.current();
      return;
    }
    Animated.timing(progress, {
      duration: 150,
      toValue: 0,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        closeCallback.current();
      }
    });
  }, [progress, reduced]);

  useEffect(() => {
    if (reduced) {
      if (closing.current) {
        closeCallback.current();
      } else {
        progress.setValue(1);
      }
      return;
    }
    const animation = Animated.spring(progress, {
      friction: 11,
      tension: 105,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => progress.stopAnimation();
  }, [progress, reduced]);

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={close}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      transparent
      visible
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.full}
      >
        <View style={[
          styles.scrim,
          { paddingTop: insets.top + 12, paddingLeft: insets.left, paddingRight: insets.right },
        ]}>
          {dimBackdrop ? (
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.58)', opacity: progress }]}
            />
          ) : null}
          <Pressable accessibilityLabel="Close sheet" onPress={close} style={StyleSheet.absoluteFill} />
          <Animated.View
            style={[styles.sheet, expanded && styles.expandedSheet, {
              opacity: progress,
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [42, 0],
                  }),
                },
              ],
            }]}
          >
            <View style={styles.grabber} />
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <IconButton accessibilityLabel="Close sheet" icon="close" onPress={close} tone="surface" />
            </View>
            <AppNotice />
            {scrollable ? (
              <ScrollView
                nestedScrollEnabled
                style={[styles.scroll, expanded && styles.expandedContent]}
                contentContainerStyle={[
                  styles.content,
                  expanded && styles.expandedScrollContent,
                  { paddingBottom: Math.max(insets.bottom, 16) + 12 },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[
                styles.content,
                expanded && styles.expandedContent,
                { paddingBottom: Math.max(insets.bottom, 16) + 12 },
              ]}>{children}</View>
            )}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  full: {
    flex: 1,
  },
  scrim: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    flexShrink: 1,
    maxHeight: '50%',
    overflow: 'hidden',
    paddingTop: 8,
  },
  grabber: {
    alignSelf: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: 3,
    height: 5,
    marginBottom: 4,
    width: 52,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  title: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  content: {
    paddingHorizontal: 20,
  },
  expandedSheet: { height: '50%' },
  expandedContent: { flex: 1, flexGrow: 1, minHeight: 0 },
  expandedScrollContent: { flexGrow: 1 },
});
