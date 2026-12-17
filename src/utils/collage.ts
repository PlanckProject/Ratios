import { ASPECT_RATIOS, getExportDimensions } from '../constants/ratios';
import { defaultShapeFill, SHAPES, type BuiltInShape } from '../constants/shapes';
import { colors } from '../constants/theme';
import { mediaStyleOutsets } from './mediaStyle';
import { videoSegmentDurationMs } from './playback';
import { shapeStyleOutsets } from './shapeStyle';
import type {
  AspectRatioId,
  CollageDocument,
  CollageLayer,
  CollageProject,
  CollageTemplate,
  LayerTransform,
  MediaKind,
  MediaLayer,
  MediaSource,
  PickedMedia,
  ShapeLayer,
  TextLayer,
} from '../types/collage';

const APP_VERSION = '1.0.2';

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
export type TransformMode = 'move' | 'resize' | 'rotate';
export interface SnapGuide {
  axis: 'x' | 'y' | 'rotation';
  position: number;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function timestamp(): string {
  return new Date().toISOString();
}

function baseLayer(
  type: CollageLayer['type'],
  name: string,
  transform: Partial<CollageLayer['transform']> = {},
): Omit<CollageLayer, 'type'> & { type: CollageLayer['type'] } {
  const now = timestamp();
  return {
    id: createId(type),
    type,
    name,
    zIndex: 0,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    transform: {
      x: 0.1,
      y: 0.1,
      width: 0.8,
      height: 0.4,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      anchorX: 0.5,
      anchorY: 0.5,
      ...transform,
    },
    timing: {
      startMs: 0,
      endMs: 8000,
    },
    animations: {},
    metadata: {
      createdAt: now,
      updatedAt: now,
      tags: [],
    },
  } as Omit<CollageLayer, 'type'> & { type: CollageLayer['type'] };
}

export function createMediaLayer(
  mediaKind: MediaKind = 'any',
  transform: Partial<MediaLayer['transform']> = {},
): MediaLayer {
  return {
    ...baseLayer('media', mediaKind === 'video' ? 'Video' : 'Media', transform),
    type: 'media',
    mediaKind,
    fit: 'cover',
    crop: {
      x: 0.5,
      y: 0.5,
      zoom: 1,
      aspectRatio: 'free',
      flipX: false,
      flipY: false,
    },
    frame: {
      shape: 'rectangle',
      borderRadius: 0,
      borderWidth: 0,
      borderColor: '#FFFFFF',
      borderStyle: 'solid',
      borderPosition: 'inside',
      borderSpacing: 6,
      borderOpacity: 0,
      shadow: {
        color: '#000000',
        opacity: 0,
        radius: 12,
        offsetX: 0,
        offsetY: 4,
      },
    },
    playback: {
      muted: true,
      loop: true,
      speed: 1,
      trimStartMs: 0,
    },
  };
}

export function hasMediaDimensions(
  source: Pick<MediaSource, 'width' | 'height'>,
): source is { width: number; height: number } {
  return typeof source.width === 'number' && typeof source.height === 'number' &&
    Number.isFinite(source.width) && Number.isFinite(source.height) &&
    source.width > 0 && source.height > 0;
}

export function fitMediaToFrame(
  source: Pick<MediaSource, 'width' | 'height'>,
  aspectRatio: AspectRatioId,
  frame: Pick<LayerTransform, 'width' | 'height'>,
): Pick<LayerTransform, 'width' | 'height'> | null {
  if (!hasMediaDimensions(source)) {
    return null;
  }
  const { width, height } = source;
  const canvas = ASPECT_RATIOS[aspectRatio];
  const normalizedRatio = (width / height) * (canvas.height / canvas.width);
  const fittedWidth = Math.min(frame.width, frame.height * normalizedRatio);
  const fittedHeight = fittedWidth / normalizedRatio;
  return fittedWidth >= 0.01 && fittedHeight >= 0.01
    ? { width: fittedWidth, height: fittedHeight }
    : null;
}

function constrainFrameSize(width: number, height: number): Pick<LayerTransform, 'width' | 'height'> {
  const minimum = Math.max(0.01 / width, 0.01 / height);
  const maximum = Math.min(1000 / width, 1000 / height);
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum <= 0 || minimum > maximum) {
    throw new RangeError('These proportions exceed the supported frame size. Choose a less extreme size or scale.');
  }
  const factor = Math.min(Math.max(1, minimum), maximum);
  return {
    width: Math.min(Math.max(width * factor, 0.01), 1000),
    height: Math.min(Math.max(height * factor, 0.01), 1000),
  };
}

