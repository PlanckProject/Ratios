import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { ASPECT_RATIOS } from '../constants/ratios';
import { colors, radius } from '../constants/theme';
import type {
  CollageDocument,
  CollageLayer,
  LayerTransform,
} from '../types/collage';
import { getLayerRenderBounds, type SnapGuide, type TransformMode } from '../utils/collage';
import {
  mediaRenderKey,
  playbackTime,
  setClockRunning,
  type PlaybackClock,
  type VideoDurationListener,
} from '../utils/playback';
import { useHoldDrag } from '../utils/useHoldDrag';
import { CollageCanvas } from './CollageCanvas';
import { IconButton } from './IconButton';

interface PageStripProps {
  document: CollageDocument;
  pageOrder: number[];
  focusedPageIndex: number;
  selectedLayerId: string | null;
  previewing: boolean;
  onFocusPage: (pageIndex: number) => void;
  onSelectLayer: (layerId: string | null) => void;
  onUpdateTransform: (
    layerId: string, transform: LayerTransform, mode?: TransformMode,
  ) => LayerTransform | void;
  onTransformStart: () => void;
  onTransformEnd: () => void;
  onRequestFill: (layerId: string) => void;
  onDuplicateLayer: (layerId: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  snapEnabled: boolean;
  snapGuides: readonly SnapGuide[];
  onToggleSnap: () => void;
  onAddPage: () => void;
  onDeletePage: (pageIndex: number) => void;
  onReorderPages: (fromPageIndex: number, toDisplayIndex: number) => void;
  onVideoDuration?: VideoDurationListener;
  videoScrubPreview?: { layerId: string; timeMs: number } | null;
}

function distanceBetweenTouches(
  touches: readonly { pageX: number; pageY: number }[],
): number {
  const first = touches[0];
  const second = touches[1];
  if (!first || !second) {
    return 0;
  }
  return Math.hypot(second.pageX - first.pageX, second.pageY - first.pageY);
}

export function PageStrip({
  document,
  pageOrder,
  focusedPageIndex,
  selectedLayerId,
  previewing,
  onFocusPage,
  onSelectLayer,
  onUpdateTransform,
  onTransformStart,
  onTransformEnd,
  onRequestFill,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleLock,
  snapEnabled,
  snapGuides,
  onToggleSnap,
  onAddPage,
  onDeletePage,
  onReorderPages,
  onVideoDuration,
  videoScrubPreview,
}: PageStripProps): React.JSX.Element {
  const { width: windowWidth } = useWindowDimensions();
  const ratio = ASPECT_RATIOS[document.canvas.aspectRatio];
  const basePageWidth = Math.min(Math.max(windowWidth * 0.68, 220), 340);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const pinchStartZoom = useRef(1);
  const pinchStartDistance = useRef(0);
  const pageWidth = basePageWidth * zoom;
  const pageHeight = (pageWidth * ratio.height) / ratio.width;
  const pageCount = Math.max(1, document.canvas.pageCount ?? 1);
  const pageGap = 2;
  const sidePadding = Math.max(16, windowWidth / 2 - pageWidth / 2);
  const [transforming, setTransforming] = useState(false);
  const [reordering, setReordering] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const viewportWidth = useRef(windowWidth);
  const scrollOffset = useRef(0);
  const [visiblePages, setVisiblePages] = useState({
    first: 0,
    last: Math.ceil(windowWidth / (basePageWidth + pageGap)),
  });
  const lastTransform = useRef<LayerTransform | null>(null);
  const playbackClock = useRef<PlaybackClock>({ elapsedMs: 0, startedAt: null }).current;
  const previewState = useRef({ playing: false, projectId: document.id });
  const snappedRotation = snapGuides.find((guide) => guide.axis === 'rotation');
  const videoSourcePrefix = useId();
  const renderedPages = useMemo(() => pageOrder.filter((page, index) =>
    page === focusedPageIndex || (index >= visiblePages.first && index <= visiblePages.last),
  ), [focusedPageIndex, pageOrder, visiblePages]);

  const videoOwners = useMemo(() => {
    if (Platform.OS !== 'android' || renderedPages.length < 2) {
      return undefined;
    }
    const owners = new Map<string, number>();
    for (const layer of document.layers) {
      if (layer.type !== 'media' || !layer.visible || !mediaRenderKey(layer)) {
        continue;
      }
      const bounds = getLayerRenderBounds(layer, ratio.width / ratio.height);
      const owner = renderedPages.find((page) => bounds.x + bounds.width > page && bounds.x < page + 1);
      if (owner !== undefined) {
        owners.set(layer.id, owner);
      }
    }
    return owners;
  }, [document.layers, ratio.width, ratio.height, renderedPages]);

  useLayoutEffect(() => {
    if (previewState.current.projectId !== document.id ||
      (previewing && !previewState.current.playing && playbackTime(playbackClock) >= document.canvas.durationMs)) {
      playbackClock.elapsedMs = 0;
      playbackClock.startedAt = null;
    }
    previewState.current = { playing: previewing, projectId: document.id };
    setClockRunning(playbackClock, previewing && AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) => {
      setClockRunning(playbackClock, previewing && state === 'active');
    });
    return () => {
      subscription.remove();
      setClockRunning(playbackClock, false);
    };
  }, [document.canvas.durationMs, document.id, playbackClock, previewing]);

