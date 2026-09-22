import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../constants/theme';
import {
  AppDialogContext,
  AppNotice,
  type DialogButton,
  type DialogRequest,
  type ShowDialog,
} from './AppDialogs';
import { BottomSheet } from './BottomSheet';

export function AppDialogProvider({ children }: React.PropsWithChildren): React.JSX.Element {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const nextId = useRef(0);
  const active = queue[0];
  const confirming = (active?.buttons?.length ?? 0) > 1;
  const show = useCallback<ShowDialog>((title, message, buttons) => {
    const id = ++nextId.current;
    const request = { id, title, message, buttons };
    setQueue((items) => (buttons?.length ?? 0) > 1 && (items[0]?.buttons?.length ?? 0) <= 1
      ? [request, ...items]
      : [...items, request]);
  }, []);
  const dismiss = useCallback((button?: DialogButton) => {
    if (!active) {
      return;
    }
    setQueue((items) => items.filter((item) => item.id !== active.id));
    button?.onPress?.();
  }, [active]);
  const dismissNotice = useCallback(() => dismiss(), [dismiss]);

  useEffect(() => {
    if (!active || confirming) {
      return;
    }
    const timer = setTimeout(() => {
      setQueue((items) => items.filter((item) => item.id !== active.id));
    }, 10000);
    return () => clearTimeout(timer);
  }, [active, confirming]);

  const context = useMemo(() => ({
    show,
    notice: active && !confirming ? active : null,
    dismissNotice,
  }), [active, confirming, dismissNotice, show]);

  return (
    <AppDialogContext.Provider value={context}>
      <View style={styles.root}>
        {children}
        <AppNotice />
        {active && confirming ? (
          <BottomSheet
            key={active.id}
            onClose={() => dismiss(active.buttons?.find((button) => button.style === 'cancel'))}
            title={active.title}
          >
            <Text style={styles.message}>{active.message}</Text>
            <View style={styles.actions}>
              {active.buttons?.map((button, index) => (
                <Pressable
                  accessibilityRole="button"
                  key={`${button.text}-${index}`}
                  onPress={() => dismiss(button)}
                  style={({ pressed }) => [
                    styles.button,
                    button.style === 'destructive' && styles.destructive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[
                    styles.buttonText,
                    button.style === 'destructive' && styles.destructiveText,
                  ]}>{button.text}</Text>
                </Pressable>
              ))}
            </View>
          </BottomSheet>
        ) : null}
      </View>
    </AppDialogContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  message: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 22,
    paddingVertical: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  button: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  destructive: { backgroundColor: colors.danger },
  destructiveText: { color: colors.accentInk },
  buttonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: { opacity: 0.75 },
});