export function resizeMediaToPage(
  transform: LayerTransform,
  dimension: 'width' | 'height',
  pages: 1 | 2,
  pageIndex: number,
): LayerTransform {
  const width = transform.width * (Math.abs(transform.scaleX) || 1);
  const height = transform.height * (Math.abs(transform.scaleY) || 1);
  const factor = pages / (dimension === 'width' ? width : height);
  const nextWidth = dimension === 'width' ? pages : width * factor;
  const nextHeight = dimension === 'height' ? pages : height * factor;
  if (![nextWidth, nextHeight].every((size) => Number.isFinite(size) && size >= 0.01 && size <= 1000)) {
    throw new RangeError('This page-size preset would make the frame too narrow or too large. Adjust its proportions first.');
  }
  return {
    ...transform,
    x: dimension === 'width' ? pageIndex : transform.x,
    y: dimension === 'height' ? 0 : transform.y,
    width: nextWidth,
    height: nextHeight,
    scaleX: transform.scaleX < 0 ? -1 : 1,
    scaleY: transform.scaleY < 0 ? -1 : 1,
  };
}

export function getLayerBounds(
  transform: LayerTransform,
  canvasAspect: number,
): Pick<LayerTransform, 'x' | 'y' | 'width' | 'height'> {
  const radians = (transform.rotation * Math.PI) / 180;
  const width = Math.abs(transform.width * transform.scaleX * Math.cos(radians)) +
    Math.abs((transform.height * transform.scaleY * Math.sin(radians)) / canvasAspect);
  const height = Math.abs(transform.height * transform.scaleY * Math.cos(radians)) +
    Math.abs(transform.width * transform.scaleX * Math.sin(radians) * canvasAspect);
  return {
    x: transform.x + (transform.width - width) / 2,
    y: transform.y + (transform.height - height) / 2,
    width,
    height,
  };
}

export function clampLayerPosition(
  transform: LayerTransform,
  _pageCount?: number,
  _canvasAspect?: number,
): LayerTransform {
  return {
    ...transform,
    x: Math.min(Math.max(transform.x, -1000), 1000),
    y: Math.min(Math.max(transform.y, -1000), 1000),
  };
}

export function getLayerRenderBounds(
  layer: CollageLayer,
  canvasAspect: number,
): Pick<LayerTransform, 'x' | 'y' | 'width' | 'height'> {
  if (layer.type === 'text') {
    return getLayerBounds(layer.transform, canvasAspect);
  }
  const outsets = layer.type === 'media'
    ? mediaStyleOutsets(layer.frame) : shapeStyleOutsets(layer.strokeWidth, layer.shadow);
  const horizontal = outsets.x / 390;
  const vertical = outsets.y * canvasAspect / 390;
  return getLayerBounds({
    ...layer.transform,
    x: layer.transform.x - horizontal,
    y: layer.transform.y - vertical,
    width: layer.transform.width + horizontal * 2,
    height: layer.transform.height + vertical * 2,
  }, canvasAspect);
}

export function scaleLayerToValue(
  transform: LayerTransform,
  axis: 'scaleX' | 'scaleY',
  value: number,
  linked: boolean,
): LayerTransform {
  const scale = Math.min(Math.max(value, 0.25), 5);
  if (!linked) {
    return { ...transform, [axis]: scale * (transform[axis] < 0 ? -1 : 1) };
  }
  const basis = Math.abs(transform[axis]) || 1;
  const { width, height } = constrainFrameSize(
    transform.width * (Math.abs(transform.scaleX) || 1) / basis,
    transform.height * (Math.abs(transform.scaleY) || 1) / basis,
  );
  return {
    ...transform,
    x: Math.min(Math.max(transform.x + (transform.width - width) / 2, -1000), 1000),
    y: Math.min(Math.max(transform.y + (transform.height - height) / 2, -1000), 1000),
    width,
    height,
    scaleX: scale * (transform.scaleX < 0 ? -1 : 1),
    scaleY: scale * (transform.scaleY < 0 ? -1 : 1),
  };
}

