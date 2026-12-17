import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SHAPES, SHAPE_ARTWORK_LICENSE, SHAPE_CATEGORIES, SHAPE_IDS, type BuiltInShape } from '../constants/shapes';
import { colors, radius } from '../constants/theme';
import { VectorGraphic } from './VectorGraphic';

function previewSize(aspectRatio = 1) {
  return aspectRatio < 1
    ? { width: 48 * aspectRatio, height: 48 }
    : { width: 48, height: 48 / aspectRatio };
}

export function ShapePicker({
  selected,
  onSelect,
  onImportSvg,
}: {
  selected?: string;
  onSelect: (shape: BuiltInShape) => void;
  onImportSvg: () => void;
}): React.JSX.Element {
  const [showCredits, setShowCredits] = useState(false);
  return (
    <>
      {SHAPE_CATEGORIES.map(({ id: category, label }) => (
        <View key={category}>
          <Text style={styles.heading}>{label}</Text>
          <View style={styles.grid}>
            {SHAPE_IDS.filter((id) => SHAPES[id].category === category).map((id) => (
              <Pressable
                accessibilityLabel={`Select ${SHAPES[id].label}`}
                accessibilityRole="button"
                accessibilityState={{ selected: selected === id }}
                key={id}
                onPress={() => onSelect(id)}
                style={({ pressed }) => [
                  styles.option, selected === id && styles.selected, pressed && styles.pressed,
                ]}
              >
                <View pointerEvents="none" style={previewSize(SHAPES[id].aspectRatio)}>
                  <VectorGraphic fill={selected === id ? colors.accent : colors.text} shape={id} />
                </View>
                <Text style={styles.label}>{SHAPES[id].label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={onImportSvg} style={styles.import}>
        <Ionicons color={colors.accent} name="document-outline" size={22} />
        <Text style={styles.importText}>Import SVG</Text>
        <Ionicons color={colors.accent} name="add" size={20} />
      </Pressable>
      <Text style={styles.hint}>Use a self-contained SVG up to 64 KB, without scripts or external resources.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showCredits }}
        onPress={() => setShowCredits((visible) => !visible)}
        style={styles.credits}
      >
        <Text style={styles.hint}>Artwork credits {showCredits ? '-' : '+'}</Text>
      </Pressable>
      {showCredits ? <Text selectable style={styles.hint}>{SHAPE_ARTWORK_LICENSE}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 12, marginTop: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    justifyContent: 'space-between',
    minHeight: 98,
    padding: 12,
    width: '30%',
  },
  selected: { borderColor: colors.accent },
  label: { color: colors.text, fontSize: 10, fontWeight: '600', marginTop: 9, textAlign: 'center' },
  import: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  importText: { color: colors.accent, flex: 1, fontSize: 14, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: 11, lineHeight: 17, marginTop: 10 },
  credits: { justifyContent: 'center', minHeight: 44 },
  pressed: { opacity: 0.75 },
});
