import React, { createContext, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius } from '../constants/theme';
import { IconButton } from './IconButton';
import { MotionView } from './MotionView';

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface DialogRequest {
  id: number;
  title: string;
  message: string;
  buttons?: DialogButton[];
}

export type ShowDialog = (title: string, message: string, buttons?: DialogButton[]) => void;

export const AppDialogContext = createContext<{
  show: ShowDialog;
  notice: DialogRequest | null;
  dismissNotice: () => void;
} | null>(null);

export function useAppDialog(): ShowDialog {
  const context = useContext(AppDialogContext);
  if (!context) {
    throw new Error('App dialogs require AppDialogProvider.');
  }
  return context.show;
}

export function AppNotice(): React.JSX.Element | null {
  const context = useContext(AppDialogContext);
  const insets = useSafeAreaInsets();
  if (!context?.notice) {
    return null;
  }
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 12 }]}>
      <MotionView key={context.notice.id} style={styles.notice}>
        <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.copy}>
          <Text style={styles.title}>{context.notice.title}</Text>
          <Text numberOfLines={6} style={styles.message}>{context.notice.message}</Text>
        </View>
        <IconButton
          accessibilityLabel="Dismiss notification"
          icon="close"
          onPress={context.dismissNotice}
          size={19}
        />
      </MotionView>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    left: 16,
    position: 'absolute',
    right: 16,
    zIndex: 30000,
  },
  notice: {
    alignItems: 'flex-start',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.accent,
    borderRadius: radius.md,
    borderWidth: 1,
    elevation: 16,
    flexDirection: 'row',
    padding: 12,
  },
  copy: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  message: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
});