export function resizeLayerByCorner(
  origin: LayerTransform,
  corner: ResizeCorner,
  dx: number,
  dy: number,
  canvasAspect: number,
  preserveAspect: boolean,
): LayerTransform {
  const radians = (origin.rotation * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const scaleX = Math.abs(origin.scaleX) || 1;
  const scaleY = Math.abs(origin.scaleY) || 1;
  const directionX = corner === 'nw' || corner === 'sw' ? -1 : 1;
  const directionY = corner === 'nw' || corner === 'ne' ? -1 : 1;
  const localDx = dx * cosine + (dy * sine) / canvasAspect;
  const localDy = dy * cosine - dx * sine * canvasAspect;
  let width = origin.width + (directionX * localDx) / scaleX;
  let height = origin.height + (directionY * localDy) / scaleY;
  if (preserveAspect) {
    const widthFactor = width / origin.width;
    const heightFactor = height / origin.height;
    const factor = Math.max(
      Math.abs(widthFactor - 1) >= Math.abs(heightFactor - 1) ? widthFactor : heightFactor,
      0.01 / origin.width,
      0.01 / origin.height,
    );
    width = origin.width * factor;
    height = origin.height * factor;
  } else {
    width = Math.max(width, 0.01);
    height = Math.max(height, 0.01);
  }
  const shiftX = (directionX * (width - origin.width) * scaleX) / 2;
  const shiftY = (directionY * (height - origin.height) * scaleY) / 2;
  return {
    ...origin,
    x: origin.x + (origin.width - width) / 2 + shiftX * cosine - (shiftY * sine) / canvasAspect,
    y: origin.y + (origin.height - height) / 2 + shiftY * cosine + shiftX * sine * canvasAspect,
    width,
    height,
  };
}

export function createTextLayer(text = 'Double tap to edit'): TextLayer {
  return {
    ...baseLayer('text', 'Text', {
      x: 0.15,
      y: 0.4,
      width: 0.7,
      height: 0.18,
    }),
    type: 'text',
    text,
    style: {
      fontFamily: 'System',
      fontSize: 30,
      fontWeight: '600',
      fontStyle: 'normal',
      color: '#FFFFFF',
      textAlign: 'center',
      letterSpacing: 0,
      lineHeight: 36,
      textTransform: 'none',
      strokeColor: '#000000',
      strokeWidth: 0,
      backgroundColor: 'transparent',
      padding: 4,
      borderRadius: 0,
      shadow: {
        color: '#000000',
        opacity: 0,
        radius: 4,
        offsetX: 0,
        offsetY: 2,
      },
    },
  };
}

export function createShapeLayer(shape: BuiltInShape = 'rounded'): ShapeLayer {
  return {
    ...baseLayer('shape', SHAPES[shape].label, {
      x: 0.2,
      y: 0.25,
      width: 0.6,
      height: 0.3,
    }),
    type: 'shape',
    shape,
    fill: defaultShapeFill(shape),
    stroke: '#FFFFFF',
    strokeWidth: shape === 'line' ? 4 : SHAPES[shape].outline ? 2 : 0,
    strokeStyle: 'solid',
    strokeOpacity: 1,
    shadow: {
      color: '#000000',
      opacity: 0,
      radius: 12,
      offsetX: 0,
      offsetY: 4,
    },
  };
}

export function normalizeLayerOrder(layers: CollageLayer[]): CollageLayer[] {
  return layers.map((layer, index) => ({
    ...layer,
    zIndex: index,
    metadata: {
      ...layer.metadata,
      updatedAt: timestamp(),
    },
  }));
}

export function calculateRequirements(layers: CollageLayer[]): CollageDocument['requirements'] {
  return {
    imageCount: layers.filter((layer) => layer.type === 'media' && layer.mediaKind === 'image').length,
    videoCount: layers.filter((layer) => layer.type === 'media' && layer.mediaKind === 'video').length,
    flexibleMediaCount: layers.filter((layer) => layer.type === 'media' && layer.mediaKind === 'any').length,
    textCount: layers.filter((layer) => layer.type === 'text').length,
    layerCount: layers.length,
  };
}

export function totalMediaRequirements(
  requirements: CollageDocument['requirements'],
): number {
  return (
    requirements.imageCount +
    requirements.videoCount +
    requirements.flexibleMediaCount
  );
}

export function createBlankProject(
  name = 'Untitled collage',
  aspectRatio: AspectRatioId = '4:5',
): CollageProject {
  const dimensions = getExportDimensions(aspectRatio);
  const now = timestamp();
  return {
    schemaVersion: 1,
    documentType: 'collage-project',
    id: createId('project'),
    name,
    description: '',
    createdAt: now,
    updatedAt: now,
    appVersion: APP_VERSION,
    canvas: {
      aspectRatio,
      width: dimensions.width,
      height: dimensions.height,
      pageCount: 1,
      pageOrder: [0],
      durationMs: 8000,
      fps: 30,
      background: {
        type: 'color',
        color: colors.canvas,
        blur: 0,
      },
      safeArea: {
        top: 0.04,
        right: 0.04,
        bottom: 0.04,
        left: 0.04,
      },
    },
    layers: [],
    requirements: {
      imageCount: 0,
      videoCount: 0,
      flexibleMediaCount: 0,
      textCount: 0,
      layerCount: 0,
    },
    editor: {
      snapMediaSize: true,
      gridSize: 12,
      showGrid: false,
      showSafeArea: false,
      zoom: 1,
    },
    metadata: {
      author: 'You',
      category: 'Custom',
      tags: [],
      locale: 'en',
    },
  };
}

export function getPageOrder(document: CollageDocument): number[] {
  const pageCount = Math.max(1, document.canvas.pageCount ?? 1);
  const configured = document.canvas.pageOrder ?? [];
  const seen = new Set<number>();
  const order: number[] = [];

  for (const page of configured) {
    if (Number.isInteger(page) && page >= 0 && page < pageCount && !seen.has(page)) {
      seen.add(page);
      order.push(page);
    }
  }
  for (let page = 0; page < pageCount; page += 1) {
    if (!seen.has(page)) {
      order.push(page);
    }
  }
  return order;
}

export function updateDocumentLayers<TDocument extends CollageDocument>(
  document: TDocument,
  layers: CollageLayer[],
): TDocument {
  const orderedLayers = normalizeLayerOrder(layers);
  return {
    ...document,
    layers: orderedLayers,
    requirements: calculateRequirements(orderedLayers),
    updatedAt: timestamp(),
  };
}

const PAGE_SNAP_THRESHOLD = 0.045;
const LAYER_SNAP_THRESHOLD = 0.04;

function pageGuides(document: CollageDocument, axis: 'x' | 'y'): number[] {
  if (axis === 'y') {
    return [0, 0.5, 1];
  }
  const pageCount = Math.max(1, document.canvas.pageCount ?? 1);
  const guides: number[] = [];
  for (let page = 0; page < pageCount; page += 1) {
    guides.push(page, page + 0.5);
  }
  guides.push(Math.ceil(pageCount));
  return guides;
}

function layerGuides(
  bounds: Array<Pick<LayerTransform, 'x' | 'y' | 'width' | 'height'>>,
  axis: 'x' | 'y',
): number[] {
  const guides: number[] = [];
  for (const boundsOfLayer of bounds) {
    const start = axis === 'x' ? boundsOfLayer.x : boundsOfLayer.y;
    const size = axis === 'x' ? boundsOfLayer.width : boundsOfLayer.height;
    guides.push(start, start + size / 2, start + size);
  }
  return guides;
}

function nearestSnap(
  points: number[],
  candidates: number[],
  threshold: number,
): { delta: number; position: number } | null {
  let best: { delta: number; position: number } | null = null;
  let bestDistance = threshold;
  for (const point of points) {
    for (const candidate of candidates) {
      const delta = candidate - point;
      const distance = Math.abs(delta);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { delta, position: candidate };
      }
    }
  }
  return best;
}

