import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import React, { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  PanResponder,
  Platform,
  Pressable,
  requireNativeComponent,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
  type ViewProps,
} from 'react-native';

import { ASPECT_RATIOS } from '../constants/ratios';
import { colors, radius } from '../constants/theme';
import type {
  CollageDocument,
  CollageLayer,
  LayerTransform,
  MediaLayer,
  ShapeLayer,
  TextLayer,
} from '../types/collage';
import {
  clampLayerPosition,
  getLayerBounds,
  getLayerRenderBounds,
  resizeLayerByCorner,
  type ResizeCorner,
  type SnapGuide,
  type TransformMode,
} from '../utils/collage';
import {
  isVideoLayer,
  mediaRenderKey,
  playbackTime,
  resolveVideoTrim,
  setClockRunning,
  textAnimationPhase,
  videoTimeMs,
  type PlaybackClock,
  type MediaRenderState,
  type MediaStatusListener,
  type VideoDurationListener,
} from '../utils/playback';
import { shapeContentEqual } from '../utils/shapeStyle';
import { MediaFrame } from './MediaFrame';
import { RenderErrorBoundary, RenderErrorMessage } from './RenderErrorBoundary';
import { VectorGraphic } from './VectorGraphic';

const VideoPlaybackContext = React.createContext<{
  clock?: PlaybackClock;
  onStatusChange?: MediaStatusListener;
  onVideoDuration?: VideoDurationListener;
  videoScrubPreview?: { layerId: string; timeMs: number } | null;
  showStatus: boolean;
  videoOwners?: ReadonlyMap<string, number>;
  videoSourcePrefix?: string;
  pageIndex?: number;
}>({ showStatus: true });

const AndroidVideoMirror = Platform.OS === 'android'
  ? requireNativeComponent<ViewProps & { sourceId: string }>('RatiosVideoMirror')
  : null;

