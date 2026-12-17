import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { RecordingView, useViewRecorder } from 'react-native-view-recorder';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CollageCanvas } from '../components/CollageCanvas';
import { useAppDialog } from '../components/AppDialogs';
import { IconButton } from '../components/IconButton';
import {
  ASPECT_RATIOS,
  getExportDimensions,
  type ExportPreset,
} from '../constants/ratios';
import { colors, radius } from '../constants/theme';
import { useCollages } from '../store/CollageProvider';
import { getLayerRenderBounds, getPageOrder, resolvePageDurationMs } from '../utils/collage';
import {
  formatVideoDuration,
  mediaRenderKey,
  type MediaRenderState,
  type MediaStatusListener,
} from '../utils/playback';

type OutputType = 'image' | 'video';

interface ExportJob {
  outputType: OutputType;
  preset: ExportPreset;
  dimensions: {
    width: number;
    height: number;
  };
  fps: number;
  bitrate: number;
}

interface CompletedExport extends ExportJob {
  uris: string[];
  savedCount: number;
}

interface ExportScreenProps {
  projectId: string;
  onBack: () => void;
}

const EXPORT_ALBUM_NAME = 'Ratios';

function waitForRender(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function safeFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-z0-9-_]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'ratios-export'
  );
}

function toNativePath(uri: string): string {
  return uri.startsWith('file://')
    ? decodeURIComponent(uri.slice('file://'.length))
    : uri;
}

function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