function findSnap(
  points: number[],
  pageCandidates: number[],
  layerCandidates: number[],
): { delta: number; position: number } | null {
  const pageSnap = nearestSnap(points, pageCandidates, PAGE_SNAP_THRESHOLD);
  const layerSnap = nearestSnap(points, layerCandidates, LAYER_SNAP_THRESHOLD);
  return layerSnap && (!pageSnap || Math.abs(layerSnap.delta) <= Math.abs(pageSnap.delta))
    ? layerSnap : pageSnap;
}

export function snapLayerTransform(
  document: CollageDocument,
  layerId: string,
  transform: LayerTransform,
): LayerTransform {
  return snapLayerTransformWithGuides(document, layerId, transform).transform;
}

export function normalizeRotation(rotation: number): number {
  const normalized = ((rotation + 180) % 360 + 360) % 360 - 180;
  return normalized === -180 && rotation > 0 ? 180 : normalized;
}

export function snapLayerTransformWithGuides(
  document: CollageDocument,
  layerId: string,
  transform: LayerTransform,
  mode?: TransformMode,
): { transform: LayerTransform; guides: SnapGuide[] } {
  if (mode === 'rotate') {
    const requested = normalizeRotation(transform.rotation);
    const rotation = Math.round(requested / 15) * 15;
    return document.editor.snapMediaSize && Math.abs(rotation - requested) <= 3
      ? { transform: { ...transform, rotation }, guides: [{ axis: 'rotation', position: rotation }] }
      : { transform: { ...transform, rotation: requested }, guides: [] };
  }
  if (!document.editor.snapMediaSize) {
    return { transform, guides: [] };
  }

  const currentLayer = document.layers.find((layer) => layer.id === layerId);
  const currentTransform = currentLayer?.transform;
  const ratio = ASPECT_RATIOS[document.canvas.aspectRatio];
  const canvasAspect = ratio.width / ratio.height;
  const otherBounds = document.layers
    .filter((layer) => layer.id !== layerId && layer.visible)
    .map((layer) => getLayerBounds(layer.transform, canvasAspect));
  const xPage = pageGuides(document, 'x');
  const yPage = pageGuides(document, 'y');
  const xLayers = layerGuides(otherBounds, 'x');
  const yLayers = layerGuides(otherBounds, 'y');

  const bounds = getLayerBounds(transform, canvasAspect);
  const left = bounds.x;
  const width = Math.max(transform.width, 0.01);
  const centerX = left + bounds.width / 2;
  const right = left + bounds.width;
  const top = bounds.y;
  const height = Math.max(transform.height, 0.01);
  const centerY = top + bounds.height / 2;
  const bottom = top + bounds.height;

  const widthChanged = currentTransform
    ? Math.abs(transform.width - currentTransform.width) > 1e-6
    : false;
  const heightChanged = currentTransform
    ? Math.abs(transform.height - currentTransform.height) > 1e-6
    : false;
  const leftChanged = currentTransform
    ? Math.abs(transform.x - currentTransform.x) > 1e-6
    : false;
  const topChanged = currentTransform
    ? Math.abs(transform.y - currentTransform.y) > 1e-6
    : false;

  if (
    (widthChanged || heightChanged) &&
    (transform.rotation % 360 !== 0 ||
      Math.abs(transform.scaleX) !== 1 || Math.abs(transform.scaleY) !== 1)
  ) {
    return { transform, guides: [] };
  }

  const xSnap = findSnap(
    widthChanged ? [leftChanged ? left : right] : [left, centerX, right],
    xPage,
    xLayers,
  );
  const ySnap = findSnap(
    heightChanged ? [topChanged ? top : bottom] : [top, centerY, bottom],
    yPage,
    yLayers,
  );
  let nextX = transform.x;
  let nextY = transform.y;
  let nextWidth = width;
  let nextHeight = height;

  if (
    currentLayer?.type === 'media' && currentLayer.crop.aspectRatio !== 'free' &&
    (widthChanged || heightChanged)
  ) {
    const factors = [
      xSnap ? (width + (leftChanged ? -xSnap.delta : xSnap.delta)) / width : null,
      ySnap ? (height + (topChanged ? -ySnap.delta : ySnap.delta)) / height : null,
    ].filter((factor): factor is number =>
      factor !== null && width * factor >= 0.01 && height * factor >= 0.01,
    );
    const factor = factors.sort((a, b) => Math.abs(a - 1) - Math.abs(b - 1))[0] ?? 1;
    nextWidth = width * factor;
    nextHeight = height * factor;
    nextX += leftChanged ? width - nextWidth : 0;
    nextY += topChanged ? height - nextHeight : 0;
  } else {
    if (!widthChanged) {
      nextX += xSnap?.delta ?? 0;
    } else if (leftChanged) {
      nextX += xSnap?.delta ?? 0;
      nextWidth -= xSnap?.delta ?? 0;
    } else {
      nextWidth += xSnap?.delta ?? 0;
    }

    if (!heightChanged) {
      nextY += ySnap?.delta ?? 0;
    } else if (topChanged) {
      nextY += ySnap?.delta ?? 0;
      nextHeight -= ySnap?.delta ?? 0;
    } else {
      nextHeight += ySnap?.delta ?? 0;
    }
  }

  const result = {
    ...transform,
    x: nextX,
    y: nextY,
    width: Math.max(0.01, nextWidth),
    height: Math.max(0.01, nextHeight),
  };
  const finalBounds = getLayerBounds(result, canvasAspect);
  const guides: SnapGuide[] = [];
  if (xSnap && [
    finalBounds.x, finalBounds.x + finalBounds.width / 2, finalBounds.x + finalBounds.width,
  ].some((point) => Math.abs(point - xSnap.position) < 1e-6)) {
    guides.push({ axis: 'x', position: xSnap.position });
  }
  if (ySnap && [
    finalBounds.y, finalBounds.y + finalBounds.height / 2, finalBounds.y + finalBounds.height,
  ].some((point) => Math.abs(point - ySnap.position) < 1e-6)) {
    guides.push({ axis: 'y', position: ySnap.position });
  }
  return { transform: result, guides };
}

