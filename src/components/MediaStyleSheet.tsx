import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../constants/theme';
import type { MediaLayer } from '../types/collage';
import { ChoiceChip } from './ChoiceChip';
import { ColorPicker } from './ColorPicker';
import { PropertySlider } from './PropertySlider';
import { ShadowStyleControls } from './ShadowStyleControls';
import { VideoTrimControls } from './VideoTrimControls';

interface MediaStyleSheetProps {
  frame: MediaLayer['frame'];
  isVideo?: boolean;
  hasSource?: boolean;
  playback?: MediaLayer['playback'];
  sourceDurationMs?: number;
  onPlaybackChange?: (
    updater: (playback: MediaLayer['playback']) => MediaLayer['playback'],
    previewMs?: number,
  ) => void;
  onChange: (updater: (frame: MediaLayer['frame']) => MediaLayer['frame']) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}

export function MediaStyleSheet({
  frame,
  isVideo = false,
  hasSource = false,
  playback,
  sourceDurationMs,
  onPlaybackChange,
  onChange,
  onChangeStart,
  onChangeEnd,
}: MediaStyleSheetProps): React.JSX.Element {
  const sliderEvents = { onChangeStart, onChangeEnd };
  const cornersEnabled = frame.shape !== 'rectangle' || frame.borderRadius > 0;
  const borderEnabled = frame.borderWidth > 0 && frame.borderOpacity > 0;
  return (
    <>
      {isVideo && playback && onPlaybackChange ? (
        <VideoTrimControls
          {...sliderEvents}
          durationMs={sourceDurationMs}
          hasSource={hasSource}
          onChange={onPlaybackChange}
          playback={playback}
        />
      ) : null}
      <Text style={styles.label}>Corners</Text>
      <View style={styles.choices}>
        <ChoiceChip
          active={!cornersEnabled}
          label="None"
          onPress={() => onChange((current) => ({
            ...current,
            borderRadius: 0,
            shape: 'rectangle',
          }))}
        />
        <ChoiceChip
          active={cornersEnabled && frame.shape === 'rounded'}
          label="Rounded"
          onPress={() => onChange((current) => ({
            ...current,
            borderRadius: current.borderRadius > 0 ? current.borderRadius : 18,
            shape: 'rounded',
          }))}
        />
        <ChoiceChip
          active={frame.shape === 'circle'}
          label="Circle"
          onPress={() => onChange((current) => ({ ...current, shape: 'circle' }))}
        />
      </View>
      {frame.shape === 'rounded' ? (
        <PropertySlider
          {...sliderEvents}
          label="Corner radius"
          maximum={160}
          minimum={0}
          onChange={(borderRadius) => onChange((current) => ({ ...current, borderRadius }))}
          value={frame.borderRadius}
          valueLabel={`${Math.round(frame.borderRadius)} px`}
        />
      ) : null}
      <Text style={styles.label}>Border</Text>
      <View style={styles.choices}>
        <ChoiceChip
          active={!borderEnabled}
          label="None"
          onPress={() => onChange((current) => ({
            ...current,
            borderOpacity: 0,
            borderWidth: 0,
          }))}
        />
        {(['solid', 'dashed', 'dotted', 'round-dots'] as const).map((borderStyle) => (
          <ChoiceChip
            active={borderEnabled && frame.borderStyle === borderStyle}
            key={borderStyle}
            label={borderStyle === 'round-dots' ? 'Round dots' : borderStyle}
            onPress={() => onChange((current) => ({
              ...current,
              borderOpacity: current.borderOpacity > 0 ? current.borderOpacity : 1,
              borderStyle,
              borderWidth: current.borderWidth > 0 ? current.borderWidth : 2,
            }))}
          />
        ))}
      </View>
      {borderEnabled ? (
        <>
          <PropertySlider
            {...sliderEvents}
            label="Thickness"
            maximum={40}
            minimum={0}
            onChange={(borderWidth) => onChange((current) => ({ ...current, borderWidth }))}
            value={frame.borderWidth}
            valueLabel={`${frame.borderWidth.toFixed(1)} px`}
          />
          <Text style={styles.label}>Border placement</Text>
          <View style={styles.choices}>
            {(['inside', 'center', 'outside'] as const).map((borderPosition) => (
              <ChoiceChip
                active={frame.borderPosition === borderPosition}
                key={borderPosition}
                label={borderPosition === 'center' ? 'On edge' : borderPosition}
                onPress={() => onChange((current) => ({ ...current, borderPosition }))}
              />
            ))}
          </View>
          {frame.borderStyle === 'round-dots' ? (
            <>
              <PropertySlider
                {...sliderEvents}
                label="Dot spacing"
                maximum={40}
                minimum={0}
                onChange={(borderSpacing) => onChange((current) => ({ ...current, borderSpacing }))}
                value={frame.borderSpacing}
                valueLabel={`${frame.borderSpacing.toFixed(1)} px`}
              />
              <Text style={styles.hint}>Dot density is capped to keep live rendering responsive.</Text>
            </>
          ) : null}
          <PropertySlider
            {...sliderEvents}
            label="Border opacity"
            maximum={1}
            minimum={0}
            onChange={(borderOpacity) => onChange((current) => ({ ...current, borderOpacity }))}
            value={frame.borderOpacity}
            valueLabel={`${Math.round(frame.borderOpacity * 100)}%`}
          />
          <ColorPicker
            {...sliderEvents}
            color={frame.borderColor}
            label="Border color"
            onChange={(borderColor) => onChange((current) => ({ ...current, borderColor }))}
          />
        </>
      ) : null}
      <ShadowStyleControls
        {...sliderEvents}
        shadow={frame.shadow}
        onChange={(updater) => onChange((current) => ({
          ...current,
          shadow: updater(current.shadow),
        }))}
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
  hint: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 6 },
});