  const updateVisiblePages = useCallback((offset: number, width: number) => {
    const stride = pageWidth + pageGap;
    const first = Math.max(0, Math.floor((offset - sidePadding) / stride) - 1);
    const last = Math.min(
      pageOrder.length - 1,
      Math.floor((offset + width - sidePadding) / stride) + 1,
    );
    setVisiblePages((current) =>
      current.first === first && current.last === last ? current : { first, last },
    );
  }, [pageOrder.length, pageWidth, sidePadding]);

  useEffect(() => {
    updateVisiblePages(scrollOffset.current, viewportWidth.current);
  }, [updateVisiblePages]);

  const handleUpdateTransform = useCallback(
    (layerId: string, transform: LayerTransform, mode?: TransformMode) => {
      const applied = onUpdateTransform(layerId, transform, mode);
      lastTransform.current = applied ?? transform;
      return applied;
    },
    [onUpdateTransform],
  );

  const handleTransformStart = useCallback(() => {
    lastTransform.current = null;
    setTransforming(true);
    onTransformStart();
  }, [onTransformStart]);

  const handleTransformEnd = useCallback(() => {
    setTransforming(false);
    const transform = lastTransform.current;
    lastTransform.current = null;
    if (transform) {
      const center = transform.x + transform.width / 2;
      const page = Math.min(Math.max(Math.floor(center), 0), Math.ceil(pageCount) - 1);
      const displayIndex = pageOrder.indexOf(page);
      if (page !== focusedPageIndex && displayIndex >= 0) {
        onFocusPage(page);
        scrollRef.current?.scrollTo({
          animated: false,
          x: Math.max(
            0,
            sidePadding + displayIndex * (pageWidth + pageGap) +
              Math.min(Math.max(center - page, 0), 1) * pageWidth -
              viewportWidth.current / 2,
          ),
        });
      }
    }
    onTransformEnd();
  }, [focusedPageIndex, onFocusPage, onTransformEnd, pageCount, pageOrder, pageWidth, sidePadding]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffset.current = event.nativeEvent.contentOffset.x;
    viewportWidth.current = event.nativeEvent.layoutMeasurement.width;
    updateVisiblePages(scrollOffset.current, viewportWidth.current);
    const centerX =
      event.nativeEvent.contentOffset.x + event.nativeEvent.layoutMeasurement.width / 2;
    const displayIndex = Math.min(
      Math.max(
        Math.round((centerX - sidePadding - pageWidth / 2) / (pageWidth + pageGap)),
        0,
      ),
      pageOrder.length - 1,
    );
    const logicalPageIndex = pageOrder[displayIndex];
    if (logicalPageIndex !== undefined && logicalPageIndex !== focusedPageIndex) {
      onFocusPage(logicalPageIndex);
    }
  };