export function instantiateTemplate(
  template: CollageTemplate,
  name = template.name,
): CollageProject {
  const now = timestamp();
  const { background } = template.canvas;
  const layers = normalizeLayerOrder(
    template.layers.map((layer) => ({
      ...layer,
      ...(layer.type === 'media' && layer.source?.role === 'placeholder' ? { source: undefined } : {}),
      id: createId(layer.type),
      metadata: {
        ...layer.metadata,
        createdAt: now,
        updatedAt: now,
      },
    })),
  );

  return {
    ...template,
    id: createId('project'),
    documentType: 'collage-project',
    name,
    createdAt: now,
    updatedAt: now,
    canvas: background.source?.role === 'placeholder'
      ? { ...template.canvas, background: { ...background, type: 'color', source: undefined } }
      : template.canvas,
    layers,
    requirements: calculateRequirements(layers),
    metadata: {
      ...template.metadata,
      sourceTemplateId: template.id,
      previewUri: undefined,
      author: 'You',
    },
  };
}

export function fillMediaSlots(
  layers: CollageLayer[],
  slotIds: readonly string[],
  assets: readonly PickedMedia[],
): { layers: CollageLayer[]; unused: PickedMedia[] } {
  const ids = new Set(slotIds);
  const slots = layers.filter((layer): layer is MediaLayer => layer.type === 'media' && ids.has(layer.id));
  const assignments = new Map<string, PickedMedia>();
  const unused: PickedMedia[] = [];
  for (const asset of assets) {
    const slot = slots.find((item) => item.mediaKind === asset.kind && !assignments.has(item.id)) ??
      slots.find((item) => item.mediaKind === 'any' && !assignments.has(item.id));
    if (slot) {
      assignments.set(slot.id, asset);
    } else {
      unused.push(asset);
    }
  }

  const now = timestamp();
  const filled = layers.map((layer) => {
    const asset = assignments.get(layer.id);
    if (layer.type !== 'media' || !asset) {
      return layer;
    }
    return {
      ...layer,
      mediaKind: asset.kind,
      name: asset.source.fileName ?? (asset.kind === 'video' ? 'Video' : 'Image'),
      source: asset.source,
      playback: { ...layer.playback, trimStartMs: 0, trimEndMs: undefined },
      metadata: { ...layer.metadata, updatedAt: now },
    };
  });
  return { layers: filled, unused };
}

