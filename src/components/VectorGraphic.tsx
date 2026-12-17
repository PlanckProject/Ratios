import React, { useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SHAPES, type BuiltInShape } from '../constants/shapes';
import type { LayerShadow, ShapeLayer } from '../types/collage';
import { shapeStyleOutsets } from '../utils/shapeStyle';
import { RenderErrorBoundary, RenderErrorMessage } from './RenderErrorBoundary';

interface VectorGraphicProps {
  shape?: BuiltInShape;
  xml?: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  strokeStyle?: ShapeLayer['strokeStyle'];
  strokeOpacity?: number;
  shadow?: LayerShadow;
  scale?: number;
  onReady?: () => void;
  onError?: (message: string) => void;
  showStatus?: boolean;
}

export function VectorGraphic(props: VectorGraphicProps): React.JSX.Element {
  return (
    <RenderErrorBoundary
      key={props.xml ?? props.shape}
      kind="SVG"
      onError={props.onError}
      showStatus={props.showStatus}
    >
      <VectorContent {...props} />
    </RenderErrorBoundary>
  );
}

function VectorContent({
  shape = 'rectangle',
  xml,
  fill,
  stroke = 'none',
  strokeWidth,
  strokeStyle = 'solid',
  strokeOpacity = 1,
  shadow,
  scale = 1,
  onReady,
  onError,
  showStatus = true,
}: VectorGraphicProps): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const filterId = `shadow${useId().replace(/\W/g, '')}`;
  const failure = useRef<string | null>(null);
  const mounted = useRef(true);
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const { default: Svg, Defs, Filter, FeDropShadow, G, Path, Rect, SvgXml }: typeof import('react-native-svg') = require('react-native-svg');
  if (error) {
    return showStatus ? <RenderErrorMessage kind="SVG" message={error} /> : null;
  }
  const ready = () => {
    if (!failure.current) {
      callbacks.current.onReady?.();
    }
  };
  const definition = SHAPES[shape];
  const outline = xml === undefined && definition.outline;
  const thickness = xml === undefined ? (strokeWidth ?? (outline ? 2 : 0)) : 0;
  const outsets = shapeStyleOutsets(thickness, shadow);
  const paddingX = outsets.x * scale;
  const paddingY = outsets.y * scale;
  const width = size.width + paddingX * 2;
  const height = size.height + paddingY * 2;
  const strokeSize = thickness * scale;
  const frameStroke = Math.min(strokeSize, size.width, size.height);
  const paint = {
    fill: outline ? 'none' : fill,
    stroke: outline ? fill : stroke,
    strokeWidth: strokeSize,
    strokeOpacity,
    strokeDasharray: strokeSize <= 0 ? undefined
      : strokeStyle === 'dashed' ? [strokeSize * 4, strokeSize * 2]
        : strokeStyle === 'dotted' ? [0.01, strokeSize * 2.5] : undefined,
    strokeLinecap: outline || strokeStyle === 'dotted' ? 'round' as const : 'butt' as const,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  return (
    <View
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setSize((current) => current.width === nextWidth && current.height === nextHeight
          ? current : { width: nextWidth, height: nextHeight });
      }}
      style={styles.frame}
    >
      {size.width > 0 && size.height > 0 ? (
        <Svg
          height={height}
          onLayout={ready}
          style={{ position: 'absolute', left: -paddingX, top: -paddingY }}
          width={width}
        >
          {shadow && shadow.opacity > 0 ? (
            <Defs>
              <Filter filterUnits="userSpaceOnUse" height={height} id={filterId} width={width} x={0} y={0}>
                <FeDropShadow
                  dx={shadow.offsetX * scale}
                  dy={shadow.offsetY * scale}
                  floodColor={shadow.color}
                  floodOpacity={shadow.opacity}
                  stdDeviation={shadow.radius * scale / 2}
                />
              </Filter>
            </Defs>
          ) : null}
          <G filter={shadow && shadow.opacity > 0 ? `url(#${filterId})` : undefined}>
            <G transform={`translate(${paddingX} ${paddingY})`}>
              {xml !== undefined ? (
                <SvgXml
                  color={fill}
                  height={size.height}
                  onError={(renderError) => {
                    const message = renderError instanceof Error ? renderError.message : 'The SVG could not be parsed.';
                    failure.current = message;
                    void Promise.resolve().then(() => {
                      if (mounted.current) {
                        console.warn('Unable to render SVG', message);
                        setError(message);
                        callbacks.current.onError?.(message);
                      }
                    });
                  }}
                  preserveAspectRatio="none"
                  width={size.width}
                  xml={xml}
                />
              ) : shape === 'rectangle' || shape === 'rounded' || shape === 'circle' ? (
                <Rect
                  {...paint}
                  height={Math.max(0, size.height - frameStroke)}
                  rx={shape === 'circle' ? Math.min(size.width, size.height) / 2
                    : shape === 'rounded' ? Math.max(0, 18 * scale - frameStroke / 2) : 0}
                  strokeWidth={frameStroke}
                  width={Math.max(0, size.width - frameStroke)}
                  x={frameStroke / 2}
                  y={frameStroke / 2}
                />
              ) : (
                <Svg
                  height={size.height}
                  preserveAspectRatio="none"
                  style={styles.vector}
                  viewBox={definition.viewBox ?? '0 0 100 100'}
                  width={size.width}
                >
                  <Path
                    {...paint}
                    d={definition.path}
                    fillRule={definition.category === 'frames' ? 'evenodd' : 'nonzero'}
                  />
                </Svg>
              )}
            </G>
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: '100%', overflow: 'visible', width: '100%' },
  vector: { overflow: 'visible' },
});
