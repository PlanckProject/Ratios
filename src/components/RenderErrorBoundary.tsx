import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../constants/theme';

export function RenderErrorMessage({
  kind,
  message,
}: { kind: string; message: string }): React.JSX.Element {
  return (
    <View style={styles.error}>
      <Text numberOfLines={3} style={styles.text}>Unable to render {kind}: {message}</Text>
    </View>
  );
}

export class RenderErrorBoundary extends React.Component<
  React.PropsWithChildren<{
    kind: string;
    onError?: (message: string) => void;
    showStatus?: boolean;
  }>,
  { error: string | null }
> {
  override state: { error: string | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: string } {
    return { error: error instanceof Error ? error.message : 'Rendering is unavailable.' };
  }

  override componentDidCatch(error: Error): void {
    console.warn(`Unable to render ${this.props.kind}`, error);
    this.props.onError?.(error.message);
  }

  override render(): React.ReactNode {
    return this.state.error
      ? this.props.showStatus === false ? null
        : <RenderErrorMessage kind={this.props.kind} message={this.state.error} />
      : this.props.children;
  }
}

const styles = StyleSheet.create({
  error: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    height: '100%',
    justifyContent: 'center',
    padding: 8,
    width: '100%',
  },
  text: { color: colors.white, fontSize: 11, textAlign: 'center' },
});