  const pinchResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (event) =>
          event.nativeEvent.touches.length >= 2,
        onPanResponderGrant: (event) => {
          pinchStartDistance.current = distanceBetweenTouches(
            event.nativeEvent.touches,
          );
          pinchStartZoom.current = zoomRef.current;
        },
        onPanResponderMove: (event) => {
          const currentDistance = distanceBetweenTouches(event.nativeEvent.touches);
          if (!pinchStartDistance.current || !currentDistance) {
            return;
          }
          const nextZoom = Math.min(
            Math.max(
              pinchStartZoom.current * (currentDistance / pinchStartDistance.current),
              0.35,
            ),
            5,
          );
          zoomRef.current = nextZoom;
          setZoom(nextZoom);
        },
        onPanResponderRelease: () => {
          pinchStartDistance.current = 0;
        },
        onPanResponderTerminate: () => {
          pinchStartDistance.current = 0;
        },
      }),
    [],
  );

  return (
    <View
      {...pinchResponder.panHandlers}
      pointerEvents="box-none"
      onLayout={(event) => {
        viewportWidth.current = event.nativeEvent.layout.width;
        updateVisiblePages(scrollOffset.current, viewportWidth.current);
      }}
      style={styles.root}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: sidePadding },
        ]}
        canCancelContentTouches
        horizontal
        onScroll={handleScroll}
        scrollEventThrottle={16}
        scrollEnabled={!transforming && !reordering}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessible={false}
          disabled={!selectedLayerId}
          onPress={() => onSelectLayer(null)}
          style={StyleSheet.absoluteFill}
        />
        {pageOrder.map((logicalPageIndex, displayIndex) => (
          <PageSlot
            document={document}
            displayIndex={displayIndex}
            focused={focusedPageIndex === logicalPageIndex}
            key={logicalPageIndex}
            logicalPageIndex={logicalPageIndex}
            pageCount={pageCount}
            pageHeight={pageHeight}
            pageWidth={pageWidth}
            previewing={previewing}
            playbackClock={playbackClock}
            renderCanvas={renderedPages.includes(logicalPageIndex)}
            videoOwners={videoOwners}
            videoSourcePrefix={videoSourcePrefix}
            selectedLayerId={
              focusedPageIndex === logicalPageIndex ? selectedLayerId : null
            }
            snapEnabled={snapEnabled}
            snapGuides={snapGuides}
            onDeleteLayer={onDeleteLayer}
            onDeletePage={onDeletePage}
            onDuplicateLayer={onDuplicateLayer}
            onFocusPage={onFocusPage}
            onReorderActiveChange={setReordering}
            onReorderPages={onReorderPages}
            onRequestFill={onRequestFill}
            onSelectLayer={onSelectLayer}
            onToggleLock={onToggleLock}
            onToggleSnap={onToggleSnap}
            onTransformEnd={handleTransformEnd}
            onTransformStart={handleTransformStart}
            onUpdateTransform={handleUpdateTransform}
            onVideoDuration={onVideoDuration}
            videoScrubPreview={videoScrubPreview}
          />
        ))}
        <Pressable
          accessibilityLabel="Add a new page"
          onPress={onAddPage}
          style={[styles.addPage, { height: pageHeight, width: pageWidth }]}
        >
          <Ionicons color={colors.textMuted} name="add" size={52} />
          <Text style={styles.addPageLabel}>Add page</Text>
        </Pressable>
      </ScrollView>
      <View pointerEvents="none" style={styles.zoomBadge}>
        <Ionicons color={colors.textMuted} name="search-outline" size={14} />
        <Text style={styles.zoomText}>{Math.round(zoom * 100)}%</Text>
      </View>
      {snapGuides.length ? (
        <View pointerEvents="none" style={styles.snapBadge}>
          <Ionicons color={colors.accent} name="magnet-outline" size={15} />
          <Text style={styles.snapText}>
            {snappedRotation ? `Snapped ${snappedRotation.position}°` : 'Snapped'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

interface PageSlotProps {
  document: CollageDocument;
  displayIndex: number;
  logicalPageIndex: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  focused: boolean;
  previewing: boolean;
  playbackClock: PlaybackClock;
  renderCanvas: boolean;
  videoOwners?: ReadonlyMap<string, number>;
  videoSourcePrefix: string;
  selectedLayerId: string | null;
  snapEnabled: boolean;
  snapGuides: readonly SnapGuide[];
  onFocusPage: (pageIndex: number) => void;
  onSelectLayer: (layerId: string | null) => void;
  onUpdateTransform: (
    layerId: string, transform: LayerTransform, mode?: TransformMode,
  ) => LayerTransform | void;
  onTransformStart: () => void;
  onTransformEnd: () => void;
  onRequestFill: (layerId: string) => void;
  onDuplicateLayer: (layerId: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  onToggleSnap: () => void;
  onDeletePage: (pageIndex: number) => void;
  onReorderActiveChange: (active: boolean) => void;
  onReorderPages: (fromPageIndex: number, toDisplayIndex: number) => void;
  onVideoDuration?: VideoDurationListener;
  videoScrubPreview?: { layerId: string; timeMs: number } | null;
}

function PageSlot({
  document,
  displayIndex,
  logicalPageIndex,
  pageCount,
  pageWidth,
  pageHeight,
  focused,
  previewing,
  playbackClock,
  renderCanvas,
  videoOwners,
  videoSourcePrefix,
  selectedLayerId,
  snapEnabled,
  snapGuides,
  onFocusPage,
  onSelectLayer,
  onUpdateTransform,
  onTransformStart,
  onTransformEnd,
  onRequestFill,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleLock,
  onToggleSnap,
  onDeletePage,
  onReorderActiveChange,
  onReorderPages,
  onVideoDuration,
  videoScrubPreview,
}: PageSlotProps): React.JSX.Element {
  const dragStartIndex = useRef(displayIndex);
  const lastDropIndex = useRef(displayIndex);
  const [isDragging, setIsDragging] = useState(false);
  const pageGap = 2;
  const handleCanvasPress = useCallback(
    () => onFocusPage(logicalPageIndex),
    [logicalPageIndex, onFocusPage],
  );
  const handleSelectLayer = useCallback(
    (layerId: string | null) => {
      onFocusPage(logicalPageIndex);
      onSelectLayer(layerId);
    },
    [logicalPageIndex, onFocusPage, onSelectLayer],
  );

  const reorderHandlers = useHoldDrag({
    onHold: () => {
      dragStartIndex.current = displayIndex;
      lastDropIndex.current = displayIndex;
      setIsDragging(true);
      onReorderActiveChange(true);
      onFocusPage(logicalPageIndex);
    },
    onDrag: (gesture) => {
      const targetIndex = Math.min(
        Math.max(dragStartIndex.current + Math.round(gesture.dx / (pageWidth + pageGap)), 0),
        pageCount - 1,
      );
      if (targetIndex !== lastDropIndex.current) {
        lastDropIndex.current = targetIndex;
        onReorderPages(logicalPageIndex, targetIndex);
      }
    },
    onFinish: () => {
      setIsDragging(false);
      onReorderActiveChange(false);
    },
    onTap: () => {
      onFocusPage(logicalPageIndex);
      onSelectLayer(null);
    },
  });

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.pageSlot,
        { width: pageWidth },
        isDragging && styles.pageSlotDragging,
      ]}
    >
      <View style={styles.pageHeader}>
        <View {...reorderHandlers} style={styles.pageHandle}>
          <Ionicons color={focused ? colors.accent : colors.textMuted} name="reorder-three" size={16} />
          <Text numberOfLines={1} style={[styles.pageLabel, focused && styles.pageLabelFocused]}>
            Page {displayIndex + 1}
          </Text>
        </View>
        <IconButton
          accessibilityLabel={`Delete page ${displayIndex + 1}`}
          icon="trash-outline"
          onPress={() => onDeletePage(logicalPageIndex)}
          size={17}
          style={styles.pageDelete}
          tone="danger"
        />
      </View>
      {renderCanvas ? (
        <CollageCanvas
          animate={previewing}
          playbackClock={playbackClock}
          document={document}
          editable
          maxHeight={pageHeight}
          onCanvasPress={handleCanvasPress}
          onDeleteLayer={onDeleteLayer}
          onDuplicateLayer={onDuplicateLayer}
          onRequestFill={onRequestFill}
          onSelectLayer={handleSelectLayer}
          onToggleLock={onToggleLock}
          onToggleSnap={onToggleSnap}
          onTransformEnd={onTransformEnd}
          onTransformStart={onTransformStart}
          onUpdateTransform={onUpdateTransform}
          onVideoDuration={onVideoDuration}
          pageCount={pageCount}
          pageIndex={logicalPageIndex}
          videoOwners={videoOwners}
          videoScrubPreview={videoScrubPreview}
          videoSourcePrefix={videoSourcePrefix}
          selectedLayerId={selectedLayerId}
          snapEnabled={snapEnabled}
          snapGuides={snapGuides}
        />
      ) : (
        <View style={{ backgroundColor: document.canvas.background.color, height: pageHeight }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
  },
  content: {
    alignItems: 'flex-start',
    flexGrow: 1,
    gap: 2,
    paddingBottom: 28,
    paddingTop: 12,
  },
  pageSlot: {
    overflow: 'visible',
    position: 'relative',
  },
  pageSlotDragging: {
    opacity: 0.72,
    transform: [{ scale: 0.97 }],
  },
  pageHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 38,
  },
  pageHandle: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    height: '100%',
    justifyContent: 'center',
  },
  pageLabel: {
    color: colors.textMuted,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
  },
  pageLabelFocused: {
    color: colors.accent,
  },
  pageDelete: {
    height: 38,
    minHeight: 38,
    minWidth: 38,
    width: 38,
  },
  addPage: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderStyle: 'dashed',
    borderWidth: 2,
    justifyContent: 'center',
    marginTop: 38,
  },
  addPageLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  zoomBadge: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    bottom: 10,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    position: 'absolute',
    right: 14,
  },
  zoomText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  snapBadge: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderRadius: radius.pill,
    borderWidth: 1,
    bottom: 10,
    flexDirection: 'row',
    gap: 5,
    left: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    position: 'absolute',
  },
  snapText: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '700',
  },
});