interface CollageCanvasProps {
  document: CollageDocument;
  maxHeight?: number;
  pageIndex?: number;
  pageCount?: number;
  editable?: boolean;
  animate?: boolean;
  timelineMs?: number;
  videoFrameMs?: number;
  playbackClock?: PlaybackClock;
  videoOwners?: ReadonlyMap<string, number>;
  videoSourcePrefix?: string;
  onMediaStatusChange?: MediaStatusListener;
  onVideoDuration?: VideoDurationListener;
  videoScrubPreview?: { layerId: string; timeMs: number } | null;
  showMediaStatus?: boolean;
  selectedLayerId?: string | null;
  onSelectLayer?: (layerId: string | null) => void;
  onUpdateTransform?: (
    layerId: string, transform: LayerTransform, mode?: TransformMode,
  ) => LayerTransform | void;
  onTransformStart?: () => void;
  onTransformEnd?: () => void;
  onRequestFill?: (layerId: string) => void;
  onDuplicateLayer?: (layerId: string) => void;
  onDeleteLayer?: (layerId: string) => void;
  onToggleLock?: (layerId: string) => void;
  snapEnabled?: boolean;
  snapGuides?: readonly SnapGuide[];
  onToggleSnap?: () => void;
  onCanvasPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

interface CanvasSize {
  width: number;
  height: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export const CollageCanvas = memo(function CollageCanvas({
  document,
  maxHeight = 520,
  pageIndex = 0,
  pageCount: pageCountProp,
  editable = false,
  animate = false,
  timelineMs,
  videoFrameMs,
  playbackClock,
  videoOwners,
  videoSourcePrefix,
  onMediaStatusChange,
  onVideoDuration,
  videoScrubPreview,
  showMediaStatus = true,
  selectedLayerId,
  onSelectLayer,
  onUpdateTransform,
  onTransformStart,
  onTransformEnd,
  onRequestFill,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleLock,
  snapEnabled = false,
  snapGuides = [],
  onToggleSnap,
  onCanvasPress,
  style,
}: CollageCanvasProps): React.JSX.Element {
  const [availableWidth, setAvailableWidth] = useState(0);
  const ratio = ASPECT_RATIOS[document.canvas.aspectRatio];
  const resolvedPageCount = Math.max(1, pageCountProp ?? document.canvas.pageCount ?? 1);
  const resolvedPageIndex = clamp(pageIndex, 0, resolvedPageCount - 1);
  const videoContext = useMemo(() => ({
    clock: playbackClock,
    onStatusChange: onMediaStatusChange,
    onVideoDuration,
    videoScrubPreview,
    showStatus: showMediaStatus,
    videoOwners,
    videoSourcePrefix,
    pageIndex: resolvedPageIndex,
  }), [
    onMediaStatusChange,
    onVideoDuration,
    playbackClock,
    resolvedPageIndex,
    showMediaStatus,
    videoOwners,
    videoScrubPreview,
    videoSourcePrefix,
  ]);
  const canvasSize = useMemo<CanvasSize>(() => {
    if (!availableWidth) {
      return { width: 0, height: 0 };
    }
    const aspect = ratio.width / ratio.height;
    let width = availableWidth;
    let height = width / aspect;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * aspect;
    }
    return { width, height };
  }, [availableWidth, maxHeight, ratio.height, ratio.width]);

  const handleLayout = (event: LayoutChangeEvent) => {
    setAvailableWidth(event.nativeEvent.layout.width);
  };
  const pageLayers = useMemo(
    () =>
      document.layers.filter(
        (layer) =>
          layer.visible &&
          (layerIsOnPage(layer, resolvedPageIndex, ratio.width / ratio.height) ||
            (editable && layer.id === selectedLayerId)) &&
          (timelineMs === undefined ||
            (timelineMs >= layer.timing.startMs && timelineMs <= layer.timing.endMs)),
      ),
    [
      document.layers,
      editable,
      ratio.height,
      ratio.width,
      resolvedPageIndex,
      selectedLayerId,
      timelineMs,
    ],
  );

  return (
    <View onLayout={handleLayout} style={[styles.stage, style]}>
      {canvasSize.width > 0 ? (
        <View
          style={[
            styles.canvas,
            {
              height: canvasSize.height,
              width: canvasSize.width,
            },
          ]}
        >
          <View
            pointerEvents="none"
            style={[
              styles.canvasSurface,
              { backgroundColor: document.canvas.background.color },
            ]}
          >
            {document.canvas.background.type === 'image' &&
            document.canvas.background.source ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Image
                  blurRadius={document.canvas.background.blur}
                  resizeMode="cover"
                  source={{ uri: document.canvas.background.source.uri }}
                  style={styles.backgroundImage}
                />
              </View>
            ) : null}
            <VideoPlaybackContext.Provider value={videoContext}>
              {pageLayers.map((layer) => (
                <EditableLayer
                  animate={animate}
                  canvasSize={canvasSize}
                  key={layer.id}
                  layer={layer}
                  timelineMs={timelineMs}
                  videoFrameMs={videoFrameMs}
                  pageIndex={resolvedPageIndex}
                  selected={selectedLayerId === layer.id}
                />
              ))}
            </VideoPlaybackContext.Provider>
            {document.editor.showGrid ? <GridOverlay /> : null}
            {document.editor.showSafeArea ? (
              <View
                pointerEvents="none"
                style={[
                  styles.safeArea,
                  {
                    bottom: `${document.canvas.safeArea.bottom * 100}%`,
                    left: `${document.canvas.safeArea.left * 100}%`,
                    right: `${document.canvas.safeArea.right * 100}%`,
                    top: `${document.canvas.safeArea.top * 100}%`,
                  },
                ]}
              />
            ) : null}
            {editable ? snapGuides.map((guide) => {
              if (guide.axis === 'rotation') {
                return null;
              }
              const position = guide.axis === 'x'
                ? guide.position - resolvedPageIndex
                : guide.position;
              if (position < 0 || position > 1) {
                return null;
              }
              return (
                <View
                  key={`${guide.axis}-${guide.position}`}
                  pointerEvents="none"
                  style={[
                    styles.snapGuide,
                    guide.axis === 'x'
                      ? { bottom: 0, left: `${position * 100}%`, marginLeft: -1, top: 0, width: 2 }
                      : { height: 2, left: 0, marginTop: -1, right: 0, top: `${position * 100}%` },
                  ]}
                />
              );
            }) : null}
          </View>
          {editable ? (
            <View pointerEvents="box-none" style={styles.editorOverlay}>
              <Pressable
                onPress={() => {
                  onCanvasPress?.();
                  onSelectLayer?.(null);
                }}
                style={StyleSheet.absoluteFill}
              />
              {pageLayers.map((layer) => (
                <LayerChrome
                  canvasSize={canvasSize}
                  key={`chrome-${layer.id}`}
                  layer={layer}
                  pageCount={resolvedPageCount}
                  pageIndex={resolvedPageIndex}
                  selected={selectedLayerId === layer.id}
                  onRequestFill={onRequestFill}
                  onSelect={onSelectLayer}
                  onTransformEnd={onTransformEnd}
                  onTransformStart={onTransformStart}
                  onUpdateTransform={onUpdateTransform}
                />
              ))}
            </View>
          ) : null}
          {editable && selectedLayerId ? (
            <SelectionActions
              layer={document.layers.find((layer) => layer.id === selectedLayerId) ?? null}
              onDelete={onDeleteLayer}
              onDuplicate={onDuplicateLayer}
              onToggleLock={onToggleLock}
              onToggleSnap={onToggleSnap}
              snapEnabled={snapEnabled}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

function GridOverlay(): React.JSX.Element {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[1, 2].map((index) => (
        <React.Fragment key={index}>
          <View style={[styles.gridVertical, { left: `${(index / 3) * 100}%` }]} />
          <View style={[styles.gridHorizontal, { top: `${(index / 3) * 100}%` }]} />
        </React.Fragment>
      ))}
    </View>
  );
}

function layerIsOnPage(
  layer: CollageLayer,
  pageIndex: number,
  canvasAspect: number,
): boolean {
  const bounds = getLayerRenderBounds(layer, canvasAspect);
  return layer.visible && bounds.x + bounds.width > pageIndex && bounds.x < pageIndex + 1;
}

function layerFrameStyle(
  transform: LayerTransform,
  canvasSize: CanvasSize,
  pageIndex: number,
) {
  return {
    height: transform.height * canvasSize.height,
    left: (transform.x - pageIndex) * canvasSize.width,
    top: transform.y * canvasSize.height,
    width: transform.width * canvasSize.width,
  };
}

interface EditableLayerProps {
  layer: CollageLayer;
  canvasSize: CanvasSize;
  pageIndex: number;
  animate: boolean;
  timelineMs?: number;
  videoFrameMs?: number;
  selected: boolean;
}

const EditableLayer = memo(function EditableLayer({
  layer,
  canvasSize,
  pageIndex,
  animate,
  timelineMs,
  videoFrameMs,
  selected,
}: EditableLayerProps): React.JSX.Element | null {
  if (!selected && !layerIsOnPage(layer, pageIndex, canvasSize.width / canvasSize.height)) {
    return null;
  }

  return (
    <View
      needsOffscreenAlphaCompositing={layer.opacity > 0 && layer.opacity < 1}
      pointerEvents="none"
      style={[
        styles.layer,
        layerFrameStyle(layer.transform, canvasSize, pageIndex),
        {
          opacity: layer.opacity,
          transform: [
            { rotate: `${layer.transform.rotation}deg` },
            { scaleX: layer.transform.scaleX },
            { scaleY: layer.transform.scaleY },
          ],
          zIndex: layer.zIndex,
        },
      ]}
    >
      <LayerContent
        animate={animate}
        canvasWidth={canvasSize.width}
        layer={layer}
        timelineMs={timelineMs}
        videoFrameMs={videoFrameMs}
      />
    </View>
  );
});

interface LayerChromeProps {
  layer: CollageLayer;
  canvasSize: CanvasSize;
  pageIndex: number;
  pageCount: number;
  selected: boolean;
  onSelect?: (layerId: string | null) => void;
  onUpdateTransform?: (
    layerId: string, transform: LayerTransform, mode?: TransformMode,
  ) => LayerTransform | void;
  onTransformStart?: () => void;
  onTransformEnd?: () => void;
  onRequestFill?: (layerId: string) => void;
}

const LayerChrome = memo(function LayerChrome({
  layer,
  canvasSize,
  pageIndex,
  pageCount,
  selected,
  onSelect,
  onUpdateTransform,
  onTransformStart,
  onTransformEnd,
  onRequestFill,
}: LayerChromeProps): React.JSX.Element | null {
  const layerRef = useRef(layer);
  layerRef.current = layer;
  const callbacks = {
    onSelect,
    onUpdateTransform,
    onTransformStart,
    onTransformEnd,
    onRequestFill,
  };
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const origin = useRef(layer.transform);
  const pendingTransform = useRef<{ transform: LayerTransform; mode: TransformMode } | null>(null);
  const transformFrame = useRef<number | null>(null);
  const [transforming, setTransforming] = useState(false);
  const canDrag = selected && !layer.locked;

  const flushTransform = useCallback(() => {
    if (transformFrame.current !== null) {
      cancelAnimationFrame(transformFrame.current);
      transformFrame.current = null;
    }
    const pending = pendingTransform.current;
    pendingTransform.current = null;
    if (pending) {
      callbacksRef.current.onUpdateTransform?.(
        layerRef.current.id, pending.transform, pending.mode,
      );
    }
  }, []);

  const scheduleTransform = useCallback((transform: LayerTransform, mode: TransformMode) => {
    pendingTransform.current = { transform, mode };
    if (transformFrame.current === null) {
      transformFrame.current = requestAnimationFrame(flushTransform);
    }
  }, [flushTransform]);

  useEffect(
    () => () => {
      if (transformFrame.current !== null) {
        cancelAnimationFrame(transformFrame.current);
        transformFrame.current = null;
      }
      pendingTransform.current = null;
    },
    [],
  );

  const finishGesture = useCallback(() => {
    flushTransform();
    setTransforming(false);
    callbacksRef.current.onTransformEnd?.();
  }, [flushTransform]);

  const beginGesture = useCallback(() => {
    origin.current = { ...layerRef.current.transform };
    setTransforming(true);
    callbacksRef.current.onSelect?.(layerRef.current.id);
    callbacksRef.current.onTransformStart?.();
  }, []);

  const responders = useMemo(() => {
    if (!canDrag) {
      return null;
    }

    const delta = (gesture: PanResponderGestureState) => ({
      dx: gesture.dx / canvasSize.width,
      dy: gesture.dy / canvasSize.height,
    });

    const moveTo = (gesture: PanResponderGestureState) => {
      const { dx, dy } = delta(gesture);
      scheduleTransform(clampLayerPosition(
        {
          ...origin.current,
          x: origin.current.x + dx,
          y: origin.current.y + dy,
        },
        pageCount,
        canvasSize.width / canvasSize.height,
      ), 'move');
    };

    const move = PanResponder.create({
      onStartShouldSetPanResponder: (event) =>
        event.nativeEvent.touches.length === 1 && !layerRef.current.locked,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: beginGesture,
      onPanResponderMove: (_, gesture) => moveTo(gesture),
      onPanResponderRelease: (_, gesture) => {
        const { dx, dy } = delta(gesture);
        const current = layerRef.current;
        if (Math.abs(dx) + Math.abs(dy) > 0.004) {
          moveTo(gesture);
        } else if (current.type === 'media' && !current.source) {
          callbacksRef.current.onRequestFill?.(current.id);
        }
        finishGesture();
      },
      onPanResponderTerminate: finishGesture,
    });

    const resizeTo = (corner: ResizeCorner, gesture: PanResponderGestureState) => {
      const { dx, dy } = delta(gesture);
      const current = layerRef.current;
      scheduleTransform(resizeLayerByCorner(
        origin.current,
        corner,
        dx,
        dy,
        canvasSize.width / canvasSize.height,
        current.type === 'media' && current.crop.aspectRatio !== 'free',
      ), 'resize');
    };

    const createCorner = (corner: ResizeCorner) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !layerRef.current.locked,
        onStartShouldSetPanResponderCapture: () => !layerRef.current.locked,
        onMoveShouldSetPanResponder: () => !layerRef.current.locked,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: beginGesture,
        onPanResponderMove: (_, gesture) => resizeTo(corner, gesture),
        onPanResponderRelease: (_, gesture) => {
          resizeTo(corner, gesture);
          finishGesture();
        },
        onPanResponderTerminate: finishGesture,
      });

    const rotate = PanResponder.create({
      onStartShouldSetPanResponder: () => !layerRef.current.locked,
      onStartShouldSetPanResponderCapture: () => !layerRef.current.locked,
      onMoveShouldSetPanResponder: () => !layerRef.current.locked,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: beginGesture,
      onPanResponderMove: (_, gesture) => {
        const { dx } = delta(gesture);
        scheduleTransform({
          ...origin.current,
          rotation: origin.current.rotation + dx * 180,
        }, 'rotate');
      },
      onPanResponderRelease: (_, gesture) => {
        const { dx } = delta(gesture);
        scheduleTransform({
          ...origin.current,
          rotation: origin.current.rotation + dx * 180,
        }, 'rotate');
        finishGesture();
      },
      onPanResponderTerminate: finishGesture,
    });

    return {
      move,
      nw: createCorner('nw'),
      ne: createCorner('ne'),
      sw: createCorner('sw'),
      se: createCorner('se'),
      rotate,
    };
  }, [
    beginGesture,
    canDrag,
    canvasSize.height,
    canvasSize.width,
    finishGesture,
    pageCount,
    scheduleTransform,
  ]);

  if (
    !layer.visible ||
    (!selected && !transforming && !layerIsOnPage(layer, pageIndex, canvasSize.width / canvasSize.height))
  ) {
    return null;
  }

  const chromeBounds = getLayerBounds(
    { ...layer.transform, rotation: 0 },
    canvasSize.width / canvasSize.height,
  );

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.layerChrome,
        layerFrameStyle({ ...layer.transform, ...chromeBounds }, canvasSize, pageIndex),
        {
          transform: [{ rotate: `${layer.transform.rotation}deg` }],
          zIndex: selected ? 10000 + layer.zIndex : layer.zIndex,
        },
      ]}
    >
      {responders ? (
        <View
          collapsable={false}
          {...responders.move.panHandlers}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <Pressable
          onPress={() => {
            onSelect?.(layer.id);
            if (layer.type === 'media' && !layer.source && !layer.locked) {
              onRequestFill?.(layer.id);
            }
          }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {selected ? (
        <>
          <View pointerEvents="none" style={styles.selectionBorder} />
          {responders ? (
            <>
              <View
                {...responders.nw.panHandlers}
                hitSlop={12}
                style={[styles.handleHit, styles.handleHitTopLeft]}
              >
                <View pointerEvents="none" style={styles.handleKnob} />
              </View>
              <View
                {...responders.ne.panHandlers}
                hitSlop={12}
                style={[styles.handleHit, styles.handleHitTopRight]}
              >
                <View pointerEvents="none" style={styles.handleKnob} />
              </View>
              <View
                {...responders.sw.panHandlers}
                hitSlop={12}
                style={[styles.handleHit, styles.handleHitBottomLeft]}
              >
                <View pointerEvents="none" style={styles.handleKnob} />
              </View>
              <View
                {...responders.se.panHandlers}
                hitSlop={12}
                style={[styles.handleHit, styles.handleHitBottomRight]}
              >
                <View pointerEvents="none" style={styles.handleKnob} />
              </View>
              <View pointerEvents="none" style={styles.rotationStem} />
              <View
                {...responders.rotate.panHandlers}
                hitSlop={12}
                style={[styles.handleHit, styles.handleHitRotation]}
              >
                <View pointerEvents="none" style={styles.handleKnob} />
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
});

function SelectionActions({
  layer,
  onDelete,
  onDuplicate,
  onToggleLock,
  onToggleSnap,
  snapEnabled,
}: {
  layer: CollageLayer | null;
  onDelete?: (layerId: string) => void;
  onDuplicate?: (layerId: string) => void;
  onToggleLock?: (layerId: string) => void;
  onToggleSnap?: () => void;
  snapEnabled: boolean;
}): React.JSX.Element | null {
  if (!layer) {
    return null;
  }

  return (
    <Animated.View style={styles.contextPill}>
      <Pressable
        accessibilityLabel="Delete layer"
        hitSlop={8}
        onPress={() => onDelete?.(layer.id)}
        style={styles.contextAction}
      >
        <Ionicons color={colors.accentInk} name="trash-outline" size={18} />
      </Pressable>
      <Pressable
        accessibilityLabel={snapEnabled ? 'Disable snapping' : 'Enable snapping'}
        hitSlop={8}
        onPress={onToggleSnap}
        style={[styles.contextAction, snapEnabled && styles.contextActionActive]}
      >
        <Ionicons color={colors.accentInk} name="magnet-outline" size={18} />
      </Pressable>
      <Pressable
        accessibilityLabel="Duplicate layer"
        hitSlop={8}
        onPress={() => onDuplicate?.(layer.id)}
        style={styles.contextAction}
      >
        <Ionicons color={colors.accentInk} name="copy-outline" size={18} />
      </Pressable>
      <Pressable
        accessibilityLabel={layer.locked ? 'Unlock layer' : 'Lock layer'}
        hitSlop={8}
        onPress={() => onToggleLock?.(layer.id)}
        style={styles.contextAction}
      >
        <Ionicons
          color={colors.accentInk}
          name={layer.locked ? 'lock-closed' : 'lock-open-outline'}
          size={18}
        />
      </Pressable>
    </Animated.View>
  );
}

const LayerContent = memo(function LayerContent({
  layer,
  animate,
  canvasWidth,
  timelineMs,
  videoFrameMs,
}: {
  layer: CollageLayer;
  animate: boolean;
  canvasWidth: number;
  timelineMs?: number;
  videoFrameMs?: number;
}): React.JSX.Element {
  if (layer.type === 'media') {
    return (
      <MediaLayerContent
        animate={animate}
        canvasWidth={canvasWidth}
        layer={layer}
        timelineMs={timelineMs}
        videoFrameMs={videoFrameMs}
      />
    );
  }
  if (layer.type === 'text') {
    return (
      <TextLayerContent
        animate={animate}
        canvasWidth={canvasWidth}
        layer={layer}
        timelineMs={timelineMs}
      />
    );
  }
  return <ShapeLayerContent canvasWidth={canvasWidth} layer={layer} />;
}, (previous, next) => {
  if (
    previous.animate !== next.animate ||
    previous.canvasWidth !== next.canvasWidth ||
    previous.timelineMs !== next.timelineMs ||
    previous.videoFrameMs !== next.videoFrameMs
  ) {
    return false;
  }
  const before = previous.layer;
  const after = next.layer;
  if (before === after) {
    return true;
  }
  if (before.type === 'media' && after.type === 'media') {
    return before.source === after.source &&
      before.mediaKind === after.mediaKind &&
      before.fit === after.fit &&
      before.crop === after.crop &&
      before.frame === after.frame &&
      before.playback === after.playback &&
      before.timing === after.timing;
  }
  if (before.type === 'text' && after.type === 'text') {
    return before.text === after.text &&
      before.style === after.style &&
      before.animations === after.animations &&
      before.timing === after.timing;
  }
  return before.type === 'shape' && after.type === 'shape' &&
    shapeContentEqual(before, after);
});

function MediaLayerContent({
  layer,
  animate,
  canvasWidth,
  timelineMs,
  videoFrameMs,
}: {
  layer: MediaLayer;
  animate: boolean;
  canvasWidth: number;
  timelineMs?: number;
  videoFrameMs?: number;
}): React.JSX.Element {
  const { onStatusChange, showStatus, videoOwners, videoSourcePrefix, pageIndex } =
    useContext(VideoPlaybackContext);
  const owner = videoOwners?.get(layer.id);
  const sourceId = videoSourcePrefix ? `${videoSourcePrefix}-video-${layer.id}` : undefined;

  return (
    <MediaFrame frame={layer.frame} scale={canvasWidth / 390}>
      {!layer.source ? (
        <View style={styles.placeholder}>
          <View style={styles.placeholderPlus}>
            <Ionicons color={colors.text} name="add" size={26} />
          </View>
          <Text style={styles.placeholderText}>
            {layer.mediaKind === 'video' ? 'Add video' : 'Add media'}
          </Text>
        </View>
      ) : isVideoLayer(layer) ? (
        AndroidVideoMirror && sourceId && owner !== undefined && owner !== pageIndex ? (
          <AndroidVideoMirror sourceId={sourceId} style={videoCropStyle(layer)} />
        ) : <RenderErrorBoundary
          key={layer.source.uri}
          kind="video"
          onError={(message) => onStatusChange?.(
            layer.id, layer.source?.uri ?? '', { status: 'error', message },
          )}
          showStatus={showStatus}
        >
          <VideoLayerContent
            animate={animate}
            layer={layer}
            sourceId={sourceId}
            timelineMs={timelineMs ?? videoFrameMs}
          />
        </RenderErrorBoundary>
      ) : (
        <Image
          resizeMode={layer.fit === 'fill' ? 'stretch' : layer.fit}
          source={{ uri: layer.source.uri }}
          style={[
            styles.croppedMedia,
            {
              height: `${layer.crop.zoom * 100}%`,
              left: `${-(layer.crop.zoom - 1) * layer.crop.x * 100}%`,
              top: `${-(layer.crop.zoom - 1) * layer.crop.y * 100}%`,
              transform: [
                { scaleX: layer.crop.flipX ? -1 : 1 },
                { scaleY: layer.crop.flipY ? -1 : 1 },
              ],
              width: `${layer.crop.zoom * 100}%`,
            },
          ]}
        />
      )}
    </MediaFrame>
  );
}

function videoCropStyle(layer: MediaLayer): StyleProp<ViewStyle> {
  const { zoom, x, y, flipX, flipY } = layer.crop;
  return [
    styles.croppedMedia,
    {
      height: `${zoom * 100}%`,
      left: `${-(zoom - 1) * x * 100}%`,
      top: `${-(zoom - 1) * y * 100}%`,
      transform: [{ scaleX: flipX ? -1 : 1 }, { scaleY: flipY ? -1 : 1 }],
      width: `${zoom * 100}%`,
    },
  ];
}

function VideoError({ message }: { message: string }): React.JSX.Element {
  return (
    <View style={[styles.fill, styles.videoStatus]}>
      <Ionicons color={colors.white} name="alert-circle-outline" size={24} />
      <Text numberOfLines={3} style={styles.videoErrorText}>
        Unable to load video: {message}
      </Text>
    </View>
  );
}

function VideoLayerContent({
  layer,
  animate,
  sourceId,
  timelineMs,
}: {
  layer: MediaLayer;
  animate: boolean;
  sourceId?: string;
  timelineMs?: number;
}): React.JSX.Element {
  const { clock, onStatusChange, onVideoDuration, showStatus, videoScrubPreview } =
    useContext(VideoPlaybackContext);
  const scrubPreviewMs = videoScrubPreview?.layerId === layer.id
    ? videoScrubPreview.timeMs
    : undefined;
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [manualPlayback, setManualPlayback] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [firstFrameRendered, setFirstFrameRendered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSeekMs = useRef<number | null>(null);
  const lastPlaybackKey = useRef<string | null>(null);
  const lastTrimStart = useRef<number | null>(null);
  const wasScrubbing = useRef(false);
  const playbackStateRef = useRef({
    layer,
    animate,
    appActive,
    manualPlayback,
    timelineMs,
    scrubPreviewMs,
  });
  playbackStateRef.current = {
    layer,
    animate,
    appActive,
    manualPlayback,
    timelineMs,
    scrubPreviewMs,
  };
  const player = useVideoPlayer(null, (instance) => {
    if (Platform.OS === 'android') {
      instance.bufferOptions = {
        preferredForwardBufferDuration: 2,
        minBufferForPlayback: 0.25,
        maxBufferBytes: 12 * 1024 * 1024,
      };
    }
  });
  const sourceUri = layer.source?.uri ?? '';

  const reportError = useCallback((message: string) => {
    console.warn('Unable to load video', message);
    setError(message);
    setReady(false);
    onStatusChange?.(layer.id, sourceUri, { status: 'error', message });
  }, [layer.id, onStatusChange, sourceUri]);

  useEffect(() => {
    let active = true;
    const playingSubscription = player.addListener('playingChange', ({ isPlaying: nextPlaying }) => {
      if (active) {
        setIsPlaying(nextPlaying);
      }
    });
    const sourceLoadSubscription = player.addListener('sourceLoad', ({ duration }) => {
      if (active && Number.isFinite(duration) && duration > 0) {
        onVideoDuration?.(layer.id, sourceUri, Math.round(duration * 1000));
      }
    });
    const statusSubscription = player.addListener('statusChange', ({ status, error: playerError }) => {
      if (!active) {
        return;
      }
      setReady(status === 'readyToPlay');
      if (status === 'readyToPlay' && Number.isFinite(player.duration) && player.duration > 0) {
        onVideoDuration?.(layer.id, sourceUri, Math.round(player.duration * 1000));
      }
      if (status === 'error') {
        reportError(playerError?.message ?? 'This video could not be decoded.');
      }
    });
    const enforceTrimBounds = (currentMs: number, ended: boolean) => {
      const current = playbackStateRef.current;
      if (current.timelineMs !== undefined || current.scrubPreviewMs !== undefined) {
        return;
      }
      const durationMs = Number.isFinite(player.duration) && player.duration > 0
        ? player.duration * 1000
        : current.layer.source?.durationMs;
      if (!durationMs || durationMs <= 0) {
        return;
      }
      const trim = resolveVideoTrim(current.layer.playback, durationMs);
      if (!trim.isTrimmed) {
        return;
      }
      const shouldPlay = current.appActive && (current.animate || current.manualPlayback);
      if (ended || currentMs >= trim.endMs - 20) {
        if (current.layer.playback.loop && shouldPlay) {
          player.currentTime = trim.startMs / 1000;
          lastSeekMs.current = trim.startMs;
          if (!player.playing) {
            player.play();
          }
        } else {
          player.pause();
          const finalMs = Math.max(trim.startMs, trim.endMs - 1);
          player.currentTime = finalMs / 1000;
          lastSeekMs.current = finalMs;
          setManualPlayback(false);
        }
      } else if (currentMs < trim.startMs - 50) {
        player.currentTime = trim.startMs / 1000;
        lastSeekMs.current = trim.startMs;
      }
    };
    const timeUpdateSubscription = player.addListener('timeUpdate', ({ currentTime }) => {
      if (active) {
        enforceTrimBounds(currentTime * 1000, false);
      }
    });
    const playToEndSubscription = player.addListener('playToEnd', () => {
      if (active) {
        enforceTrimBounds(Number.POSITIVE_INFINITY, true);
      }
    });
    return () => {
      active = false;
      playingSubscription.remove();
      sourceLoadSubscription.remove();
      statusSubscription.remove();
      timeUpdateSubscription.remove();
      playToEndSubscription.remove();
    };
  }, [layer.id, onVideoDuration, player, reportError, sourceUri]);

  useEffect(() => {
    let active = true;
    let started = false;
    const handleAppState = (state: string) => {
      if (!active) {
        return;
      }
      const isActive = state === 'active';
      setAppActive(isActive);
      if (!isActive || started) {
        return;
      }
      started = true;
      onStatusChange?.(layer.id, sourceUri, { status: 'loading' });
      void player.replaceAsync(layer.source?.uri ?? null).catch((loadError: unknown) => {
        if (active) {
          reportError(
            loadError instanceof Error ? loadError.message : 'This video could not be opened.',
          );
        }
      });
    };
    const subscription = AppState.addEventListener('change', handleAppState);
    handleAppState(AppState.currentState ?? 'unknown');
    return () => {
      active = false;
      subscription.remove();
    };
  }, [layer.id, layer.source?.uri, onStatusChange, player, reportError, sourceUri]);

  useEffect(() => {
    if (!ready || player.status !== 'readyToPlay') {
      if (!appActive) {
        player.pause();
      }
      return;
    }
    const durationMs = Number.isFinite(player.duration) && player.duration > 0
      ? player.duration * 1000
      : layer.source?.durationMs;
    const trim = durationMs && durationMs > 0
      ? resolveVideoTrim(layer.playback, durationMs)
      : null;
    const isTrimmed = Boolean(trim?.isTrimmed);
    player.loop = !isTrimmed && layer.playback.loop;
    player.muted = layer.playback.muted;
    player.playbackRate = layer.playback.speed;
    const shouldPlay = timelineMs === undefined && scrubPreviewMs === undefined &&
      appActive && (animate || manualPlayback);
    player.timeUpdateEventInterval = isTrimmed && shouldPlay ? 0.05 : 0;

    const trimStartMs = layer.playback.trimStartMs;
    const playbackKey = [
      animate, appActive, firstFrameRendered, trimStartMs, layer.playback.trimEndMs,
      layer.playback.speed, layer.playback.loop,
    ].join(':');
    let seekMs: number | null = null;
    if (scrubPreviewMs !== undefined) {
      player.pause();
      const maxFrame = durationMs && durationMs > 0 ? Math.max(0, durationMs - 1) : scrubPreviewMs;
      seekMs = clamp(scrubPreviewMs, 0, maxFrame);
    } else if (timelineMs !== undefined) {
      player.pause();
      seekMs = videoTimeMs(layer, timelineMs, durationMs);
    } else if (wasScrubbing.current) {
      seekMs = videoTimeMs(layer, clock ? playbackTime(clock) : layer.timing.startMs, durationMs);
    } else if (clock && lastPlaybackKey.current !== playbackKey) {
      seekMs = videoTimeMs(layer, playbackTime(clock), durationMs);
    } else if (lastTrimStart.current !== trimStartMs) {
      seekMs = videoTimeMs(layer, layer.timing.startMs, durationMs);
    }
    if (seekMs !== null && lastSeekMs.current !== seekMs) {
      player.currentTime = seekMs / 1000;
      lastSeekMs.current = seekMs;
    }
    wasScrubbing.current = scrubPreviewMs !== undefined;
    lastPlaybackKey.current = playbackKey;
    lastTrimStart.current = trimStartMs;
    if (shouldPlay) {
      player.play();
    } else {
      player.pause();
    }
  }, [
    appActive,
    animate,
    clock,
    firstFrameRendered,
    layer.playback.loop,
    layer.playback.muted,
    layer.playback.speed,
    layer.playback.trimEndMs,
    layer.playback.trimStartMs,
    layer.source?.durationMs,
    layer.timing.startMs,
    player,
    manualPlayback,
    ready,
    scrubPreviewMs,
    timelineMs,
  ]);

  useEffect(() => {
    onStatusChange?.(layer.id, sourceUri, error
      ? { status: 'error', message: error }
      : { status: ready && firstFrameRendered ? 'ready' : 'loading' });
  }, [error, firstFrameRendered, layer.id, onStatusChange, ready, sourceUri]);

  if (error) {
    return showStatus ? <VideoError message={error} /> : <View style={styles.fill} />;
  }

  return (
    <View style={styles.fill}>
      <View collapsable={false} nativeID={sourceId} style={videoCropStyle(layer)}>
        <VideoView
          contentFit={layer.fit}
          nativeControls={false}
          onFirstFrameRender={() => setFirstFrameRendered(true)}
          player={player}
          surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
          style={StyleSheet.absoluteFill}
        />
      </View>
      {showStatus && !ready ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.videoStatus]}>
          <ActivityIndicator color={colors.white} />
        </View>
      ) : null}
      {showStatus && ready && !isPlaying && !animate && timelineMs === undefined && scrubPreviewMs === undefined ? (
        <Pressable
          accessibilityLabel="Play video"
          onPress={() => {
            try {
              setManualPlayback(true);
              const durationMs = Number.isFinite(player.duration) && player.duration > 0
                ? player.duration * 1000
                : layer.source?.durationMs;
              if (durationMs && durationMs > 0) {
                const trim = resolveVideoTrim(layer.playback, durationMs);
                const currentMs = player.currentTime * 1000;
                if (currentMs < trim.startMs - 50 || currentMs >= trim.endMs - 50) {
                  player.currentTime = trim.startMs / 1000;
                  lastSeekMs.current = trim.startMs;
                }
              }
              player.play();
            } catch (playError: unknown) {
              reportError(playError instanceof Error ? playError.message : 'Playback could not start.');
            }
          }}
          style={styles.videoPlayButton}
        >
          <Ionicons color={colors.white} name="play" size={22} />
        </Pressable>
      ) : null}
    </View>
  );
}

function TextLayerContent({
  layer,
  animate,
  canvasWidth,
  timelineMs,
}: {
  layer: TextLayer;
  animate: boolean;
  canvasWidth: number;
  timelineMs?: number;
}): React.JSX.Element {
  const { clock } = useContext(VideoPlaybackContext);
  const animation = layer.animations.loop ?? layer.animations.entrance;
  const initialProgress = animate && animation?.enabled && animation.type !== 'none'
    ? textAnimationPhase(animation, (clock ? playbackTime(clock) : 0) - layer.timing.startMs).progress
    : 1;
  const progress = useRef(new Animated.Value(initialProgress)).current;
  const [visibleText, setVisibleText] = useState(() =>
    animation?.type === 'typewriter' ? layer.text.slice(0, Math.ceil(layer.text.length * initialProgress)) : layer.text,
  );
  const deterministicProgress = useMemo(() => {
    if (
      timelineMs === undefined ||
      !animate ||
      !animation?.enabled ||
      animation.type === 'none'
    ) {
      return null;
    }
    return textAnimationPhase(animation, timelineMs - layer.timing.startMs).progress;
  }, [animate, animation, layer.timing.startMs, timelineMs]);

  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(1);
    setVisibleText(layer.text);
    if (
      timelineMs !== undefined ||
      !animate ||
      !animation?.enabled ||
      animation.type === 'none'
    ) {
      return;
    }

    let active = true;
    let appActive = AppState.currentState === 'active';
    let runner: Animated.CompositeAnimation | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const localClock: PlaybackClock = { elapsedMs: 0, startedAt: null };
    if (!clock) {
      setClockRunning(localClock, appActive);
    }
    const synchronize = () => {
      if (!active) {
        return;
      }
      runner?.stop();
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      const phase = textAnimationPhase(
        animation, playbackTime(clock ?? localClock) - layer.timing.startMs,
      );
      progress.setValue(phase.progress);
      if (animation.type === 'typewriter') {
        setVisibleText(layer.text.slice(0, Math.ceil(layer.text.length * phase.progress)));
      }
      if (phase.finished || !appActive) {
        return;
      }
      if (animation.type === 'typewriter') {
        timer = setTimeout(synchronize, Math.max(16,
          phase.delayMs || Math.min(100, animation.durationMs / Math.max(layer.text.length, 1)),
        ));
        return;
      }
      runner = Animated.sequence([
        Animated.delay(phase.delayMs),
        Animated.timing(progress, {
          duration: phase.durationMs,
          toValue: phase.target,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]);
      runner.start(({ finished }) => {
        runner = undefined;
        if (active && finished) {
          synchronize();
        }
      });
    };
    synchronize();
    const subscription = AppState.addEventListener('change', (state) => {
      appActive = state === 'active';
      if (!clock) {
        setClockRunning(localClock, appActive);
      }
      synchronize();
    });
    return () => {
      active = false;
      runner?.stop();
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      subscription.remove();
    };
  }, [animate, animation, clock, layer.text, layer.timing.startMs, progress, timelineMs]);

  const animatedStyle =
    deterministicProgress !== null
      ? animation?.type === 'rise'
        ? {
            opacity: deterministicProgress,
            transform: [{ translateY: 14 * (1 - deterministicProgress) }],
          }
        : animation?.type === 'pulse'
          ? {
              opacity: 0.72 + deterministicProgress * 0.28,
              transform: [{ scale: 0.96 + deterministicProgress * 0.08 }],
            }
          : animation?.type === 'fade'
            ? { opacity: deterministicProgress }
            : { opacity: 1 }
      : animation?.type === 'rise'
        ? {
            opacity: progress,
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }
        : animation?.type === 'pulse'
          ? {
              opacity: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.72, 1],
              }),
              transform: [
                {
                  scale: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.96, 1.04],
                  }),
                },
              ],
            }
          : { opacity: animation?.type === 'typewriter' ? 1 : progress };
  const renderedText =
    deterministicProgress !== null && animation?.type === 'typewriter'
      ? layer.text.slice(
          0,
          Math.min(
            layer.text.length,
            Math.ceil(layer.text.length * deterministicProgress),
          ),
        )
      : visibleText;
  const scale = canvasWidth / 390;