export function ExportScreen({
  projectId,
  onBack,
}: ExportScreenProps): React.JSX.Element {
  const showDialog = useAppDialog();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { projects } = useCollages();
  const project = projects.find((item) => item.id === projectId);
  const recorder = useViewRecorder();
  const hasMotion = useMemo(
    () =>
      Boolean(
        project?.layers.some(
          (layer) =>
            (layer.type === 'media' &&
              (layer.mediaKind === 'video' ||
                layer.source?.mimeType?.startsWith('video/'))) ||
            Object.values(layer.animations).some(
              (animation) => animation?.enabled && animation.type !== 'none',
            ),
        ),
      ),
    [project],
  );
  const [preset, setPreset] = useState<ExportPreset>('max');
  const [outputType, setOutputType] = useState<OutputType>(
    hasMotion ? 'video' : 'image',
  );
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [timelineMs, setTimelineMs] = useState(0);
  const [activeJob, setActiveJob] = useState<ExportJob | null>(null);
  const [completedExport, setCompletedExport] = useState<CompletedExport | null>(null);
  const [renderRun, setRenderRun] = useState(0);
  const [renderPageIndex, setRenderPageIndex] = useState(0);
  const abortController = useRef<AbortController | null>(null);
  const canceled = useRef(false);
  const mounted = useRef(true);
  const activeRenderRun = useRef(0);
  const mediaStates = useRef(new Map<string, { uri: string; state: MediaRenderState }>());
  const handleMediaStatus = useCallback<MediaStatusListener>((layerId, uri, state) => {
    if (renderRun === activeRenderRun.current) {
      mediaStates.current.set(layerId, { uri, state });
    }
  }, [renderRun]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      canceled.current = true;
      abortController.current?.abort();
    };
  }, []);

  const cancelExport = useCallback(() => {
    canceled.current = true;
    abortController.current?.abort();
  }, []);

  const closeExport = useCallback(() => {
    cancelExport();
    onBack();
  }, [cancelExport, onBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeExport();
      return true;
    });
    return () => subscription.remove();
  }, [closeExport]);

  const selectedDimensions = project
    ? getExportDimensions(project.canvas.aspectRatio, preset)
    : { width: 2160, height: 2700 };
  const renderJob =
    activeJob ??
    (project
      ? {
          outputType,
          preset,
          dimensions: selectedDimensions,
          fps: Math.min(Math.max(project.canvas.fps, 24), 60),
          bitrate: preset === 'max' ? 45_000_000 : 16_000_000,
        }
      : null);
  const previewSize = useMemo(() => {
    const aspect = selectedDimensions.width / selectedDimensions.height;
    const maxWidth = windowWidth - 32;
    const maxHeight = Math.min(windowHeight * 0.42, 480);
    let width = maxWidth;
    let height = width / aspect;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * aspect;
    }
    return { width, height };
  }, [
    selectedDimensions.height,
    selectedDimensions.width,
    windowHeight,
    windowWidth,
  ]);

  if (!project) {
    return (
      <SafeAreaView style={styles.missing}>
        <Text style={styles.missingTitle}>Project not found</Text>
        <Pressable onPress={closeExport} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const pageCount = Math.max(1, project.canvas.pageCount ?? 1);
  const pageOrder = getPageOrder(project);
  const pageDurations = pageOrder.map((logicalIndex) => resolvePageDurationMs(project, logicalIndex));
  const firstPageDurationMs = pageDurations[0] ?? project.canvas.durationMs;
  const maxPageDurationMs = Math.max(...pageDurations, project.canvas.durationMs);
  const uniformDuration = pageDurations.every((duration) => duration === firstPageDurationMs);
  const durationLabel = uniformDuration
    ? formatVideoDuration(firstPageDurationMs)
    : `up to ${formatVideoDuration(maxPageDurationMs)}`;

  const waitForMedia = async (pageIndex: number, frameTimeMs?: number): Promise<void> => {
    const ratio = ASPECT_RATIOS[project.canvas.aspectRatio];
    const expectedMedia = project.layers.filter((layer) => {
      if (
        !layer.visible || !mediaRenderKey(layer) ||
        (frameTimeMs !== undefined &&
          (frameTimeMs < layer.timing.startMs || frameTimeMs > layer.timing.endMs))
      ) {
        return false;
      }
      const bounds = getLayerRenderBounds(layer, ratio.width / ratio.height);
      return bounds.x + bounds.width > pageIndex && bounds.x < pageIndex + 1;
    });
    const deadline = Date.now() + 30000;
    while (true) {
      if (canceled.current || !mounted.current) {
        const error = new Error('Export canceled.');
        error.name = 'AbortError';
        throw error;
      }
      let pending = false;
      for (const layer of expectedMedia) {
        const loaded = mediaStates.current.get(layer.id);
        if (!loaded || loaded.uri !== mediaRenderKey(layer)) {
          pending = true;
        } else if (loaded.state.status === 'error') {
          throw new Error(`${layer.name}: ${loaded.state.message ?? 'Media rendering failed.'}`);
        } else if (loaded.state.status !== 'ready') {
          pending = true;
        }
      }
      if (!pending) {
        return;
      }
      if (Date.now() >= deadline) {
        throw new Error('Media did not become ready for export. Check that it renders in the editor.');
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };

  const outputDestination = (
    job: ExportJob,
    extension: 'png' | 'mp4',
    pageIndex: number,
  ): { nativePath: string; uri: string } => {
    const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
    if (!directory) {
      throw new Error('No writable export directory is available.');
    }
    const pageSuffix = pageCount > 1 ? `-page-${pageIndex + 1}` : '';
    const uri = `${directory}${safeFileName(project.name)}-${job.preset}${pageSuffix}-${Date.now()}.${extension}`;
    return {
      nativePath: toNativePath(uri),
      uri,
    };
  };

  const deleteOutput = async (uri: string): Promise<void> => {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  };

  const removePreviousOutput = async (): Promise<void> => {
    if (!completedExport) {
      return;
    }
    await Promise.all(completedExport.uris.map((uri) => deleteOutput(uri)));
  };

  const exportImage = async (job: ExportJob, pageIndex: number): Promise<string> => {
    const destination = outputDestination(job, 'png', pageIndex);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const result = await recorder.snapshot({
      output: destination.nativePath,
      format: 'png',
      quality: 1,
      width: job.dimensions.width,
      height: job.dimensions.height,
      result: 'tmpfile',
    });
    return toFileUri(result || destination.nativePath);
  };

  const exportVideo = async (job: ExportJob, pageIndex: number): Promise<string> => {
    const logicalPageIndex = pageOrder[pageIndex] ?? pageIndex;
    const durationMs = resolvePageDurationMs(project, logicalPageIndex);
    const totalFrames = Math.max(
      1,
      Math.round((durationMs * job.fps) / 1000),
    );
    const destination = outputDestination(job, 'mp4', pageIndex);
    const controller = new AbortController();
    abortController.current = controller;

    try {
      const result = await recorder.record({
        output: destination.nativePath,
        fps: job.fps,
        totalFrames,
        width: job.dimensions.width,
        height: job.dimensions.height,
        codec: 'h264',
        bitrate: job.bitrate,
        quality: 1,
        keyFrameInterval: 2,
        optimizeForNetwork: true,
        signal: controller.signal,
        onFrame: async ({ frameIndex }) => {
          const frameTimeMs = Math.min(
            (frameIndex * 1000) / job.fps,
            durationMs,
          );
          setTimelineMs(frameTimeMs);
          setProgress(
            (pageIndex + (frameIndex + 1) / totalFrames) / pageCount,
          );
          await waitForRender();
          await new Promise((resolve) => setTimeout(resolve, 8));
          await waitForMedia(pageOrder[pageIndex] ?? pageIndex, frameTimeMs);
        },
      });
      return toFileUri(result || destination.nativePath);
    } finally {
      abortController.current = null;
    }
  };

  const saveAssetsToLibrary = async (uris: string[]): Promise<number> => {
    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (!permission.granted) {
      return 0;
    }

    if (uris.length === 0) {
      return 0;
    }
    const firstUri = uris[0];
    if (!firstUri) {
      return 0;
    }

    let album = await MediaLibrary.Album.get(EXPORT_ALBUM_NAME);
    let savedCount = 0;

    if (!album) {
      // Keep the generated cache file available for sharing and cleanup while
      // copying the first export into the device's native media location.
      album = await MediaLibrary.Album.create(
        EXPORT_ALBUM_NAME,
        [firstUri],
        false,
      );
      savedCount = 1;
    }

    for (const uri of uris.slice(savedCount)) {
      await MediaLibrary.Asset.create(uri, album);
      savedCount += 1;
    }

    return savedCount;
  };

  const generate = async () => {
    const job: ExportJob = {
      outputType,
      preset,
      dimensions: getExportDimensions(project.canvas.aspectRatio, preset),
      fps: Math.min(Math.max(project.canvas.fps, 24), 60),
      bitrate: preset === 'max' ? 45_000_000 : 16_000_000,
    };
    canceled.current = false;
    setExporting(true);
    setActiveJob(job);
    setTimelineMs(0);
    setRenderPageIndex(0);
    setProgress(0);
    mediaStates.current.clear();
    activeRenderRun.current += 1;
    setRenderRun(activeRenderRun.current);
    try {
      await removePreviousOutput();
      setCompletedExport(null);
      const uris: string[] = [];
      for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
        if (canceled.current) {
          return;
        }
        const logicalPageIndex = pageOrder[pageIndex] ?? pageIndex;
        setRenderPageIndex(logicalPageIndex);
        setTimelineMs(0);
        await waitForRender();
        await waitForMedia(logicalPageIndex, job.outputType === 'video' ? 0 : undefined);
        const uri =
          job.outputType === 'image'
            ? await exportImage(job, pageIndex)
            : await exportVideo(job, pageIndex);
        uris.push(uri);
        if (job.outputType === 'image') {
          setProgress((pageIndex + 1) / pageCount);
        }
      }
      if (canceled.current) {
        await Promise.all(uris.map((uri) => deleteOutput(uri)));
        return;
      }
      const savedCount = await saveAssetsToLibrary(uris);
      if (canceled.current) {
        await Promise.all(uris.map((uri) => deleteOutput(uri)));
        return;
      }
      if (mounted.current) {
        setProgress(1);
        setCompletedExport({
          ...job,
          uris,
          savedCount,
        });
      }
    } catch (error: unknown) {
      if (
        !canceled.current &&
        (error as { name?: string }).name !== 'AbortError'
      ) {
        showDialog(
          'Export failed',
          error instanceof Error ? error.message : 'The media could not be generated.',
        );
      }
    } finally {
      if (mounted.current) {
        setExporting(false);
        setActiveJob(null);
        setTimelineMs(0);
      }
    }
  };

  const shareOutput = async () => {
    if (!completedExport) {
      return;
    }
    const [uri] = completedExport.uris;
    if (!uri) {
      return;
    }
    if (!(await Sharing.isAvailableAsync())) {
      showDialog('Sharing unavailable', 'This device cannot open a share sheet.');
      return;
    }
    await Sharing.shareAsync(uri, {
      dialogTitle:
        completedExport.uris.length > 1
          ? `Share ${project.name} page 1`
          : `Share ${project.name}`,
      mimeType:
        completedExport.outputType === 'image' ? 'image/png' : 'video/mp4',
      UTI:
        completedExport.outputType === 'image'
          ? 'public.png'
          : 'public.mpeg-4',
    });
  };

  const displayedDimensions = activeJob?.dimensions ?? selectedDimensions;
  const displayedOutputType = activeJob?.outputType ?? outputType;
  const displayedPreset = activeJob?.preset ?? preset;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <IconButton icon="arrow-back" onPress={closeExport} />
        <Text style={styles.headerTitle}>Export</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.previewStage}>
        <RecordingView
          collapsable={false}
          sessionId={recorder.sessionId}
          style={[
            styles.recordingView,
            {
              height: previewSize.height,
              width: previewSize.width,
            },
          ]}
        >
          <CollageCanvas
            animate={exporting && activeJob?.outputType === 'video'}
            document={project}
            key={renderRun}
            maxHeight={previewSize.height}
            onMediaStatusChange={handleMediaStatus}
            pageCount={pageCount}
            pageIndex={renderPageIndex}
            showMediaStatus={!exporting}
            timelineMs={
              exporting && activeJob?.outputType === 'video'
                ? timelineMs
                : undefined
            }
            videoFrameMs={
              exporting && activeJob?.outputType === 'image' ? 0 : undefined
            }
          />
        </RecordingView>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        scrollEnabled={!exporting}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionLabel}>Format</Text>
        <View style={styles.segmented}>
          <SelectorButton
            active={outputType === 'image'}
            disabled={exporting}
            icon="image-outline"
            label="Image"
            onPress={() => setOutputType('image')}
          />
          <SelectorButton
            active={outputType === 'video'}
            disabled={exporting}
            icon="videocam-outline"
            label="Video"
            onPress={() => setOutputType('video')}
          />
        </View>

        <Text style={styles.sectionLabel}>Quality preset</Text>
        <View style={styles.presetRow}>
          <PresetCard
            active={preset === 'standard'}
            disabled={exporting}
            dimensions={getExportDimensions(project.canvas.aspectRatio, 'standard')}
            label="Standard"
            onPress={() => setPreset('standard')}
          />
          <PresetCard
            active={preset === 'max'}
            badge="Default"
            disabled={exporting}
            dimensions={getExportDimensions(project.canvas.aspectRatio, 'max')}
            label="Max"
            onPress={() => setPreset('max')}
          />
        </View>

        <View style={styles.outputDetails}>
          <View>
            <Text style={styles.outputTitle}>
              {displayedDimensions.width} × {displayedDimensions.height}
            </Text>
            <Text style={styles.outputMeta}>
              {displayedOutputType === 'image'
                ? `Lossless PNG · ${pageCount} page${pageCount === 1 ? '' : 's'}`
                : `H.264 · ${renderJob?.fps ?? project.canvas.fps} fps · ${
                    displayedPreset === 'max' ? '45' : '16'
                  } Mbps · ${durationLabel} · ${pageCount} page${pageCount === 1 ? '' : 's'}`}
            </Text>
          </View>
          <View style={styles.ratioBadge}>
            <Text style={styles.ratioText}>{project.canvas.aspectRatio}</Text>
          </View>
        </View>

        {exporting ? (
          <View style={styles.progressCard}>
            <View style={styles.progressHeader}>
              <ActivityIndicator color={colors.accent} size="small" />
              <Text style={styles.progressTitle}>
                Rendering {displayedOutputType === 'image' ? 'image' : 'video'}…
              </Text>
              <Text style={styles.progressValue}>{Math.round(progress * 100)}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
            </View>
            <Pressable onPress={cancelExport} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => void generate()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Ionicons color={colors.accentInk} name="sparkles" size={20} />
            <Text style={styles.primaryButtonText}>
              Generate {outputType === 'image' ? 'image' : 'video'}
            </Text>
          </Pressable>
        )}

        {completedExport && !exporting ? (
          <View style={styles.successCard}>
            <View style={styles.successIcon}>
              <Ionicons color={colors.accentInk} name="checkmark" size={22} />
            </View>
            <View style={styles.successCopy}>
              <Text style={styles.successTitle}>Export ready</Text>
              <Text style={styles.successMeta}>
                {completedExport.savedCount === completedExport.uris.length
                  ? `${completedExport.uris.length} output${
                      completedExport.uris.length === 1 ? '' : 's'
                    } saved to your media library.`
                  : `${completedExport.savedCount} of ${completedExport.uris.length} outputs saved. Use Share for page 1.`}
              </Text>
            </View>
            <IconButton icon="share-outline" onPress={() => void shareOutput()} tone="surface" />
          </View>
        ) : null}

      </ScrollView>
    </SafeAreaView>
  );
}

