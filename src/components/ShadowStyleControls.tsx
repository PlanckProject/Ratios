import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../constants/theme';
import type { LayerShadow } from '../types/collage';
import { ColorPicker } from './ColorPicker';
import { ChoiceChip } from './ChoiceChip';
import { PropertySlider } from './PropertySlider';

export function ShadowStyleControls({
  shadow,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  shadow: LayerShadow;
  onChange: (updater: (shadow: LayerShadow) => LayerShadow) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}): React.JSX.Element {
  const sliderEvents = { onChangeStart, onChangeEnd };
  const enabled = shadow.opacity > 0;
  return (
    <>
      <Text style={styles.label}>Shadow</Text>
      <View style={styles.choices}>
        <ChoiceChip
          active={!enabled}
          label="None"
          onPress={() => onChange((current) => ({ ...current, opacity: 0 }))}
        />
        <ChoiceChip
          active={enabled}
          label="Custom"
          onPress={() => onChange((current) => ({
            ...current,
            opacity: current.opacity > 0 ? current.opacity : 0.25,
          }))}
        />
      </View>
      {enabled ? (
        <>
          {([
            { key: 'opacity', label: 'Shadow opacity', minimum: 0, maximum: 1 },
            { key: 'radius', label: 'Blur', minimum: 0, maximum: 48 },
            { key: 'offsetX', label: 'Horizontal offset', minimum: -48, maximum: 48 },
            { key: 'offsetY', label: 'Vertical offset', minimum: -48, maximum: 48 },
          ] as const).map(({ key, label, minimum, maximum }) => (
            <PropertySlider
              {...sliderEvents}
              key={key}
              label={label}
              maximum={maximum}
              minimum={minimum}
              onChange={(value) => onChange((current) => ({ ...current, [key]: value }))}
              value={shadow[key]}
              valueLabel={key === 'opacity'
                ? `${Math.round(shadow[key] * 100)}%`
                : `${Math.round(shadow[key])} px`}
            />
          ))}
          <ColorPicker
            {...sliderEvents}
            color={shadow.color}
            label="Shadow color"
            onChange={(color) => onChange((current) => ({ ...current, color }))}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 12,
    marginTop: 20,
    textTransform: 'uppercase',
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
