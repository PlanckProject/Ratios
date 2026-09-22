import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius } from '../constants/theme';
import { hsvaToHex, parseHexColor } from '../utils/color';
import { useAppDialog } from './AppDialogs';
import { PropertySlider } from './PropertySlider';

const PRESETS = ['#FFFFFF', '#111111', '#DDFC72', '#FF9A7A', '#9DC5FF', '#D9B7FF'];
const HUES = Array.from({ length: 36 }, (_, index) =>
  hsvaToHex({ hue: index * 10, saturation: 1, value: 1, alpha: 1 }),
);

export function ColorPicker({
  color,
  label,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  color: string;
  label: string;
  onChange: (color: string) => void;
  onChangeStart: () => void;
  onChangeEnd: () => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState(color);
  const [hsva, setHsva] = useState(() => parseHexColor(color));
  const lastEmitted = useRef<string | null>(null);
  const showDialog = useAppDialog();
  useEffect(() => {
    setDraft(color);
    if (color !== lastEmitted.current) {
      setHsva(parseHexColor(color));
    }
  }, [color]);

  const chooseColor = (next: string) => {
    lastEmitted.current = next;
    setDraft(next);
    setHsva(parseHexColor(next));
    onChange(next);
  };

  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.presets}>
        {PRESETS.map((preset) => (
          <Pressable
            accessibilityLabel={`${label} ${preset}`}
            accessibilityRole="button"
            accessibilityState={{ selected: color.toUpperCase() === preset }}
            key={preset}
            onPress={() => chooseColor(preset)}
            style={[
              styles.swatch,
              { backgroundColor: preset },
              color.toUpperCase() === preset && styles.selected,
            ]}
          />
        ))}
      </View>
      <View style={styles.custom}>
        <View style={[styles.sample, { backgroundColor: color }]} />
        <TextInput
          accessibilityLabel={`Custom ${label.toLowerCase()}`}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={9}
          onChangeText={setDraft}
          onEndEditing={() => {
            if (draft === color) {
              return;
            }
            const next = draft.trim().toUpperCase();
            if (!parseHexColor(next)) {
              showDialog('Invalid color', 'Enter a hex color such as #DDFC72 or #DDFC7280 with transparency.');
              setDraft(color);
              return;
            }
            chooseColor(next);
          }}
          placeholder="#RRGGBB"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          style={styles.input}
          value={draft}
        />
      </View>
      {hsva ? (
        <>
          <View pointerEvents="none" style={styles.spectrum}>
            {HUES.map((hue) => <View key={hue} style={{ backgroundColor: hue, flex: 1 }} />)}
          </View>
          {([
            { key: 'hue', label: 'Hue', maximum: 360 },
            { key: 'saturation', label: 'Saturation', maximum: 1 },
            { key: 'value', label: 'Brightness', maximum: 1 },
            { key: 'alpha', label: 'Opacity', maximum: 1 },
          ] as const).map(({ key, label: propertyLabel, maximum }) => (
            <PropertySlider
              key={key}
              label={propertyLabel}
              maximum={maximum}
              minimum={0}
              onChange={(value) => {
                const next = { ...hsva, [key]: value };
                const hex = hsvaToHex(next);
                setHsva(next);
                setDraft(hex);
                lastEmitted.current = hex;
                onChange(hex);
              }}
              onChangeStart={onChangeStart}
              onChangeEnd={onChangeEnd}
              value={hsva[key]}
              valueLabel={key === 'hue' ? `${Math.round(hsva[key])} deg` : `${Math.round(hsva[key] * 100)}%`}
            />
          ))}
        </>
      ) : (
        <Text style={styles.hint}>Select a preset or enter a hex color to use the color sliders.</Text>
      )}
    </View>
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
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { borderColor: colors.border, borderRadius: radius.pill, borderWidth: 1, height: 44, width: 44 },
  selected: { borderColor: colors.accent, borderWidth: 3 },
  custom: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 12 },
  sample: { borderColor: colors.border, borderRadius: radius.sm, borderWidth: 1, height: 44, width: 44 },
  input: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  spectrum: { borderRadius: radius.pill, flexDirection: 'row', height: 10, marginTop: 18, overflow: 'hidden' },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 10 },
});
