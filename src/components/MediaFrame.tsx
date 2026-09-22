import React, { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { MediaLayer } from '../types/collage';
import { borderOutset, roundedBorderDots } from '../utils/mediaStyle';

export function MediaFrame({
  frame,
  scale,
  children,
}: React.PropsWithChildren<{ frame: MediaLayer['frame']; scale: number }>): React.JSX.Element {
  const radius = frame.shape === 'circle' ? 99999
    : frame.shape === 'rounded' ? frame.borderRadius * scale : 0;
  const thickness = frame.borderWidth * scale;
  const outset = borderOutset(frame) * scale;
  const bounds = { bottom: -outset, left: -outset, right: -outset, top: -outset };
  const borderRadius = radius + outset;
  return (
    <View style={styles.frame}>
      {frame.shadow.opacity > 0 ? (
        <View
          collapsable={false}
          pointerEvents="none"
          style={[
            styles.overlay,
            bounds,
            {
              borderRadius,
              opacity: frame.shadow.opacity,
              boxShadow: [{
                offsetX: frame.shadow.offsetX * scale,
                offsetY: frame.shadow.offsetY * scale,
                blurRadius: frame.shadow.radius * scale,
                color: frame.shadow.color,
              }],
            },
          ]}
        />
      ) : null}
      <View style={[styles.clip, { borderRadius: radius }]}>{children}</View>
      {thickness > 0 && frame.borderOpacity > 0 ? (
        frame.borderStyle === 'round-dots' ? (
          <RoundDotBorder
            color={frame.borderColor}
            diameter={thickness}
            gap={frame.borderSpacing * scale}
            radius={borderRadius}
            style={[styles.overlay, bounds, { opacity: frame.borderOpacity }]}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              styles.overlay,
              bounds,
              {
                borderColor: frame.borderColor,
                borderRadius,
                borderStyle: frame.borderStyle,
                borderWidth: thickness,
                opacity: frame.borderOpacity,
              },
            ]}
          />
        )
      ) : null}
    </View>
  );
}

const RoundDotBorder = memo(function RoundDotBorder({
  color,
  diameter,
  gap,
  radius,
  style,
}: {
  color: string;
  diameter: number;
  gap: number;
  radius: number;
  style: StyleProp<ViewStyle>;
}): React.JSX.Element {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dots = useMemo(
    () => roundedBorderDots(size.width, size.height, radius, diameter, gap),
    [diameter, gap, radius, size.height, size.width],
  );
  return (
    <View
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize((current) => current.width === width && current.height === height
          ? current : { width, height });
      }}
      pointerEvents="none"
      style={style}
    >
      {dots.map((dot, index) => (
        <View
          key={index}
          style={{
            backgroundColor: color,
            borderRadius: dot.size / 2,
            height: dot.size,
            left: dot.x,
            position: 'absolute',
            top: dot.y,
            width: dot.size,
          }}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { height: '100%', width: '100%' },
  clip: { height: '100%', overflow: 'hidden', width: '100%' },
  overlay: { position: 'absolute' },
});
