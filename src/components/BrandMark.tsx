import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { colors } from '../constants/theme';

export function BrandMark({ compact = false }: { compact?: boolean }): React.JSX.Element {
  return (
    <View style={styles.row}>
      <Image
        accessibilityLabel="Ratios app icon"
        source={require('../../assets/icon.png')}
        style={[styles.mark, compact && styles.markCompact]}
      />
      {!compact ? <Text style={styles.wordmark}>Ratios</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  mark: {
    borderRadius: 8,
    height: 34,
    width: 34,
  },
  markCompact: {
    transform: [{ scale: 0.82 }],
  },
  wordmark: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
});