  return (
    <Animated.View style={[styles.textFrame, animatedStyle]}>
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.35}
        numberOfLines={6}
        style={{
          backgroundColor: layer.style.backgroundColor,
          borderRadius: layer.style.borderRadius * scale,
          color: layer.style.color,
          fontFamily: layer.style.fontFamily === 'System' ? undefined : layer.style.fontFamily,
          fontSize: layer.style.fontSize * scale,
          fontStyle: layer.style.fontStyle,
          fontWeight: layer.style.fontWeight,
          letterSpacing: layer.style.letterSpacing * scale,
          lineHeight: layer.style.lineHeight * scale,
          padding: layer.style.padding * scale,
          textAlign: layer.style.textAlign,
          textShadowColor: layer.style.shadow.color,
          textShadowOffset: {
            height: layer.style.shadow.offsetY,
            width: layer.style.shadow.offsetX,
          },
          textShadowRadius: layer.style.shadow.radius,
          textTransform: layer.style.textTransform,
        }}
      >
        {renderedText}
      </Text>
    </Animated.View>
  );
}

function ShapeLayerContent({
  layer, canvasWidth,
}: { layer: ShapeLayer; canvasWidth: number }): React.JSX.Element {
  const renderKey = mediaRenderKey(layer);
  return (
    <VectorLayerContent
      canvasWidth={canvasWidth}
      key={renderKey}
      layer={layer}
      sourceKey={renderKey}
    />
  );
}