export function duplicateProject(project: CollageProject): CollageProject {
  const now = timestamp();
  const layers = project.layers.map((layer) => ({
    ...layer,
    id: createId(layer.type),
    metadata: {
      ...layer.metadata,
      createdAt: now,
      updatedAt: now,
    },
  }));

  return {
    ...project,
    id: createId('project'),
    name: `${project.name} copy`,
    createdAt: now,
    updatedAt: now,
    layers: normalizeLayerOrder(layers),
  };
}

export function projectToTemplate(project: CollageProject): CollageTemplate {
  const now = timestamp();
  const layers = project.layers.map((layer) => {
    if (layer.type !== 'media' || layer.source?.role !== 'user') {
      return layer;
    }
    return {
      ...layer,
      source: undefined,
    };
  });

  return {
    ...project,
    id: createId('template'),
    documentType: 'collage-template',
    name: `${project.name} template`,
    createdAt: now,
    updatedAt: now,
    layers,
    requirements: calculateRequirements(layers),
    metadata: {
      ...project.metadata,
      author: 'You',
      category: project.metadata.category || 'Custom',
      sourceTemplateId: undefined,
      previewUri: undefined,
    },
  };
}

export function changeCanvasRatio<TDocument extends CollageDocument>(
  document: TDocument,
  aspectRatio: AspectRatioId,
): TDocument {
  const dimensions = getExportDimensions(aspectRatio);
  const previous = ASPECT_RATIOS[document.canvas.aspectRatio];
  const next = ASPECT_RATIOS[aspectRatio];
  const heightFactor = (next.width / next.height) / (previous.width / previous.height);
  return {
    ...document,
    canvas: {
      ...document.canvas,
      aspectRatio,
      width: dimensions.width,
      height: dimensions.height,
    },
    layers: document.layers.map((layer) =>
      layer.type === 'media' && layer.crop.aspectRatio !== 'free'
        ? {
            ...layer,
            transform: {
              ...layer.transform,
              ...constrainFrameSize(layer.transform.width, layer.transform.height * heightFactor),
            },
          }
        : layer,
    ),
    updatedAt: timestamp(),
  };
}

