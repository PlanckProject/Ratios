import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '../components/BottomSheet';
import { ChoiceChip } from '../components/ChoiceChip';
import { ColorPicker } from '../components/ColorPicker';
import { useAppDialog } from '../components/AppDialogs';
import { IconButton } from '../components/IconButton';
import { MotionView } from '../components/MotionView';
import { MediaStyleSheet } from '../components/MediaStyleSheet';
import { GiphyPicker } from '../components/GiphyPicker';
import { ShapePicker } from '../components/ShapePicker';
import { ShapeStyleSheet } from '../components/ShapeStyleSheet';
import { ShadowStyleControls } from '../components/ShadowStyleControls';
import { PageStrip } from '../components/PageStrip';
import { PropertySlider } from '../components/PropertySlider';
import { ASPECT_RATIOS, ASPECT_RATIO_IDS, MEDIA_ASPECT_RATIOS } from '../constants/ratios';
import { defaultShapeFill, SHAPES, type BuiltInShape } from '../constants/shapes';
import { colors, radius } from '../constants/theme';
import { exportCollageJson } from '../services/jsonTransfer';
import { deleteManagedMedia, pickMediaSources } from '../services/mediaStorage';
import type { GiphyGif } from '../services/giphy';
import { importSvg } from '../services/svgImport';
import { useCollages } from '../store/CollageProvider';
import type {
  AnimationType,
  AspectRatioId,
  CollageLayer,
  CollageProject,
  LayerTransform,
  MediaKind,
  MediaLayer,
  ShapeLayer,
  TextLayer,
} from '../types/collage';
import {
  calculateRequirements,
  changeCanvasRatio,
  clampLayerPosition,
  createBlankProject,
  createId,
  createMediaLayer,
  createShapeLayer,
  createTextLayer,
  fillMediaSlots,
  fitMediaToFrame,
  gridLayers,
  getPageOrder,
  hasMediaDimensions,
  normalizeRotation,
  projectToTemplate,
  resizeMediaToPage,
  scaleLayerToValue,
  snapLayerTransform,
  snapLayerTransformWithGuides,
  syncDocumentDuration,
  updateDocumentLayers,
  type SnapGuide,
  type TransformMode,
} from '../utils/collage';
import {
  isVideoLayer,
  resetVideoTrim,
  type VideoDurationListener,
} from '../utils/playback';

const SHEET_TITLES = {
  add: 'New layer',
  background: 'Background',
  layers: 'Layers',
  ratio: 'Canvas ratio',
  grid: 'Grids',
  shapes: 'Add a shape',
  giphy: 'GIFs from GIPHY',
  text: 'Edit text',
  media: 'Crop',
  style: 'Style',
  transform: 'Transform',
  shape: 'Shape',
  arrange: 'Arrange layer',
  rename: 'Rename project',
  json: 'Project JSON',
} as const;

type SheetId = keyof typeof SHEET_TITLES | null;

const TEXT_COLORS = ['#FFFFFF', '#111111', '#DDFC72', '#FF9A7A', '#9DC5FF', '#D9B7FF'];
const TEXT_ANIMATIONS: AnimationType[] = ['none', 'fade', 'rise', 'pulse', 'typewriter'];