function VectorLayerContent({
  canvasWidth,
  layer,
  sourceKey,
}: { canvasWidth: number; layer: ShapeLayer; sourceKey: string }): React.JSX.Element {
  const { onStatusChange, showStatus } = useContext(VideoPlaybackContext);
  const missing = layer.shape === 'svg' && !layer.svg;
  const status = useRef<MediaRenderState>(missing
    ? { status: 'error', message: 'SVG data is missing.' }
    : { status: 'loading' });
  const report = useCallback((next: MediaRenderState) => {
    status.current = next;
    onStatusChange?.(layer.id, sourceKey, next);
  }, [layer.id, onStatusChange, sourceKey]);
  useEffect(() => report(status.current), [report]);
  if (missing) {
    return showStatus
      ? <RenderErrorMessage kind="SVG" message="SVG data is missing." />
      : <View style={styles.fill} />;
  }
  return (
    <VectorGraphic
      fill={layer.fill}
      onError={(message) => report({ status: 'error', message })}
      onReady={() => report({ status: 'ready' })}
      scale={canvasWidth / 390}
      shadow={layer.shadow}
      shape={layer.shape === 'svg' ? undefined : layer.shape}
      showStatus={showStatus}
      stroke={layer.stroke}
      strokeOpacity={layer.strokeOpacity}
      strokeStyle={layer.strokeStyle}
      strokeWidth={layer.strokeWidth}
      xml={layer.svg}
    />
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  canvas: {
    elevation: 8,
    overflow: 'visible',
    position: 'relative',
    shadowColor: colors.black,
    shadowOffset: { height: 10, width: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
  },
  editorOverlay: {
    bottom: 0,
    left: 0,
    overflow: 'visible',
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 20,
  },
  canvasSurface: {
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  layer: {
    position: 'absolute',
  },
  layerChrome: {
    overflow: 'visible',
    position: 'absolute',
  },
  fill: {
    height: '100%',
    width: '100%',
  },
  backgroundImage: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  croppedMedia: {
    position: 'absolute',
  },
  placeholder: {
    alignItems: 'center',
    backgroundColor: '#CFCFCF',
    flex: 1,
    justifyContent: 'center',
  },
  placeholderPlus: {
    alignItems: 'center',
    backgroundColor: 'rgba(20,20,20,0.66)',
    borderRadius: radius.pill,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  placeholderText: {
    color: '#4A4A4A',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 6,
  },
  videoPlayButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: radius.pill,
    height: 52,
    justifyContent: 'center',
    left: '50%',
    marginLeft: -26,
    marginTop: -26,
    position: 'absolute',
    top: '50%',
    width: 52,
  },
  videoStatus: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    padding: 8,
  },
  videoErrorText: {
    color: colors.white,
    fontSize: 11,
    marginTop: 6,
    textAlign: 'center',
  },
  textFrame: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  selectionBorder: {
    borderColor: colors.white,
    borderWidth: 1.5,
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  contextPill: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    elevation: 10,
    flexDirection: 'row',
    gap: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    position: 'absolute',
    right: 0,
    top: -48,
    zIndex: 40,
  },
  contextAction: {
    alignItems: 'center',
    borderRadius: radius.pill,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  contextActionActive: {
    backgroundColor: colors.accent,
  },
  handleHit: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    position: 'absolute',
    width: 44,
    zIndex: 30,
  },
  handleHitTopLeft: {
    left: -22,
    top: -22,
  },
  handleHitTopRight: {
    right: -22,
    top: -22,
  },
  handleHitBottomLeft: {
    bottom: -22,
    left: -22,
  },
  handleHitBottomRight: {
    bottom: -22,
    right: -22,
  },
  handleHitRotation: {
    left: '50%',
    marginLeft: -22,
    top: -58,
  },
  handleKnob: {
    backgroundColor: colors.white,
    borderColor: '#BDBDBD',
    borderRadius: 10,
    borderWidth: 1,
    elevation: 4,
    height: 18,
    width: 18,
  },
  rotationStem: {
    backgroundColor: colors.white,
    height: 18,
    left: '50%',
    marginLeft: StyleSheet.hairlineWidth / -2,
    position: 'absolute',
    top: -18,
    width: StyleSheet.hairlineWidth,
  },
  gridVertical: {
    backgroundColor: 'rgba(255,255,255,0.35)',
    bottom: 0,
    position: 'absolute',
    top: 0,
    width: StyleSheet.hairlineWidth,
  },
  gridHorizontal: {
    backgroundColor: 'rgba(255,255,255,0.35)',
    height: StyleSheet.hairlineWidth,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  safeArea: {
    borderColor: 'rgba(255,255,255,0.55)',
    borderStyle: 'dashed',
    borderWidth: 1,
    position: 'absolute',
  },
  snapGuide: {
    backgroundColor: colors.accent,
    position: 'absolute',
    zIndex: 20000,
  },
});