export function resolvePageDurationMs(
  document: CollageDocument,
  pageIndex: number,
  videoDurations?: Readonly<Record<string, number>>,
): number {
  const ratio = ASPECT_RATIOS[document.canvas.aspectRatio];
  const canvasAspect = ratio.width / ratio.height;
  const durations: number[] = [];
  for (const layer of document.layers) {
    if (!layer.visible) {
      continue;
    }
    const bounds = getLayerRenderBounds(layer, canvasAspect);
    if (!(bounds.x + bounds.width > pageIndex && bounds.x < pageIndex + 1)) {
      continue;
    }
    const duration = videoSegmentDurationMs(
      layer,
      layer.type === 'media' && layer.source ? videoDurations?.[layer.source.uri] : undefined,
    );
    if (duration !== null) {
      durations.push(duration);
    }
  }
  if (!durations.length) {
    return document.canvas.durationMs;
  }
  return Math.min(Math.max(100, Math.max(...durations)), 86_400_000);
}

export function syncDocumentDuration<TDocument extends CollageDocument>(
  document: TDocument,
  videoDurations?: Readonly<Record<string, number>>,
): TDocument {
  const previousDuration = document.canvas.durationMs;
  const durations: number[] = [];
  for (const layer of document.layers) {
    if (!layer.visible) {
      continue;
    }
    const duration = videoSegmentDurationMs(
      layer,
      layer.type === 'media' && layer.source ? videoDurations?.[layer.source.uri] : undefined,
    );
    if (duration !== null) {
      durations.push(duration);
    }
  }
  const targetDuration = durations.length
    ? Math.min(Math.max(100, Math.max(...durations)), 86_400_000)
    : previousDuration;

  let layersChanged = false;
  const nextLayers = document.layers.map((layer) => {
    const fullSpan = layer.timing.startMs === 0 && layer.timing.endMs === previousDuration;
    const nextStart = fullSpan ? 0 : Math.min(Math.max(0, layer.timing.startMs), targetDuration);
    const nextEnd = fullSpan
      ? targetDuration
      : Math.min(Math.max(nextStart, layer.timing.endMs), targetDuration);
    if (nextStart === layer.timing.startMs && nextEnd === layer.timing.endMs) {
      return layer;
    }
    layersChanged = true;
    return {
      ...layer,
      timing: {
        startMs: nextStart,
        endMs: nextEnd,
      },
    };
  });

  if (targetDuration === previousDuration && !layersChanged) {
    return document;
  }
  return {
    ...document,
    canvas: targetDuration === previousDuration
      ? document.canvas
      : { ...document.canvas, durationMs: targetDuration },
    layers: layersChanged ? nextLayers : document.layers,
  };
}