interface EditorScreenProps {
  projectId: string;
  onBack: () => void;
  onExport: () => void;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function EditorScreen({
  projectId,
  onBack,
  onExport,
}: EditorScreenProps): React.JSX.Element {
  const showDialog = useAppDialog();
  const insets = useSafeAreaInsets();
  const { projects, updateProject } = useCollages();
  const sourceProject = projects.find((project) => project.id === projectId);
  const [document, setDocument] = useState<CollageProject>(
    () => sourceProject ?? createBlankProject('Missing project'),
  );
  const documentRef = useRef(document);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetId>(null);
  const [past, setPast] = useState<CollageProject[]>([]);
  const [future, setFuture] = useState<CollageProject[]>([]);
  const transformSnapshot = useRef<CollageProject | null>(null);
  const transformChanged = useRef(false);
  const [textDraft, setTextDraft] = useState('');
  const [nameDraft, setNameDraft] = useState(document.name);
  const [previewing, setPreviewing] = useState(false);
  const [focusedPageIndex, setFocusedPageIndex] = useState(0);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [linkedScale, setLinkedScale] = useState(true);
  const [videoDurations, setVideoDurations] = useState<Record<string, number>>({});
  const [videoScrubPreview, setVideoScrubPreview] = useState<{ layerId: string; timeMs: number } | null>(null);
  const editorMounted = useRef(true);

  useEffect(() => {
    editorMounted.current = true;
    return () => { editorMounted.current = false; };
  }, []);

  useEffect(() => {
    if (sourceProject && sourceProject.id !== documentRef.current.id) {
      documentRef.current = sourceProject;
      setDocument(sourceProject);
      setSelectedLayerId(null);
      setPast([]);
      setFuture([]);
      setFocusedPageIndex(0);
    }
  }, [sourceProject]);

  useEffect(() => {
    if (!sourceProject || sourceProject === document || transformSnapshot.current) {
      return;
    }
    const timer = setTimeout(() => updateProject(document), 220);
    return () => clearTimeout(timer);
  }, [document, sourceProject, updateProject]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        updateProject(documentRef.current);
      }
    });
    return () => subscription.remove();
  }, [updateProject]);

  const selectedLayer = useMemo(
    () => document.layers.find((layer) => layer.id === selectedLayerId) ?? null,
    [document.layers, selectedLayerId],
  );
  const selectedIsVideo = selectedLayer !== null && isVideoLayer(selectedLayer);
  const selectedVideoDurationMs = selectedLayer?.type === 'media' && selectedLayer.source
    ? (selectedLayer.source.durationMs && selectedLayer.source.durationMs > 0
        ? selectedLayer.source.durationMs
        : videoDurations[selectedLayer.source.uri])
    : undefined;
  const ratioLocked = selectedLayer?.type === 'media' && selectedLayer.crop.aspectRatio !== 'free';

  useEffect(() => {
    setVideoScrubPreview(null);
  }, [selectedLayerId, sheet]);

  const handleVideoDuration = useCallback<VideoDurationListener>((_layerId, sourceUri, durationMs) => {
    if (!sourceUri || !Number.isFinite(durationMs) || durationMs <= 0) {
      return;
    }
    const rounded = Math.round(durationMs);
    setVideoDurations((current) =>
      current[sourceUri] !== undefined && Math.abs(current[sourceUri] - rounded) < 50
        ? current
        : { ...current, [sourceUri]: rounded },
    );
  }, []);

  const commit = useCallback((updater: (current: CollageProject) => CollageProject) => {
    const current = documentRef.current;
    let updated: CollageProject;
    try {
      updated = updater(current);
    } catch (error: unknown) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      showDialog('Edit unavailable', error.message);
      return;
    }
    if (updated === current) {
      return;
    }
    const next = {
      ...updated,
      updatedAt: new Date().toISOString(),
    };
    if (transformSnapshot.current) {
      transformChanged.current = true;
    } else {
      setPast((items) => [...items.slice(-39), current]);
      setFuture([]);
    }
    documentRef.current = next;
    setDocument(next);
  }, [showDialog]);

  const updateLayer = useCallback(
    (
      layerId: string,
      updater: (layer: CollageLayer) => CollageLayer,
      options: { snap?: boolean } = {},
    ) => {
      commit((current) => {
        const nextLayers = current.layers.map((layer) => {
          if (layer.id !== layerId) {
            return layer;
          }
          const nextLayer = updater(layer);
          if (nextLayer === layer) {
            return layer;
          }
          return {
            ...nextLayer,
            metadata: { ...nextLayer.metadata, updatedAt: new Date().toISOString() },
            transform: options.snap === false || nextLayer.transform === layer.transform
              ? nextLayer.transform
              : snapLayerTransform(current, layerId, nextLayer.transform),
          };
        });
        if (nextLayers.every((layer, index) => layer === current.layers[index])) {
          return current;
        }
        return { ...current, layers: nextLayers, requirements: calculateRequirements(nextLayers) };
      });
    },
    [commit],
  );

  const updateTransform = useCallback((
    layerId: string, transform: LayerTransform, mode?: TransformMode,
  ): LayerTransform => {
    transformChanged.current = true;
    const current = documentRef.current;
    const layer = current.layers.find((item) => item.id === layerId);
    const snapped = layer
      ? snapLayerTransformWithGuides(current, layerId, {
          ...transform,
          width: Math.max(transform.width, 0.01),
          height: Math.max(transform.height, 0.01),
        }, mode)
      : { transform, guides: [] };
    const normalizedTransform = snapped.transform;
    setSnapGuides(snapped.guides);
    const next = {
      ...current,
      updatedAt: new Date().toISOString(),
      layers: current.layers.map((currentLayer) =>
        currentLayer.id === layerId
          ? {
              ...currentLayer,
              transform: normalizedTransform,
              metadata: {
                ...currentLayer.metadata,
                updatedAt: new Date().toISOString(),
              },
            }
          : currentLayer,
      ),
    };
    documentRef.current = next;
    setDocument(next);
    return normalizedTransform;
  }, []);

  const beginTransform = useCallback(() => {
    transformSnapshot.current = documentRef.current;
    transformChanged.current = false;
    setSnapGuides([]);
  }, []);

  const finishTransform = useCallback(() => {
    const snapshot = transformSnapshot.current;
    if (transformChanged.current && snapshot) {
      setPast((items) => [...items.slice(-39), snapshot]);
      setFuture([]);
    }
    transformSnapshot.current = null;
    transformChanged.current = false;
    setSnapGuides([]);
    setVideoScrubPreview(null);
    updateProject(documentRef.current);
  }, [updateProject]);

  const updateVideoPlayback = useCallback(
    (
      layerId: string,
      updater: (playback: MediaLayer['playback']) => MediaLayer['playback'],
      resolvedDurationMs?: number,
    ) => {
      commit((current) => {
        let changed = false;
        const nextLayers = current.layers.map((layer) => {
          if (layer.id !== layerId || layer.type !== 'media') {
            return layer;
          }
          const nextPlayback = updater(layer.playback);
          const needsDurationBackfill = Boolean(
            layer.source &&
            (!layer.source.durationMs || layer.source.durationMs <= 0) &&
            resolvedDurationMs &&
            resolvedDurationMs > 0,
          );
          const playbackChanged =
            nextPlayback.trimStartMs !== layer.playback.trimStartMs ||
            nextPlayback.trimEndMs !== layer.playback.trimEndMs ||
            nextPlayback.loop !== layer.playback.loop ||
            nextPlayback.muted !== layer.playback.muted ||
            nextPlayback.speed !== layer.playback.speed;
          if (!playbackChanged && !needsDurationBackfill) {
            return layer;
          }
          changed = true;
          return {
            ...layer,
            source: needsDurationBackfill && layer.source
              ? { ...layer.source, durationMs: resolvedDurationMs }
              : layer.source,
            playback: nextPlayback,
            metadata: { ...layer.metadata, updatedAt: new Date().toISOString() },
          };
        });
        if (!changed) {
          return current;
        }
        return syncDocumentDuration(
          { ...current, layers: nextLayers, requirements: calculateRequirements(nextLayers) },
          videoDurations,
        );
      });
    },
    [commit, videoDurations],
  );

  const undo = () => {
    const previous = past.at(-1);
    if (!previous) {
      return;
    }
    setPast((items) => items.slice(0, -1));
    setFuture((items) => [documentRef.current, ...items].slice(0, 40));
    documentRef.current = previous;
    setDocument(previous);
    setSelectedLayerId(null);
  };

  const redo = () => {
    const next = future[0];
    if (!next) {
      return;
    }
    setFuture((items) => items.slice(1));
    setPast((items) => [...items.slice(-39), documentRef.current]);
    documentRef.current = next;
    setDocument(next);
    setSelectedLayerId(null);
  };

  const closeEditor = useCallback(() => {
    updateProject(documentRef.current);
    onBack();
  }, [onBack, updateProject]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sourceProject) {
        closeEditor();
      } else {
        onBack();
      }
      return true;
    });
    return () => subscription.remove();
  }, [closeEditor, onBack, sourceProject]);

  const openExport = () => {
    updateProject(documentRef.current);
    onExport();
  };

  const pageCount = Math.max(1, document.canvas.pageCount ?? 1);
  const pageOrder = useMemo(() => getPageOrder(document), [document.canvas]);

  const addPage = () => {
    if (pageCount >= 20) {
      showDialog('Page limit reached', 'A project can contain up to 20 final pages.');
      return;
    }
    commit((current) => ({
      ...current,
      canvas: {
        ...current.canvas,
        pageCount: (current.canvas.pageCount ?? 1) + 1,
        pageOrder: [...getPageOrder(current), current.canvas.pageCount ?? 1],
      },
    }));
    setFocusedPageIndex(pageCount);
    setSelectedLayerId(null);
  };

  const deletePage = (pageIndexToDelete: number) => {
    if (pageCount <= 1) {
      return;
    }

    const hasContent = documentRef.current.layers.some((layer) => {
      const layerStart = layer.transform.x;
      const layerEnd = layerStart + layer.transform.width;
      return layerStart < pageIndexToDelete + 1 && layerEnd > pageIndexToDelete;
    });
    const nextPageCount = Math.max(pageCount - 1, 1);

    const performDelete = () => {
      commit((current) => {
        const nextLayers = current.layers
          .filter((layer) => {
            const layerStart = layer.transform.x;
            const layerEnd = layerStart + layer.transform.width;
            const fullyWithinPage =
              layerStart >= pageIndexToDelete && layerEnd <= pageIndexToDelete + 1;
            return !fullyWithinPage;
          })
          .map((layer) =>
            layer.transform.x >= pageIndexToDelete + 1
              ? {
                  ...layer,
                  transform: {
                    ...layer.transform,
                    x: layer.transform.x - 1,
                  },
                }
              : layer,
          );
        const nextPageOrder = getPageOrder(current)
          .filter((page) => page !== pageIndexToDelete)
          .map((page) => (page > pageIndexToDelete ? page - 1 : page));
        return updateDocumentLayers(
          {
            ...current,
            canvas: {
              ...current.canvas,
              pageCount: nextPageCount,
              pageOrder: nextPageOrder,
            },
          },
          nextLayers,
        );
      });
      setFocusedPageIndex((current) => {
        if (current === pageIndexToDelete) {
          return Math.min(current, nextPageCount - 1);
        }
        return current > pageIndexToDelete ? current - 1 : current;
      });
      setSelectedLayerId(null);
    };

    if (hasContent) {
      showDialog(
        'Delete page?',
        'This page contains media or design elements. Items fully contained on this page will be deleted; overlapping items will be kept.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete page', onPress: performDelete, style: 'destructive' },
        ],
      );
      return;
    }
    performDelete();
  };

  const reorderPages = (fromPageIndex: number, toDisplayIndex: number) => {
    commit((current) => {
      const nextPageOrder = [...getPageOrder(current)];
      const fromDisplayIndex = nextPageOrder.indexOf(fromPageIndex);
      if (fromDisplayIndex < 0 || fromDisplayIndex === toDisplayIndex) {
        return current;
      }
      const [page] = nextPageOrder.splice(fromDisplayIndex, 1);
      if (page === undefined) {
        return current;
      }
      nextPageOrder.splice(toDisplayIndex, 0, page);
      return {
        ...current,
        canvas: {
          ...current.canvas,
          pageOrder: nextPageOrder,
        },
      };
    });
  };

  const addLayer = (layer: CollageLayer): boolean => {
    if (documentRef.current.layers.length >= 200) {
      showDialog('Layer limit reached', 'A collage can contain up to 200 layers.');
      return false;
    }
    commit((current) => syncDocumentDuration(
      updateDocumentLayers(current, [
        ...current.layers,
        { ...layer, timing: { startMs: 0, endMs: current.canvas.durationMs } },
      ]),
      videoDurations,
    ));
    setSelectedLayerId(layer.id);
    return true;
  };

  const placeLayerOnPage = <T extends CollageLayer>(
    layer: T,
    targetPage = focusedPageIndex,
  ): T => ({
    ...layer,
    transform: {
      ...layer.transform,
      x: layer.transform.x + targetPage,
    },
  });

  const deleteLayer = useCallback(
    (layerId: string) => {
      commit((current) =>
        syncDocumentDuration(
          updateDocumentLayers(
            current,
            current.layers.filter((layer) => layer.id !== layerId),
          ),
          videoDurations,
        ),
      );
      setSelectedLayerId((selected) => (selected === layerId ? null : selected));
    },
    [commit, videoDurations],
  );

  const duplicateLayer = useCallback(
    (layerId: string) => {
      const source = documentRef.current.layers.find((layer) => layer.id === layerId);
      if (!source) {
        return;
      }
      const ratio = ASPECT_RATIOS[documentRef.current.canvas.aspectRatio];
      const duplicate: CollageLayer = {
        ...source,
        id: createId(source.type),
        name: `${source.name} copy`,
        transform: clampLayerPosition(
          {
            ...source.transform,
            x: source.transform.x + 0.035,
            y: source.transform.y + 0.035,
          },
          pageCount,
          ratio.width / ratio.height,
        ),
        metadata: {
          ...source.metadata,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      };
      addLayer(duplicate);
    },
    [commit, pageCount],
  );

  const toggleLayerLock = useCallback(
    (layerId: string) => {
      updateLayer(layerId, (layer) => ({ ...layer, locked: !layer.locked }));
    },
    [updateLayer],
  );

  const toggleLayerVisibility = (layerId: string) => {
    updateLayer(layerId, (layer) => ({ ...layer, visible: !layer.visible }));
  };

  const clearMedia = useCallback(
    (layerId: string) => {
      commit((current) => {
        const nextLayers = current.layers.map((layer) =>
          layer.id === layerId && layer.type === 'media'
            ? {
                ...layer,
                name: layer.mediaKind === 'video' ? 'Video' : 'Media',
                source: undefined,
                playback: resetVideoTrim(layer.playback),
                metadata: { ...layer.metadata, updatedAt: new Date().toISOString() },
              }
            : layer,
        );
        return syncDocumentDuration(
          { ...current, layers: nextLayers, requirements: calculateRequirements(nextLayers) },
          videoDurations,
        );
      });
    },
    [commit, videoDurations],
  );

  const toggleSnap = useCallback(() => {
    commit((current) => ({
      ...current,
      editor: {
        ...current.editor,
        snapMediaSize: !current.editor.snapMediaSize,
      },
    }));
  }, [commit]);

  const moveLayer = (layerId: string, destination: 'front' | 'back' | 'forward' | 'backward') => {
    commit((current) => {
      const layers = [...current.layers];
      const index = layers.findIndex((layer) => layer.id === layerId);
      if (index < 0) {
        return current;
      }
      const [layer] = layers.splice(index, 1);
      if (!layer) {
        return current;
      }
      const target =
        destination === 'front'
          ? layers.length
          : destination === 'back'
            ? 0
            : destination === 'forward'
              ? Math.min(index + 1, layers.length)
              : Math.max(index - 1, 0);
      layers.splice(target, 0, layer);
      return updateDocumentLayers(current, layers);
    });
  };

  const pickMedia = useCallback(
    async (kind: MediaKind, slotIds?: readonly string[]) => {
      const destinationId = documentRef.current.id;
      let unusedUris: string[] = [];
      const stillEditing = () => editorMounted.current && documentRef.current.id === destinationId;
      try {
        const assets = await pickMediaSources(kind, slotIds?.length);
        unusedUris = assets.map(({ source }) => source.uri);
        if (!assets.length || !stillEditing()) {
          return;
        }

        let missingDimensions = 0;
        if (slotIds) {
          const { layers, unused } = fillMediaSlots(documentRef.current.layers, slotIds, assets);
          if (unused.length < assets.length) {
            commit((current) => syncDocumentDuration(
              { ...current, layers, requirements: calculateRequirements(layers) },
              videoDurations,
            ));
            unusedUris = unused.map(({ source }) => source.uri);
            if (slotIds.length === 1) {
              setSelectedLayerId(slotIds[0] ?? null);
            }
          }
          if (unused.length) {
            showDialog('Media not added', `${unused.length} file(s) had no matching slot in the layout.`);
          }
        } else {
          if (documentRef.current.layers.length + assets.length > 200) {
            showDialog('Layer limit reached', 'A collage can contain up to 200 layers.');
            return;
          }
          const newLayers: CollageLayer[] = [];
          for (const [index, { kind: detectedKind, source }] of assets.entries()) {
            const bounds = {
              width: assets.length === 1 ? 0.76 : 0.62,
              height: assets.length === 1 ? 0.56 : 0.46,
            };
            const fitted = fitMediaToFrame(source, documentRef.current.canvas.aspectRatio, bounds);
            const originalRatioKnown = fitted !== null;
            if (!originalRatioKnown) {
              missingDimensions += 1;
            }
            const layer = createMediaLayer(detectedKind, {
              x: focusedPageIndex + clamp(0.08 + (index % 3) * 0.12, -0.2, 0.95),
              y: clamp(0.12 + Math.floor(index / 3) * 0.1, -0.2, 0.95),
              ...(fitted ?? bounds),
            });
            newLayers.push({
              ...layer,
              name:
                source.fileName ?? (detectedKind === 'video' ? 'Video' : 'Image'),
              source,
              crop: { ...layer.crop, aspectRatio: originalRatioKnown ? 'original' : 'free' },
              timing: { startMs: 0, endMs: documentRef.current.canvas.durationMs },
            });
          }
          if (documentRef.current.layers.length + newLayers.length > 200) {
            throw new Error('These files would exceed the 200-layer limit.');
          }
          commit((current) =>
            syncDocumentDuration(
              updateDocumentLayers(current, [...current.layers, ...newLayers]),
              videoDurations,
            ),
          );
          unusedUris = [];
          setSelectedLayerId(newLayers.at(-1)?.id ?? null);
        }
        setSheet(null);
        if (missingDimensions) {
          showDialog(
            'Original ratio unavailable',
            `${missingDimensions} imported file(s) could not be fitted to their original proportions safely. They use a default frame; choose a ratio in Crop.`,
          );
        }
      } catch (error: unknown) {
        if (stillEditing()) {
          showDialog(
            'Unable to add media',
            error instanceof Error ? error.message : 'The media picker failed.',
          );
        } else {
          console.warn('Media import ended after leaving the editor', error);
        }
      } finally {
        if (unusedUris.length) {
          try {
            await Promise.all(unusedUris.map(deleteManagedMedia));
          } catch (error: unknown) {
            console.warn('Unable to clean up incomplete media import', error);
            showDialog('Media cleanup incomplete', 'Some unused imported files could not be removed.');
          }
        }
      }
    },
    [commit, focusedPageIndex, showDialog, videoDurations],
  );

  const requestFill = useCallback(
    (layerId: string) => {
      const layer = documentRef.current.layers.find((item) => item.id === layerId);
      if (layer?.type === 'media') {
        void pickMedia(layer.mediaKind, [layer.id]);
      }
    },
    [pickMedia],
  );

  const addText = () => {
    const layer = placeLayerOnPage(createTextLayer('Your story'));
    if (!addLayer(layer)) {
      return;
    }
    setTextDraft(layer.text);
    setSheet('text');
  };

  const addShape = (shape: BuiltInShape) => {
    const dimensions = fitMediaToFrame({
      width: SHAPES[shape].aspectRatio ?? 1,
      height: 1,
    }, documentRef.current.canvas.aspectRatio, { width: 0.6, height: 0.6 });
    const created = createShapeLayer(shape);
    const layer = placeLayerOnPage({
      ...created,
      transform: {
        ...created.transform,
        ...dimensions,
        x: (1 - (dimensions?.width ?? created.transform.width)) / 2,
        y: (1 - (dimensions?.height ?? created.transform.height)) / 2,
      },
    });
    if (!addLayer(layer)) {
      return;
    }
    setSheet('style');
  };

  const addSvg = async () => {
    const destinationId = documentRef.current.id;
    try {
      if (documentRef.current.layers.length >= 200) {
        showDialog('Layer limit reached', 'A collage can contain up to 200 layers.');
        return;
      }
      const asset = await importSvg();
      if (!asset || !editorMounted.current || documentRef.current.id !== destinationId) {
        return;
      }
      const size = fitMediaToFrame(asset, documentRef.current.canvas.aspectRatio, { width: 0.7, height: 0.65 });
      if (!size) {
        throw new Error('This SVG has proportions that cannot fit safely. Use a less extreme viewBox.');
      }
      const base = createShapeLayer();
      const layer: ShapeLayer = {
        ...base,
        name: asset.name.slice(0, 200),
        shape: 'svg',
        svg: asset.xml,
        transform: {
          ...base.transform,
          ...size,
          x: focusedPageIndex + (1 - size.width) / 2,
          y: (1 - size.height) / 2,
        },
      };
      if (!addLayer(layer)) {
        return;
      }
      setSheet('style');
    } catch (error: unknown) {
      if (editorMounted.current && documentRef.current.id === destinationId) {
        showDialog('Unable to import SVG', error instanceof Error ? error.message : 'The SVG could not be read.');
      } else {
        console.warn('SVG import ended after leaving the editor', error);
      }
    }
  };

  const addGif = (gif: GiphyGif): boolean => {
    if (documentRef.current.layers.length >= 200) {
      showDialog('Layer limit reached', 'A collage can contain up to 200 layers.');
      return false;
    }
    const size = fitMediaToFrame(gif, documentRef.current.canvas.aspectRatio, { width: 0.7, height: 0.6 });
    const frame = size ?? { width: 0.7, height: 0.6 };
    const layer = createMediaLayer('video', {
      ...frame,
      x: focusedPageIndex + (1 - frame.width) / 2,
      y: (1 - frame.height) / 2,
    });
    const added = addLayer({
      ...layer,
      name: `GIF: ${gif.title}`,
      source: {
        uri: gif.videoUrl,
        fileName: `giphy-${gif.id}.mp4`,
        mimeType: 'video/mp4',
        width: gif.width,
        height: gif.height,
        role: 'remote',
      },
      crop: { ...layer.crop, aspectRatio: size ? 'original' : 'free' },
      metadata: {
        ...layer.metadata,
        tags: ['gif', 'giphy'],
        extensions: { giphyId: gif.id, attribution: 'GIPHY', giphyUrl: gif.pageUrl },
      },
    });
    if (!added) {
      return false;
    }
    setSheet(null);
    if (!size) {
      showDialog('Original ratio unavailable', 'This GIF uses a default Free frame because its proportions are too extreme.');
    }
    return true;
  };

  const applyGrid = (preset: Parameters<typeof gridLayers>[0]) => {
    const layers = gridLayers(preset).map((layer) => ({
      ...placeLayerOnPage(layer),
      timing: { startMs: 0, endMs: documentRef.current.canvas.durationMs },
    }));
    if (documentRef.current.layers.length + layers.length > 200) {
      showDialog('Layer limit reached', 'This grid would exceed the 200-layer limit.');
      return;
    }
    commit((current) => updateDocumentLayers(current, [...current.layers, ...layers]));
    setSelectedLayerId(layers.at(-1)?.id ?? null);
    setSheet(null);
  };

  const openSelectedEditor = () => {
    if (!selectedLayer) {
      return;
    }
    if (selectedLayer.type === 'text') {
      setTextDraft(selectedLayer.text);
      setSheet('text');
    } else if (selectedLayer.type === 'media') {
      setSheet('media');
    } else {
      setSheet('shape');
    }
  };

  const openTransformEditor = () => {
    if (selectedLayer) {
      setSheet('transform');
    }
  };

  const setMediaAspect = (aspect: MediaLayer['crop']['aspectRatio']) => {
    if (selectedLayer?.type !== 'media') {
      return;
    }
    if (aspect === 'original' && (!selectedLayer.source || !hasMediaDimensions(selectedLayer.source))) {
      showDialog('Original ratio unavailable', 'Add media with valid dimensions to use its original ratio.');
      return;
    }
    const currentDocument = documentRef.current;
    updateLayer(selectedLayer.id, (layer) => {
      if (layer.type !== 'media') {
        return layer;
      }
      let numericRatio: number | null = null;
      if (aspect === 'original' && layer.source?.width && layer.source.height) {
        numericRatio = layer.source.width / layer.source.height;
      } else if (aspect !== 'free' && aspect !== 'original') {
        const [width, heightValue] = aspect.split(':').map(Number);
        numericRatio = (width ?? 1) / (heightValue ?? 1);
      }
      const canvasRatio = ASPECT_RATIOS[currentDocument.canvas.aspectRatio];
      const normalizedRatio = numericRatio
        ? numericRatio * canvasRatio.height / canvasRatio.width
        : null;
      const nextWidth = normalizedRatio
        ? Math.max(layer.transform.width * Math.abs(layer.transform.scaleX), 0.01, normalizedRatio * 0.01)
        : layer.transform.width;
      const nextHeight = normalizedRatio ? Math.max(nextWidth / normalizedRatio, 0.01) : layer.transform.height;
      if (nextWidth > 1000 || nextHeight > 1000) {
        showDialog('Ratio unavailable', 'This media ratio exceeds the supported frame size. Choose another ratio.');
        return layer;
      }
      return {
        ...layer,
        crop: {
          ...layer.crop,
          aspectRatio: aspect,
        },
        transform: {
          ...layer.transform,
          x: normalizedRatio ? clamp(layer.transform.x + (layer.transform.width - nextWidth) / 2, -1000, 1000) : layer.transform.x,
          y: normalizedRatio ? clamp(layer.transform.y + (layer.transform.height - nextHeight) / 2, -1000, 1000) : layer.transform.y,
          width: nextWidth,
          height: nextHeight,
          scaleX: normalizedRatio ? (layer.transform.scaleX < 0 ? -1 : 1) : layer.transform.scaleX,
          scaleY: normalizedRatio ? (layer.transform.scaleY < 0 ? -1 : 1) : layer.transform.scaleY,
        },
      };
    }, { snap: false });
  };

  const applyMediaSizePreset = (dimension: 'width' | 'height', pages: 1 | 2) => {
    if (selectedLayer?.type !== 'media') {
      return;
    }
    updateLayer(selectedLayer.id, (layer) =>
      layer.type === 'media'
        ? {
            ...layer,
            transform: resizeMediaToPage(layer.transform, dimension, pages, focusedPageIndex),
          }
        : layer,
      { snap: false },
    );
  };

  const updateScale = (axis: 'scaleX' | 'scaleY', value: number) => {
    if (!selectedLayer) {
      return;
    }
    updateLayer(selectedLayer.id, (layer) => ({
      ...layer,
      transform: scaleLayerToValue(
        layer.transform,
        axis,
        value,
        linkedScale || (layer.type === 'media' && layer.crop.aspectRatio !== 'free'),
      ),
    }), { snap: false });
  };

  const updateTextSize = (fontSize: number, lineHeight: number) => {
    if (selectedLayer?.type === 'text') {
      updateLayer(selectedLayer.id, (layer) =>
        layer.type === 'text' && (layer.style.fontSize !== fontSize || layer.style.lineHeight !== lineHeight)
          ? { ...layer, style: { ...layer.style, fontSize, lineHeight } }
          : layer,
      );
    }
  };

  const updateRotation = (rotation: number, snap = true) => {
    if (!selectedLayer) {
      return;
    }
    const current = documentRef.current;
    const layer = current.layers.find((item) => item.id === selectedLayer.id);
    if (!layer) {
      return;
    }
    const transform = { ...layer.transform, rotation };
    const snapped = snap
      ? snapLayerTransformWithGuides(current, layer.id, transform, 'rotate')
      : { transform, guides: [] };
    setSnapGuides(snapped.guides);
    if (snapped.transform.rotation === layer.transform.rotation) {
      return;
    }
    updateLayer(layer.id, (item) => ({ ...item, transform: snapped.transform }), { snap: false });
  };

  const exportProject = async () => {
    try {
      await exportCollageJson(documentRef.current);
    } catch (error: unknown) {
      showDialog(
        'Export failed',
        error instanceof Error ? error.message : 'Unable to export the project.',
      );
    }
  };

  const exportTemplate = async () => {
    try {
      await exportCollageJson(projectToTemplate(documentRef.current));
    } catch (error: unknown) {
      showDialog(
        'Export failed',
        error instanceof Error ? error.message : 'Unable to export the template.',
      );
    }
  };

  if (!sourceProject) {
    return (
      <SafeAreaView style={styles.missing}>
        <Text style={styles.missingTitle}>Project not found</Text>
        <Pressable onPress={onBack} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Back to projects</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.topBar}>
        <IconButton icon="arrow-back" onPress={closeEditor} />
        <Pressable
          accessibilityLabel="Rename project"
          accessibilityRole="button"
          onPress={() => {
            setNameDraft(documentRef.current.name);
            setSheet('rename');
          }}
          style={styles.titleWrap}
        >
          <Text numberOfLines={1} style={styles.projectTitle}>
            {document.name}
          </Text>
          <Text style={styles.projectMeta}>
            {document.canvas.aspectRatio} · {pageCount} page{pageCount === 1 ? '' : 's'} ·{' '}
            {document.layers.length} layers
          </Text>
        </Pressable>
        <View style={styles.topActions}>
          <IconButton
            icon={previewing ? 'pause' : 'play'}
            onPress={() => setPreviewing((value) => !value)}
          />
          <IconButton disabled={!past.length} icon="arrow-undo" onPress={undo} />
          <IconButton disabled={!future.length} icon="arrow-redo" onPress={redo} />
          <IconButton icon="share-outline" onPress={openExport} />
        </View>
      </View>

      <View style={styles.workspace}>
        <Pressable
          accessible={false}
          disabled={!selectedLayerId}
          onPress={() => setSelectedLayerId(null)}
          style={StyleSheet.absoluteFill}
        />
        <PageStrip
          document={document}
          focusedPageIndex={focusedPageIndex}
          onAddPage={addPage}
          onDeleteLayer={deleteLayer}
          onDeletePage={deletePage}
          onDuplicateLayer={duplicateLayer}
          onFocusPage={setFocusedPageIndex}
          onReorderPages={reorderPages}
          onRequestFill={requestFill}
          onSelectLayer={setSelectedLayerId}
          onToggleLock={toggleLayerLock}
          onToggleSnap={toggleSnap}
          onTransformEnd={finishTransform}
          onTransformStart={beginTransform}
          onUpdateTransform={updateTransform}
          onVideoDuration={handleVideoDuration}
          pageOrder={pageOrder}
          previewing={previewing}
          selectedLayerId={selectedLayerId}
          snapEnabled={document.editor.snapMediaSize}
          snapGuides={snapGuides}
          videoScrubPreview={videoScrubPreview}
        />
      </View>

      <MotionView
        key={selectedLayerId ?? 'no-selection'}
        style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 8) }]}
      >
        <ScrollView
          contentContainerStyle={styles.dockContent}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
        {selectedLayer ? (
          <>
            <DockAction
              icon={selectedLayer.type === 'text' ? 'text-outline' : 'options-outline'}
              label={selectedLayer.type === 'media' ? 'Crop' : selectedLayer.type === 'shape' ? 'Shape' : 'Edit'}
              onPress={openSelectedEditor}
            />
            <DockAction icon="brush-outline" label="Style" onPress={() => setSheet('style')} />
            <DockAction
              icon="resize-outline"
              label="Transform"
              onPress={openTransformEditor}
            />
            <DockAction
              icon="layers-outline"
              label="Layers"
              onPress={() => setSheet('layers')}
            />
            <DockAction
              icon="swap-vertical-outline"
              label="Arrange"
              onPress={() => setSheet('arrange')}
            />
            <DockAction
              danger
              icon="trash-outline"
              label="Delete"
              onPress={() => deleteLayer(selectedLayer.id)}
            />
            {selectedLayer.type === 'media' ? (
              <DockAction
                icon="close-circle-outline"
                label="Clear"
                onPress={() => clearMedia(selectedLayer.id)}
              />
            ) : null}
            <IconButton
              icon="close"
              onPress={() => setSelectedLayerId(null)}
              style={styles.closeSelection}
              tone="surface"
            />
          </>
        ) : (
          <>
            <DockAction
              icon="color-palette-outline"
              label="Background"
              onPress={() => setSheet('background')}
            />
            <DockAction
              icon="layers-outline"
              label="Layers"
              onPress={() => setSheet('layers')}
            />
            <Pressable
              accessibilityLabel="Add a new layer"
              onPress={() => setSheet('add')}
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
            >
              <Ionicons color={colors.accentInk} name="add" size={38} />
            </Pressable>
            <DockAction
              icon="crop-outline"
              label="Ratio"
              onPress={() => setSheet('ratio')}
            />
            <DockAction icon="code-slash" label="JSON" onPress={() => {
              setNameDraft(documentRef.current.name);
              setSheet('json');
            }} />
          </>
        )}
        </ScrollView>
      </MotionView>

      {sheet ? (
        <BottomSheet
          dimBackdrop={sheet !== 'style' && sheet !== 'arrange' && sheet !== 'background'}
          expanded={sheet === 'giphy' || sheet === 'layers'}
          onClose={() => setSheet(null)}
          scrollable={sheet !== 'giphy' && sheet !== 'add' && sheet !== 'arrange'}
          title={SHEET_TITLES[sheet]}
        >
          {sheet === 'add' ? (
            <View style={styles.actionGrid}>
              <ActionTile
                icon="image-outline"
                label="Images"
                onPress={() => {
                  void pickMedia('image');
                }}
              />
              <ActionTile
                icon="play-outline"
                label="Video"
                onPress={() => {
                  void pickMedia('video');
                }}
              />
              <ActionTile icon="text-outline" label="Text" onPress={addText} />
              <ActionTile icon="sparkles-outline" label="GIF" onPress={() => setSheet('giphy')} />
              <ActionTile icon="grid-outline" label={SHEET_TITLES.grid} onPress={() => setSheet('grid')} />
              <ActionTile icon="shapes-outline" label="Shape / SVG" onPress={() => setSheet('shapes')} />
            </View>
          ) : null}
          {sheet === 'shapes' ? (
            <ShapePicker onImportSvg={() => void addSvg()} onSelect={addShape} />
          ) : null}
          {sheet === 'giphy' ? <GiphyPicker onSelect={addGif} /> : null}
          {sheet === 'background' ? (
            <>
              <ColorPicker
                color={document.canvas.background.color}
                label="Canvas color"
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(color) => commit((current) => ({
                  ...current,
                  canvas: {
                    ...current.canvas,
                    background: { ...current.canvas.background, type: 'color', color },
                  },
                }))}
              />
              <Text style={styles.sheetLabel}>Guides</Text>
              <SettingRow
                active={document.editor.showGrid}
                icon="grid-outline"
                label="Rule of thirds"
                onPress={() =>
                  commit((current) => ({
                    ...current,
                    editor: {
                      ...current.editor,
                      showGrid: !current.editor.showGrid,
                    },
                  }))
                }
              />
              <SettingRow
                active={document.editor.showSafeArea}
                icon="scan-outline"
                label="Safe area"
                onPress={() =>
                  commit((current) => ({
                    ...current,
                    editor: {
                      ...current.editor,
                      showSafeArea: !current.editor.showSafeArea,
                    },
                  }))
                }
              />
              <Text style={styles.sheetHint}>
                Guides are visual only, so layers can move and overlap freely. Media size snapping is
                available when editing a media layer.
              </Text>
            </>
          ) : null}
          {sheet === 'layers' ? (
            <>
              <Text style={styles.sheetHint}>Top layers appear first. Use arrows for precise ordering.</Text>
              {[...document.layers].reverse().map((layer) => (
                <Pressable
                  key={layer.id}
                  onPress={() => setSelectedLayerId(layer.id)}
                  style={[
                    styles.layerRow,
                    selectedLayerId === layer.id && styles.layerRowSelected,
                    !layer.visible && styles.layerRowHidden,
                  ]}
                >
                  <View style={styles.layerIcon}>
                    <Ionicons color={colors.text} name={layerIcon(layer)} size={20} />
                  </View>
                  <View style={styles.layerCopy}>
                    <Text numberOfLines={1} style={styles.layerName}>
                      {layer.name}
                    </Text>
                    <Text style={styles.layerType}>{layer.type}</Text>
                  </View>
                  <View style={styles.layerActions}>
                    <IconButton
                      icon={layer.visible ? 'eye-outline' : 'eye-off-outline'}
                      onPress={() => toggleLayerVisibility(layer.id)}
                      size={18}
                    />
                    <IconButton
                      icon={layer.locked ? 'lock-closed' : 'lock-open-outline'}
                      onPress={() => toggleLayerLock(layer.id)}
                      size={18}
                    />
                    <IconButton
                      icon="arrow-up"
                      onPress={() => moveLayer(layer.id, 'forward')}
                      size={18}
                    />
                    <IconButton
                      icon="arrow-down"
                      onPress={() => moveLayer(layer.id, 'backward')}
                      size={18}
                    />
                    <IconButton
                      accessibilityLabel={`Delete ${layer.name}`}
                      icon="trash-outline"
                      onPress={(event) => {
                        event.stopPropagation();
                        deleteLayer(layer.id);
                      }}
                      size={18}
                      tone="danger"
                    />
                  </View>
                </Pressable>
              ))}
              {!document.layers.length ? (
                <Text style={styles.emptySheet}>Add media, text, a shape, or a grid to begin.</Text>
              ) : null}
            </>
          ) : null}
          {sheet === 'ratio' ? (
            <View style={styles.ratioList}>
              {ASPECT_RATIO_IDS.map((id) => {
                const ratio = ASPECT_RATIOS[id];
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      commit((current) => changeCanvasRatio(current, id));
                      setSheet(null);
                    }}
                    style={[
                      styles.ratioOption,
                      document.canvas.aspectRatio === id && styles.ratioOptionSelected,
                    ]}
                  >
                    <RatioGlyph id={id} />
                    <View style={styles.ratioOptionCopy}>
                      <Text style={styles.ratioOptionLabel}>{ratio.label}</Text>
                      <Text style={styles.ratioOptionUse}>{ratio.use}</Text>
                    </View>
                    {document.canvas.aspectRatio === id ? (
                      <Ionicons color={colors.accent} name="checkmark-circle" size={22} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {sheet === 'grid' ? (
            <View style={styles.gridChoices}>
              <GridChoice label="Two columns" onPress={() => applyGrid('two-columns')} preset="columns" />
              <GridChoice label="Two rows" onPress={() => applyGrid('two-rows')} preset="rows" />
              <GridChoice label="Four grid" onPress={() => applyGrid('four-grid')} preset="four" />
              <GridChoice label="Feature" onPress={() => applyGrid('feature')} preset="feature" />
              <GridChoice label="Three columns" onPress={() => applyGrid('three-columns')} preset="three" />
              <GridChoice label="Six frames" onPress={() => applyGrid('six-grid')} preset="six" />
              <GridChoice label="Rounded frame" onPress={() => applyGrid('rounded-frame')} preset="frame" />
            </View>
          ) : null}
          {sheet === 'text' && selectedLayer?.type === 'text' ? (
            <>
              <TextInput
                multiline
                onChangeText={setTextDraft}
                placeholder="Enter text"
                placeholderTextColor={colors.textMuted}
                style={styles.textEditor}
                value={textDraft}
              />
              <Text style={styles.sheetLabel}>Size</Text>
              <PropertySlider
                label="Text size"
                minimum={8}
                maximum={144}
                value={selectedLayer.style.fontSize}
                valueLabel={`${Math.round(selectedLayer.style.fontSize)} px`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(size) => updateTextSize(Math.round(size), Math.round(size * 1.14))}
                onReset={(size) => updateTextSize(size, selectedLayer.style.lineHeight)}
              />
              <Text style={styles.sheetLabel}>Color</Text>
              <View style={styles.swatches}>
                {TEXT_COLORS.map((color) => (
                  <Pressable
                    key={color}
                    onPress={() =>
                      updateLayer(selectedLayer.id, (layer) =>
                        layer.type === 'text'
                          ? { ...layer, style: { ...layer.style, color } }
                          : layer,
                      )
                    }
                    style={[
                      styles.swatch,
                      { backgroundColor: color },
                      selectedLayer.style.color === color && styles.swatchSelected,
                    ]}
                  />
                ))}
              </View>
              <Text style={styles.sheetLabel}>Alignment</Text>
              <View style={styles.chipRow}>
                {(['left', 'center', 'right'] as const).map((alignment) => (
                  <ChoiceChip
                    active={selectedLayer.style.textAlign === alignment}
                    key={alignment}
                    label={alignment}
                    onPress={() =>
                      updateLayer(selectedLayer.id, (layer) =>
                        layer.type === 'text'
                          ? {
                            ...layer,
                            style: {
                              ...layer.style,
                              textAlign: alignment,
                            },
                          }
                          : layer,
                      )
                    }
                  />
                ))}
              </View>
              <Text style={styles.sheetLabel}>Animation</Text>
              <View style={styles.chipRow}>
                {TEXT_ANIMATIONS.map((animationType) => {
                  const animation = selectedLayer.animations.loop ?? selectedLayer.animations.entrance;
                  const active = animationType === 'none'
                    ? !animation
                    : animation?.type === animationType;
                  return (
                    <ChoiceChip
                      active={active}
                      key={animationType}
                      label={animationType}
                      onPress={() =>
                        updateLayer(selectedLayer.id, (layer) => {
                          if (layer.type !== 'text') {
                            return layer;
                          }
                          return {
                            ...layer,
                            animations:
                              animationType === 'none'
                                ? {}
                                : {
                                  loop: {
                                    id: createId('animation'),
                                    type: animationType,
                                    enabled: true,
                                    durationMs: animationType === 'typewriter' ? 1200 : 650,
                                    delayMs: 0,
                                    easing: 'ease-in-out',
                                    loop: animationType === 'pulse' || animationType === 'fade',
                                    direction: 'alternate',
                                  },
                                },
                          };
                        })
                      }
                    />
                  );
                })}
              </View>
              <ShadowStyleControls
                onChange={(updater) => updateLayer(selectedLayer.id, (layer) =>
                  layer.type === 'text'
                    ? { ...layer, style: { ...layer.style, shadow: updater(layer.style.shadow) } }
                    : layer,
                )}
                onChangeEnd={finishTransform}
                onChangeStart={beginTransform}
                shadow={selectedLayer.style.shadow}
              />
              <Pressable
                onPress={() => {
                  updateLayer(selectedLayer.id, (layer) =>
                    layer.type === 'text' ? { ...layer, text: textDraft } : layer,
                  );
                  setSheet(null);
                }}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.primaryButtonText}>Apply text</Text>
              </Pressable>
            </>
          ) : null}
          {sheet === 'media' && selectedLayer?.type === 'media' ? (
            <>
              <Pressable
                onPress={() => {
                  void pickMedia(selectedLayer.mediaKind, [selectedLayer.id]);
                }}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Ionicons color={colors.text} name="images-outline" size={19} />
                <Text style={styles.secondaryButtonText}>Replace media</Text>
              </Pressable>
              <Text style={styles.sheetLabel}>Fill mode</Text>
              <View style={styles.chipRow}>
                {(['cover', 'contain', 'fill'] as const).map((fit) => (
                  <ChoiceChip
                    active={selectedLayer.fit === fit}
                    key={fit}
                    label={fit}
                    onPress={() =>
                      updateLayer(selectedLayer.id, (layer) =>
                        layer.type === 'media' ? { ...layer, fit } : layer,
                      )
                    }
                  />
                ))}
              </View>
              <Text style={styles.sheetLabel}>Frame ratio</Text>
              <ScrollView
                contentContainerStyle={styles.chipRow}
                horizontal
                showsHorizontalScrollIndicator={false}
              >
                {MEDIA_ASPECT_RATIOS.map((aspect) => (
                  <ChoiceChip
                    active={selectedLayer.crop.aspectRatio === aspect}
                    key={aspect}
                    label={aspect}
                    onPress={() => setMediaAspect(aspect)}
                  />
                ))}
              </ScrollView>
              <Text style={styles.sheetHint}>
                {ratioLocked
                  ? 'Aspect ratio locked. Choose Free to resize width and height independently.'
                  : 'Free resizing is enabled.'}
              </Text>
              <Text style={styles.sheetLabel}>Crop controls</Text>
              <PropertySlider
                label="Zoom"
                minimum={1}
                maximum={5}
                value={selectedLayer.crop.zoom}
                valueLabel={`${selectedLayer.crop.zoom.toFixed(2)}x`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(zoom) => updateLayer(selectedLayer.id, (layer) =>
                  layer.type === 'media' ? { ...layer, crop: { ...layer.crop, zoom } } : layer,
                )}
              />
              <PropertySlider
                label="Horizontal crop"
                minimum={0}
                maximum={1}
                value={selectedLayer.crop.x}
                valueLabel={`${Math.round(selectedLayer.crop.x * 100)}%`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(x) => updateLayer(selectedLayer.id, (layer) =>
                  layer.type === 'media' ? { ...layer, crop: { ...layer.crop, x } } : layer,
                )}
              />
              <PropertySlider
                label="Vertical crop"
                minimum={0}
                maximum={1}
                value={selectedLayer.crop.y}
                valueLabel={`${Math.round(selectedLayer.crop.y * 100)}%`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(y) => updateLayer(selectedLayer.id, (layer) =>
                  layer.type === 'media' ? { ...layer, crop: { ...layer.crop, y } } : layer,
                )}
              />
              <View style={styles.inlineActions}>
                <Pressable
                  onPress={() =>
                    updateLayer(selectedLayer.id, (layer) =>
                      layer.type === 'media'
                        ? {
                          ...layer,
                          crop: { ...layer.crop, flipX: !layer.crop.flipX },
                        }
                        : layer,
                    )
                  }
                  style={styles.inlineAction}
                >
                  <Ionicons color={colors.text} name="swap-horizontal" size={20} />
                  <Text style={styles.inlineActionText}>Flip X</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    updateLayer(selectedLayer.id, (layer) =>
                      layer.type === 'media'
                        ? {
                          ...layer,
                          crop: { ...layer.crop, flipY: !layer.crop.flipY },
                        }
                        : layer,
                    )
                  }
                  style={styles.inlineAction}
                >
                  <Ionicons color={colors.text} name="swap-vertical" size={20} />
                  <Text style={styles.inlineActionText}>Flip Y</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          {sheet === 'transform' && selectedLayer ? (
            <>
              {selectedLayer.type === 'media' ? (
                <>
                  <Text style={styles.sheetLabel}>Page size</Text>
                  <View style={styles.actionGrid}>
                    <ActionTile
                      icon="swap-horizontal"
                      label="Fill width"
                      onPress={() => applyMediaSizePreset('width', 1)}
                    />
                    <ActionTile
                      icon="swap-vertical"
                      label="Fill height"
                      onPress={() => applyMediaSizePreset('height', 1)}
                    />
                    <ActionTile
                      icon="swap-horizontal"
                      label="2x width"
                      onPress={() => applyMediaSizePreset('width', 2)}
                    />
                    <ActionTile
                      icon="swap-vertical"
                      label="2x height"
                      onPress={() => applyMediaSizePreset('height', 2)}
                    />
                  </View>
                  <Text style={styles.sheetHint}>
                    Use 100% or 200% of a page while keeping the frame proportions.
                  </Text>
                </>
              ) : null}
              <Text style={styles.sheetHint}>
                {ratioLocked ? 'Corner resizing keeps the selected aspect ratio. ' : 'Drag a corner to resize. '}
                Selection handles stay the same size. Rotation snaps near 15-degree increments
                when snapping is enabled.
              </Text>
              <Text style={styles.sheetLabel}>Rotation</Text>
              <PropertySlider
                label="Rotation"
                minimum={-180}
                maximum={180}
                value={normalizeRotation(selectedLayer.transform.rotation)}
                valueLabel={`${Math.round(normalizeRotation(selectedLayer.transform.rotation))}°`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={updateRotation}
                onReset={() => updateRotation(selectedLayer.transform.rotation, false)}
              />
              <Text style={styles.sheetLabel}>Scale</Text>
              <SettingRow
                active={linkedScale || ratioLocked}
                disabled={ratioLocked}
                icon="link-outline"
                label={ratioLocked ? 'Link X and Y (ratio locked)' : 'Link X and Y'}
                onPress={() => setLinkedScale((linked) => !linked)}
              />
              <PropertySlider
                label="Scale X"
                minimum={0.25}
                maximum={5}
                value={Math.abs(selectedLayer.transform.scaleX)}
                valueLabel={`${Math.abs(selectedLayer.transform.scaleX).toFixed(2)}x`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(value) => updateScale('scaleX', value)}
              />
              <PropertySlider
                label="Scale Y"
                minimum={0.25}
                maximum={5}
                value={Math.abs(selectedLayer.transform.scaleY)}
                valueLabel={`${Math.abs(selectedLayer.transform.scaleY).toFixed(2)}x`}
                onChangeStart={beginTransform}
                onChangeEnd={finishTransform}
                onChange={(value) => updateScale('scaleY', value)}
              />
            </>
          ) : null}
          {sheet === 'shape' && selectedLayer?.type === 'shape' ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSheet('style')}
                style={styles.inlineAction}
              >
                <Ionicons color={colors.text} name="brush-outline" size={20} />
                <Text style={styles.inlineActionText}>Color, border & shadow</Text>
              </Pressable>
              <ShapePicker
                onImportSvg={() => void addSvg()}
                onSelect={(shape) => updateLayer(selectedLayer.id, (layer) =>
                  layer.type === 'shape' ? {
                    ...layer,
                    shape,
                    svg: undefined,
                    fill: layer.fill === defaultShapeFill(layer.shape) ? defaultShapeFill(shape) : layer.fill,
                    strokeWidth: SHAPES[shape].outline && layer.strokeWidth === 0
                      ? createShapeLayer(shape).strokeWidth : layer.strokeWidth,
                  } : layer,
                )}
                selected={selectedLayer.shape}
              />
            </>
          ) : null}
          {sheet === 'arrange' && selectedLayer ? (
            <>
              <View style={styles.actionGrid}>
                <ActionTile
                  icon="play-forward-outline"
                  label="To front"
                  onPress={() => moveLayer(selectedLayer.id, 'front')}
                />
                <ActionTile
                  icon="play-back-outline"
                  label="To back"
                  onPress={() => moveLayer(selectedLayer.id, 'back')}
                />
                <ActionTile
                  icon="arrow-up-outline"
                  label="Forward"
                  onPress={() => moveLayer(selectedLayer.id, 'forward')}
                />
                <ActionTile
                  icon="arrow-down-outline"
                  label="Backward"
                  onPress={() => moveLayer(selectedLayer.id, 'backward')}
                />
                <ActionTile
                  icon="trash-outline"
                  label="Delete layer"
                  onPress={() => {
                    deleteLayer(selectedLayer.id);
                    setSheet(null);
                  }}
                />
              </View>
              <Text style={styles.sheetLabel}>Opacity</Text>
            </>
          ) : null}
          {(sheet === 'style' || sheet === 'arrange') && selectedLayer ? (
            <PropertySlider
              label="Layer opacity"
              minimum={0}
              maximum={1}
              value={selectedLayer.opacity}
              valueLabel={`${Math.round(selectedLayer.opacity * 100)}%`}
              onChangeStart={beginTransform}
              onChangeEnd={finishTransform}
              onChange={(opacity) => updateLayer(selectedLayer.id, (layer) => ({ ...layer, opacity }))}
            />
          ) : null}
          {sheet === 'style' && selectedLayer?.type === 'media' ? (
            <MediaStyleSheet
              frame={selectedLayer.frame}
              hasSource={Boolean(selectedLayer.source)}
              isVideo={selectedIsVideo}
              onChangeStart={beginTransform}
              onChangeEnd={finishTransform}
              onChange={(updater) => updateLayer(selectedLayer.id, (layer) =>
                layer.type === 'media' ? { ...layer, frame: updater(layer.frame) } : layer,
              )}
              onPlaybackChange={(updater, previewMs) => {
                updateVideoPlayback(selectedLayer.id, updater, selectedVideoDurationMs);
                if (previewMs !== undefined) {
                  setVideoScrubPreview({ layerId: selectedLayer.id, timeMs: previewMs });
                }
              }}
              playback={selectedLayer.playback}
              sourceDurationMs={selectedVideoDurationMs}
            />
          ) : null}
          {sheet === 'style' && selectedLayer?.type === 'shape' ? (
            <ShapeStyleSheet
              layer={selectedLayer}
              onChangeStart={beginTransform}
              onChangeEnd={finishTransform}
              onChange={(updater) => updateLayer(selectedLayer.id, (layer) =>
                layer.type === 'shape' ? updater(layer) : layer,
              )}
            />
          ) : null}
          {sheet === 'rename' || sheet === 'json' ? (
            <>
              <Text style={styles.sheetLabel}>Project name</Text>
              <TextInput
                accessibilityLabel="Project name"
                autoFocus={sheet === 'rename'}
                maxLength={200}
                onChangeText={setNameDraft}
                placeholder="Project name"
                placeholderTextColor={colors.textMuted}
                style={styles.nameInput}
                value={nameDraft}
              />
              <Pressable
                onPress={() => {
                  commit((current) => ({
                    ...current,
                    name: nameDraft.trim() || 'Untitled collage',
                  }));
                  updateProject(documentRef.current);
                  if (sheet === 'rename') {
                    setSheet(null);
                  }
                }}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Ionicons color={colors.text} name="checkmark" size={19} />
                <Text style={styles.secondaryButtonText}>Save name</Text>
              </Pressable>
            </>
          ) : null}
          {sheet === 'json' ? (
            <>
              <View style={styles.exportCard}>
                <View style={styles.exportIcon}>
                  <Ionicons color={colors.accentInk} name="document-text-outline" size={24} />
                </View>
                <View style={styles.exportCopy}>
                  <Text style={styles.exportTitle}>Project JSON</Text>
                  <Text style={styles.exportMeta}>
                    Preserves the design and same-device media references, transforms, timing, and
                    editor state.
                  </Text>
                </View>
                <IconButton icon="share-outline" onPress={() => void exportProject()} tone="surface" />
              </View>
              <View style={styles.exportCard}>
                <View style={styles.exportIcon}>
                  <Ionicons color={colors.accentInk} name="albums-outline" size={24} />
                </View>
                <View style={styles.exportCopy}>
                  <Text style={styles.exportTitle}>Reusable template</Text>
                  <Text style={styles.exportMeta}>
                    Keeps the design and metadata while clearing device-local media.
                  </Text>
                </View>
                <IconButton icon="share-outline" onPress={() => void exportTemplate()} tone="surface" />
              </View>
              <Text style={styles.schemaNote}>
                Schema v1 uses one readable JSON document for both projects and templates. The
                documentType field is the only top-level distinction.
              </Text>
            </>
          ) : null}
        </BottomSheet>
      ) : null}
    </SafeAreaView>
  );
}

function DockAction({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  danger?: boolean;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.dockAction, pressed && styles.pressed]}
    >
      <Ionicons color={danger ? colors.danger : colors.text} name={icon} size={23} />
      <Text style={[styles.dockLabel, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

function ActionTile({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
    >
      <View style={styles.actionIcon}>
        <Ionicons color={colors.text} name={icon} size={29} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

function SettingRow({
  active,
  disabled = false,
  icon,
  label,
  onPress,
}: {
  active: boolean;
  disabled?: boolean;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.settingRow, disabled && styles.settingRowDisabled]}
    >
      <Ionicons color={colors.text} name={icon} size={21} />
      <Text style={styles.settingLabel}>{label}</Text>
      <View style={[styles.toggle, active && styles.toggleActive]}>
        <View style={[styles.toggleThumb, active && styles.toggleThumbActive]} />
      </View>
    </Pressable>
  );
}

function GridChoice({
  label,
  preset,
  onPress,
}: {
  label: string;
  preset: 'columns' | 'rows' | 'four' | 'feature' | 'three' | 'six' | 'frame';
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.gridChoice, pressed && styles.pressed]}
    >
      <View style={styles.gridPreview}>
        {preset === 'three' || preset === 'six' ? Array.from(
          { length: preset === 'three' ? 3 : 6 },
          (_, index) => {
            const columns = preset === 'three' ? 3 : 2;
            const rows = preset === 'three' ? 1 : 3;
            return (
              <View
                key={index}
                style={[
                  styles.gridCell,
                  {
                    height: `${100 / rows - 3}%`,
                    left: `${index % columns * 100 / columns}%`,
                    top: `${Math.floor(index / columns) * 100 / rows}%`,
                    width: `${100 / columns - 3}%`,
                  },
                ]}
              />
            );
          },
        ) : null}
        {preset === 'frame' ? (
          <View style={[styles.gridCell, { borderRadius: 10, bottom: 8, left: 8, right: 8, top: 8 }]} />
        ) : null}
        {preset === 'columns' ? (
          <>
            <View style={[styles.gridCell, { bottom: 0, left: 0, top: 0, width: '48%' }]} />
            <View style={[styles.gridCell, { bottom: 0, right: 0, top: 0, width: '48%' }]} />
          </>
        ) : null}
        {preset === 'rows' ? (
          <>
            <View style={[styles.gridCell, { height: '48%', left: 0, right: 0, top: 0 }]} />
            <View style={[styles.gridCell, { bottom: 0, height: '48%', left: 0, right: 0 }]} />
          </>
        ) : null}
        {preset === 'four' ? (
          <>
            <View style={[styles.gridCell, { height: '48%', left: 0, top: 0, width: '48%' }]} />
            <View style={[styles.gridCell, { height: '48%', right: 0, top: 0, width: '48%' }]} />
            <View style={[styles.gridCell, { bottom: 0, height: '48%', left: 0, width: '48%' }]} />
            <View style={[styles.gridCell, { bottom: 0, height: '48%', right: 0, width: '48%' }]} />
          </>
        ) : null}
        {preset === 'feature' ? (
          <>
            <View style={[styles.gridCell, { bottom: 0, left: 0, top: 0, width: '60%' }]} />
            <View style={[styles.gridCell, { height: '48%', right: 0, top: 0, width: '36%' }]} />
            <View style={[styles.gridCell, { bottom: 0, height: '48%', right: 0, width: '36%' }]} />
          </>
        ) : null}
      </View>
      <Text style={styles.gridChoiceLabel}>{label}</Text>
    </Pressable>
  );
}

function RatioGlyph({ id }: { id: AspectRatioId }): React.JSX.Element {
  const ratio = ASPECT_RATIOS[id];
  const aspect = ratio.width / ratio.height;
  let width = 36;
  let height = width / aspect;
  if (height > 46) {
    height = 46;
    width = height * aspect;
  }
  return <View style={[styles.ratioGlyph, { height, width }]} />;
}

function layerIcon(
  layer: CollageLayer,
): React.ComponentProps<typeof Ionicons>['name'] {
  if (layer.type === 'text') {
    return 'text-outline';
  }
  if (layer.type === 'shape') {
    return 'shapes-outline';
  }
  return layer.mediaKind === 'video' ? 'videocam-outline' : 'image-outline';
}

const styles = StyleSheet.create({
  dockContent: {
    alignItems: 'center',
    flexDirection: 'row',
    flexGrow: 1,
    gap: 6,
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  safe: {
    backgroundColor: colors.background,
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 8,
  },
  titleWrap: {
    flex: 1,
    marginHorizontal: 4,
  },
  projectTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  projectMeta: {
    color: colors.textMuted,
    fontSize: 10,
    marginTop: 2,
    textAlign: 'center',
  },
  topActions: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  workspace: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 16,
  },
  dock: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    flexDirection: 'row',
    flexShrink: 0,
    justifyContent: 'space-around',
    minHeight: 92,
    paddingHorizontal: 8,
  },
  dockAction: {
    alignItems: 'center',
    flex: 1,
    gap: 5,
    justifyContent: 'center',
    minHeight: 58,
    minWidth: 54,
  },
  dockLabel: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '600',
  },
  danger: {
    color: colors.danger,
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: 34,
    height: 66,
    justifyContent: 'center',
    marginHorizontal: 3,
    width: 66,
  },
  closeSelection: {
    height: 46,
    marginLeft: 2,
    width: 46,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 8,
  },
  actionTile: {
    alignItems: 'center',
    flexBasis: '22%',
    paddingVertical: 6,
  },
  actionIcon: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.pill,
    height: 68,
    justifyContent: 'center',
    width: 68,
  },
  actionLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 7,
    textAlign: 'center',
  },
  sheetLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginTop: 22,
    textTransform: 'uppercase',
  },
  sheetHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  swatch: {
    borderColor: colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    height: 42,
    width: 42,
  },
  swatchSelected: {
    borderColor: colors.accent,
    borderWidth: 3,
  },
  settingRow: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    minHeight: 54,
  },
  settingLabel: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 11,
  },
  toggle: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    height: 28,
    padding: 3,
    width: 48,
  },
  toggleActive: {
    backgroundColor: colors.accent,
  },
  toggleThumb: {
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    height: 22,
    width: 22,
  },
  toggleThumbActive: {
    alignSelf: 'flex-end',
    backgroundColor: colors.accentInk,
  },
  layerRow: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 9,
    minHeight: 62,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  layerRowSelected: {
    borderColor: colors.accent,
  },
  layerRowHidden: {
    opacity: 0.5,
  },
  layerIcon: {
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  layerCopy: {
    flex: 1,
    marginLeft: 10,
  },
  layerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    width: '100%',
  },
  layerName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  layerType: {
    color: colors.textMuted,
    fontSize: 10,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  emptySheet: {
    color: colors.textMuted,
    fontSize: 13,
    paddingVertical: 28,
    textAlign: 'center',
  },
  ratioList: {
    gap: 9,
  },
  ratioOption: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 66,
    paddingHorizontal: 14,
  },
  ratioOptionSelected: {
    borderColor: colors.accent,
  },
  ratioGlyph: {
    backgroundColor: colors.canvas,
    borderRadius: 2,
    marginRight: 16,
  },
  ratioOptionCopy: {
    flex: 1,
  },
  ratioOptionLabel: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  ratioOptionUse: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  gridChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 6,
  },
  gridChoice: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    padding: 12,
    width: '47%',
  },
  gridPreview: {
    height: 112,
    position: 'relative',
  },
  gridCell: {
    backgroundColor: '#D7D7D7',
    borderRadius: 3,
    position: 'absolute',
  },
  gridChoiceLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 9,
  },
  textEditor: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.text,
    fontSize: 18,
    minHeight: 96,
    padding: 13,
    textAlignVertical: 'top',
  },
  nameInput: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    height: 52,
    paddingHorizontal: 13,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    marginTop: 22,
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  primaryButtonText: {
    color: colors.accentInk,
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 13,
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  settingRowDisabled: {
    opacity: 0.65,
  },
  inlineActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  inlineAction: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    flex: 1,
    gap: 5,
    paddingVertical: 12,
  },
  inlineActionText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  exportCard: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    flexDirection: 'row',
    marginTop: 14,
    padding: 13,
  },
  exportIcon: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  exportCopy: {
    flex: 1,
    marginHorizontal: 12,
  },
  exportTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  exportMeta: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3,
  },
  schemaNote: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 18,
  },
  missing: {
    alignItems: 'center',
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  missingTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.98 }],
  },
});