function SelectorButton({
  active,
  disabled,
  icon,
  label,
  onPress,
}: {
  active: boolean;
  disabled: boolean;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.selectorButton,
        active && styles.selectorButtonActive,
        disabled && styles.disabled,
      ]}
    >
      <Ionicons
        color={active ? colors.accentInk : colors.textMuted}
        name={icon}
        size={19}
      />
      <Text style={[styles.selectorText, active && styles.selectorTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function PresetCard({
  active,
  badge,
  disabled,
  dimensions,
  label,
  onPress,
}: {
  active: boolean;
  badge?: string;
  disabled: boolean;
  dimensions: { width: number; height: number };
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.presetCard,
        active && styles.presetCardActive,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.presetTitleRow}>
        <Text style={styles.presetTitle}>{label}</Text>
        {badge ? <Text style={styles.presetBadge}>{badge}</Text> : null}
      </View>
      <Text style={styles.presetDimensions}>
        {dimensions.width} × {dimensions.height}
      </Text>
      <Text style={styles.presetCopy}>
        {label === 'Max' ? 'Highest detail' : 'Fast, social-ready'}
      </Text>
      <View style={[styles.radio, active && styles.radioActive]}>
        {active ? <View style={styles.radioDot} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: colors.background,
    flex: 1,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 44,
  },
  content: {
    paddingBottom: 36,
    paddingHorizontal: 16,
  },
  previewStage: {
    alignItems: 'center',
    backgroundColor: '#111111',
    borderRadius: radius.lg,
    justifyContent: 'center',
    minHeight: 240,
    marginHorizontal: 16,
    overflow: 'hidden',
    padding: 12,
  },
  recordingView: {
    backgroundColor: colors.canvas,
    overflow: 'hidden',
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 10,
    marginTop: 22,
    textTransform: 'uppercase',
  },
  segmented: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    flexDirection: 'row',
    padding: 4,
  },
  selectorButton: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    paddingVertical: 11,
  },
  selectorButtonActive: {
    backgroundColor: colors.accent,
  },
  selectorText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  selectorTextActive: {
    color: colors.accentInk,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 10,
  },
  presetCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flex: 1,
    minHeight: 126,
    padding: 14,
  },
  presetCardActive: {
    borderColor: colors.accent,
    borderWidth: 2,
  },
  presetTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  presetTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  presetBadge: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    color: colors.accentInk,
    fontSize: 9,
    fontWeight: '800',
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  presetDimensions: {
    color: colors.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    marginTop: 16,
  },
  presetCopy: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 3,
  },
  radio: {
    alignItems: 'center',
    borderColor: colors.textMuted,
    borderRadius: radius.pill,
    borderWidth: 1,
    bottom: 12,
    height: 18,
    justifyContent: 'center',
    position: 'absolute',
    right: 12,
    width: 18,
  },
  radioActive: {
    borderColor: colors.accent,
  },
  radioDot: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    height: 10,
    width: 10,
  },
  outputDetails: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    padding: 14,
  },
  outputTitle: {
    color: colors.text,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    fontWeight: '800',
  },
  outputMeta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  ratioBadge: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  ratioText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 17,
  },
  primaryButtonText: {
    color: colors.accentInk,
    fontSize: 16,
    fontWeight: '800',
  },
  progressCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginTop: 16,
    padding: 16,
  },
  progressHeader: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  progressTitle: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 9,
  },
  progressValue: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    height: 5,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    backgroundColor: colors.accent,
    height: '100%',
  },
  cancelButton: {
    alignSelf: 'center',
    marginTop: 14,
    padding: 6,
  },
  cancelText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  successCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: 'rgba(221,252,114,0.3)',
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 12,
    padding: 12,
  },
  successIcon: {
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  successCopy: {
    flex: 1,
    marginHorizontal: 11,
  },
  successTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  successMeta: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 3,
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
    opacity: 0.72,
    transform: [{ scale: 0.99 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