export function gridLayers(
  preset: 'two-columns' | 'two-rows' | 'four-grid' | 'feature' | 'three-columns' | 'six-grid' | 'rounded-frame',
): MediaLayer[] {
  const gap = 0.012;
  const groupId = createId('grid');
  if (preset === 'rounded-frame') {
    const layer = createMediaLayer('any', { x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
    return [{
      ...layer,
      name: 'Rounded photo frame',
      groupId,
      frame: {
        ...layer.frame,
        shape: 'rounded',
        borderRadius: 18,
        borderWidth: 6,
        shadow: { ...layer.frame.shadow, opacity: 0.2, offsetY: 8 },
      },
    }];
  }
  if (preset === 'three-columns' || preset === 'six-grid') {
    const columns = preset === 'three-columns' ? 3 : 2;
    const rows = preset === 'three-columns' ? 1 : 3;
    const width = (1 - gap * (columns - 1)) / columns;
    const height = (1 - gap * (rows - 1)) / rows;
    return Array.from({ length: columns * rows }, (_, index) => ({
      ...createMediaLayer('any', {
        x: (index % columns) * (width + gap),
        y: Math.floor(index / columns) * (height + gap),
        width,
        height,
      }),
      name: `Grid slot ${index + 1}`,
      groupId,
    }));
  }
  const transforms: Array<Pick<MediaLayer['transform'], 'x' | 'y' | 'width' | 'height'>> =
    preset === 'two-columns'
      ? [
          { x: 0, y: 0, width: 0.5 - gap / 2, height: 1 },
          { x: 0.5 + gap / 2, y: 0, width: 0.5 - gap / 2, height: 1 },
        ]
      : preset === 'two-rows'
        ? [
            { x: 0, y: 0, width: 1, height: 0.5 - gap / 2 },
            { x: 0, y: 0.5 + gap / 2, width: 1, height: 0.5 - gap / 2 },
          ]
        : preset === 'feature'
          ? [
              { x: 0, y: 0, width: 0.62, height: 1 },
              { x: 0.62 + gap, y: 0, width: 0.38 - gap, height: 0.5 - gap / 2 },
              {
                x: 0.62 + gap,
                y: 0.5 + gap / 2,
                width: 0.38 - gap,
                height: 0.5 - gap / 2,
              },
            ]
          : [
              { x: 0, y: 0, width: 0.5 - gap / 2, height: 0.5 - gap / 2 },
              {
                x: 0.5 + gap / 2,
                y: 0,
                width: 0.5 - gap / 2,
                height: 0.5 - gap / 2,
              },
              {
                x: 0,
                y: 0.5 + gap / 2,
                width: 0.5 - gap / 2,
                height: 0.5 - gap / 2,
              },
              {
                x: 0.5 + gap / 2,
                y: 0.5 + gap / 2,
                width: 0.5 - gap / 2,
                height: 0.5 - gap / 2,
              },
            ];

  return transforms.map((transform, index) => ({
    ...createMediaLayer('any', transform),
    name: `Grid slot ${index + 1}`,
    groupId,
  }));
}
