import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SHAPES } from '../constants/shapes';
import { colors } from '../constants/theme';
import type { ShapeLayer } from '../types/collage';
import { ChoiceChip } from './ChoiceChip';
import { ColorPicker } from './ColorPicker';
import { PropertySlider } from './PropertySlider';
import { ShadowStyleControls } from './ShadowStyleControls';

export function ShapeStyleSheet({
  layer,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  layer: ShapeLayer;
  onChange: (updater: (layer: ShapeLayer) => ShapeLayer) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}): React.JSX.Element {
  const sliderEvents = { onChangeStart, onChangeEnd };
  const outline = layer.shape !== 'svg' && SHAPES[layer.shape].outline;
  const recolorable = layer.shape !== 'svg' || layer.svg?.includes('currentColor');
  const borderEnabled = layer.strokeWidth > 0 && layer.strokeOpacity > 0;
  return (
    <>
      {recolorable ? (
        <ColorPicker
          {...sliderEvents}
          color={layer.fill}
          label={outline ? 'Line color' : 'Fill color'}
          onChange={(fill) => onChange((current) => ({ ...current, fill }))}
        />
      ) : null}
      <PropertySlider
        {...sliderEvents}
        label="Shape opacity"
        maximum={1}
        minimum={0}
        onChange={(opacity) => onChange((current) => ({ ...current, opacity }))}
        value={layer.opacity}
        valueLabel={`${Math.round(layer.opacity * 100)}%`}
      />
      {layer.shape === 'svg' ? (
        <Text style={styles.hint}>
          Imported SVGs keep their embedded fills and outlines. Paths using currentColor follow
          the fill color above; opacity and shadow apply to the whole artwork.
        </Text>
      ) : (
        <>
          <Text style={styles.label}>{outline ? 'Line style' : 'Border'}</Text>
          <View style={styles.choices}>
            <ChoiceChip
              active={!borderEnabled}
              label="None"
              onPress={() => onChange((current) => ({
                ...current,
                strokeOpacity: 0,
                strokeWidth: 0,
              }))}
            />
            {(['solid', 'dashed', 'dotted'] as const).map((strokeStyle) => (
              <ChoiceChip
                active={borderEnabled && layer.strokeStyle === strokeStyle}
                key={strokeStyle}
                label={strokeStyle}
                onPress={() => onChange((current) => ({
                  ...current,
                  strokeOpacity: current.strokeOpacity > 0 ? current.strokeOpacity : 1,
                  strokeStyle,
                  strokeWidth: current.strokeWidth > 0 ? current.strokeWidth : 2,
                }))}
              />
            ))}
          </View>
          {borderEnabled ? (
            <>
              <PropertySlider
                {...sliderEvents}
                label={outline ? 'Line weight' : 'Border thickness'}
                maximum={40}
                minimum={0}
                onChange={(strokeWidth) => onChange((current) => ({ ...current, strokeWidth }))}
                value={layer.strokeWidth}
                valueLabel={`${layer.strokeWidth.toFixed(1)} px`}
              />
              <PropertySlider
                {...sliderEvents}
                label={outline ? 'Line opacity' : 'Border opacity'}
                maximum={1}
                minimum={0}
                onChange={(strokeOpacity) => onChange((current) => ({ ...current, strokeOpacity }))}
                value={layer.strokeOpacity}
                valueLabel={`${Math.round(layer.strokeOpacity * 100)}%`}
              />
              {!outline ? (
                <ColorPicker
                  {...sliderEvents}
                  color={layer.stroke}
                  label="Border color"
                  onChange={(stroke) => onChange((current) => ({ ...current, stroke }))}
                />
              ) : null}
            </>
          ) : null}
        </>
      )}
      <ShadowStyleControls
        {...sliderEvents}
        shadow={layer.shadow}
        onChange={(updater) => onChange((current) => ({ ...current, shadow: updater(current.shadow) }))}
      />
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
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 16 },
});
