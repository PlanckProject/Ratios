const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');

const nativeModules = new Set([
  'expo-document-picker', 'expo-file-system/legacy', 'expo-sharing', 'react-native',
]);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (nativeModules.has(specifier) && context.parentURL?.endsWith('/services/jsonTransfer.ts')) {
      return { url: `ratios-test:${specifier}`, shortCircuit: true };
    }
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !path.extname(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('ratios-test:')) {
      return { format: 'module', source: 'export const Share = {};', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const {
  clampLayerPosition, createBlankProject, createMediaLayer, createShapeLayer, createTextLayer,
  fillMediaSlots, getLayerBounds, getLayerRenderBounds, instantiateTemplate, projectToTemplate,
  resolvePageDurationMs, snapLayerTransformWithGuides, syncDocumentDuration,
} = require(path.join(__dirname, '..', 'src', 'utils', 'collage.ts'));
const { BUILTIN_TEMPLATES } = require(path.join(__dirname, '..', 'src', 'data', 'templates.ts'));
const { createSliderGesture } = require(path.join(__dirname, '..', 'src', 'utils', 'sliderGesture.ts'));
const { SHAPES, SHAPE_IDS, SHAPE_ARTWORK_LICENSE } =
  require(path.join(__dirname, '..', 'src', 'constants', 'shapes.ts'));
const { parseCollageDocument } =
  require(path.join(__dirname, '..', 'src', 'services', 'jsonTransfer.ts'));
const {
  formatVideoDuration, formatVideoTimestamp, isVideoLayer, mediaRenderKey,
  MIN_VIDEO_SEGMENT_MS, resetVideoTrim, resolveTrimDragMode, resolveVideoTrim,
  setVideoSegmentEnd, setVideoSegmentLength, setVideoSegmentStart, shiftVideoSegment,
  videoSegmentDurationMs, videoTimeMs,
} = require(path.join(__dirname, '..', 'src', 'utils', 'playback.ts'));
const { shapeContentEqual, shapeStyleOutsets } = require(path.join(__dirname, '..', 'src', 'utils', 'shapeStyle.ts'));
const { validateSvg } = require(path.join(__dirname, '..', 'src', 'utils', 'svg.ts'));

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `Expected ${actual} to equal ${expected}`);
}

function documentWith(layers) {
  const document = createBlankProject('Regression');
  return {
    ...document,
    canvas: { ...document.canvas, aspectRatio: '1:1', width: 1080, height: 1080 },
    layers,
  };
}

function snapFixture() {
  const moving = createMediaLayer('image', { x: 0.1, y: 0.15, width: 0.15, height: 0.12 });
  const anchor = createMediaLayer('image', { x: 0.52, y: 0.31, width: 0.22, height: 0.17 });
  return { moving, anchor, document: documentWith([moving, anchor]) };
}

test('closer media edges win over a nearby page guide on both axes', () => {
  const { moving, document } = snapFixture();
  const result = snapLayerTransformWithGuides(document, moving.id, {
    ...moving.transform, x: 0.515, y: 0.304,
  }, 'move');
  close(result.transform.x, 0.52);
  close(result.transform.y, 0.31);
  assert.deepEqual(result.guides, [{ axis: 'x', position: 0.52 }, { axis: 'y', position: 0.31 }]);
});

test('media right edges and centers are snapping anchors', () => {
  const { moving, document } = snapFixture();
  const edge = snapLayerTransformWithGuides(document, moving.id, {
    ...moving.transform, x: 0.735,
  }, 'move');
  close(edge.transform.x, 0.74);
  const center = snapLayerTransformWithGuides(document, moving.id, {
    ...moving.transform, x: 0.551,
  }, 'move');
  close(center.transform.x + center.transform.width / 2, 0.63);
});

test('the page still wins when its anchor is closer', () => {
  const { moving, document } = snapFixture();
  const result = snapLayerTransformWithGuides(document, moving.id, {
    ...moving.transform, x: 0.499,
  }, 'move');
  close(result.transform.x, 0.5);
});

test('hidden layers are excluded but locked visible layers remain anchors', () => {
  const { moving, anchor, document } = snapFixture();
  const proposal = { ...moving.transform, x: 0.515 };
  const hidden = snapLayerTransformWithGuides({
    ...document, layers: [moving, { ...anchor, visible: false }],
  }, moving.id, proposal, 'move');
  close(hidden.transform.x, 0.5);
  const locked = snapLayerTransformWithGuides({
    ...document, layers: [moving, { ...anchor, locked: true }],
  }, moving.id, proposal, 'move');
  close(locked.transform.x, 0.52);
});

test('a layer never snaps to its own previous position', () => {
  const moving = createMediaLayer('image', { x: 0.13, y: 0.15, width: 0.1, height: 0.1 });
  const proposal = { ...moving.transform, x: 0.132, y: 0.153 };
  const result = snapLayerTransformWithGuides(documentWith([moving]), moving.id, proposal, 'move');
  assert.deepEqual(result.transform, proposal);
  assert.deepEqual(result.guides, []);
});

test('snapping uses transformed bounds of rotated and scaled media', () => {
  const moving = createMediaLayer('image', { x: 0.1, y: 0.1, width: 0.06, height: 0.05 });
  const anchor = createMediaLayer('image', {
    x: 0.39, y: 0.29, width: 0.23, height: 0.17, rotation: 30, scaleX: 1.2, scaleY: 0.8,
  });
  const bounds = getLayerBounds(anchor.transform, 1);
  const result = snapLayerTransformWithGuides(documentWith([moving, anchor]), moving.id, {
    ...moving.transform, x: bounds.x + 0.003,
  }, 'move');
  close(result.transform.x, bounds.x);
});

test('resizing snaps the moving edge to another media item', () => {
  const { moving, document } = snapFixture();
  const result = snapLayerTransformWithGuides(document, moving.id, {
    ...moving.transform, width: 0.417,
  }, 'resize');
  close(result.transform.x, moving.transform.x);
  close(result.transform.width, 0.42);
  assert.ok(result.guides.some((guide) => guide.axis === 'x' && guide.position === 0.52));
});

test('locked-ratio resizing preserves proportions while snapping to media', () => {
  const { moving, anchor } = snapFixture();
  moving.crop.aspectRatio = 'original';
  moving.transform = { ...moving.transform, x: 0.1, y: 0.1, width: 0.4, height: 0.4 };
  const result = snapLayerTransformWithGuides(documentWith([moving, anchor]), moving.id, {
    ...moving.transform, width: 0.417, height: 0.417,
  }, 'resize');
  close(result.transform.width, 0.42);
  close(result.transform.height, 0.42);
});

test('disabled snapping leaves movement unchanged and clears guides', () => {
  const { moving, document } = snapFixture();
  document.editor.snapMediaSize = false;
  const proposal = { ...moving.transform, x: 0.515, y: 0.304 };
  const result = snapLayerTransformWithGuides(document, moving.id, proposal, 'move');
  assert.equal(result.transform, proposal);
  assert.deepEqual(result.guides, []);
});

test('rotation snapping keeps its three-degree threshold', () => {
  const { moving, document } = snapFixture();
  for (const [requested, expected] of [[12, 15], [13, 15], [19, 19], [-178, -180]]) {
    const result = snapLayerTransformWithGuides(document, moving.id, {
      ...moving.transform, rotation: requested,
    }, 'rotate');
    close(result.transform.rotation, expected);
  }
});

test('all catalog shapes have valid self-contained vectors and visible defaults', () => {
  assert.equal(SHAPE_IDS.length, 32);
  for (const id of SHAPE_IDS) {
    const definition = SHAPES[id];
    const layer = createShapeLayer(id);
    const svg = validateSvg(`<svg viewBox="${definition.viewBox ?? '0 0 100 100'}"><path d="${definition.path}"/></svg>`);
    assert.ok(svg.width > 0 && svg.height > 0);
    assert.ok((definition.aspectRatio ?? 1) > 0);
    if (definition.outline) assert.ok(layer.strokeWidth > 0, `${id} needs a visible line`);
    if (definition.category === 'frames') {
      assert.equal(layer.fill, '#FFFFFF', id);
      assert.equal(layer.strokeWidth, 0, id);
      close(definition.aspectRatio ?? 1, svg.width / svg.height);
    }
    assert.equal(layer.shadow.opacity, 0);
    assert.equal(layer.strokeStyle, 'solid');
    assert.equal(layer.strokeOpacity, 1);
    assert.ok(mediaRenderKey(layer), `${id} must report readiness before export`);
  }
  assert.match(SHAPE_ARTWORK_LICENSE, /Permission is hereby granted/);
  assert.match(SHAPE_ARTWORK_LICENSE, /Paweł Kuna/);
});

test('all shape styles round-trip through project and template JSON', () => {
  const layers = SHAPE_IDS.map((id) => ({
    ...createShapeLayer(id),
    fill: '#FF990080', stroke: '#ABCDEF', strokeWidth: 7.5, strokeStyle: 'dotted',
    strokeOpacity: 0.6, opacity: 0.75,
    shadow: { color: '#113355CC', opacity: 0.7, radius: 24, offsetX: -10, offsetY: 12 },
  }));
  const document = documentWith(layers);
  for (const exported of [document, projectToTemplate(document)]) {
    const parsed = parseCollageDocument(JSON.parse(JSON.stringify(exported)));
    parsed.layers.forEach((layer, index) => {
      const original = layers[index];
      for (const field of ['shape', 'fill', 'stroke', 'strokeWidth', 'strokeStyle', 'strokeOpacity', 'opacity', 'shadow']) {
        assert.deepEqual(layer[field], original[field], `${original.shape}.${field}`);
      }
    });
  }
});

test('older shapes receive defaults without losing their original colors', () => {
  const { shadow, strokeStyle, strokeOpacity, ...oldShape } = createShapeLayer('heart');
  const result = parseCollageDocument(documentWith([{ ...oldShape, fill: '#FF0000', strokeWidth: 3 }]));
  assert.equal(result.layers[0].fill, '#FF0000');
  assert.equal(result.layers[0].strokeWidth, 3);
  assert.deepEqual(result.layers[0].shadow, shadow);
  assert.equal(result.layers[0].strokeStyle, strokeStyle);
  assert.equal(result.layers[0].strokeOpacity, strokeOpacity);
});

test('legacy line thickness is preserved while new thin lines stay thin', () => {
  const { shadow, strokeStyle, strokeOpacity, ...oldLine } = createShapeLayer('line');
  for (const [width, expected] of [[0, 4], [2, 4], [9, 9]]) {
    const parsed = parseCollageDocument(documentWith([{ ...oldLine, strokeWidth: width }]));
    assert.equal(parsed.layers[0].strokeWidth, expected);
  }
  const parsed = parseCollageDocument(documentWith([{ ...createShapeLayer('line'), strokeWidth: 1 }]));
  assert.equal(parsed.layers[0].strokeWidth, 1);
});

test('invalid shape styles are rejected explicitly', () => {
  const layer = createShapeLayer('flower');
  for (const patch of [
    { strokeStyle: 'unknown' }, { strokeOpacity: 1.1 }, { strokeWidth: -1 },
    { shadow: { opacity: 1.1 } }, { shadow: { radius: -1 } },
    { shadow: { offsetX: Infinity } }, { shadow: { color: 123 } },
  ]) {
    assert.throws(() => parseCollageDocument(documentWith([{ ...layer, ...patch }])));
  }
});

test('SVG colors and shadows survive import without weakening SVG validation', () => {
  const svg = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 2H22V22H2Z"/><path fill="#FF0000" d="M5 5H8V8H5Z"/></svg>';
  const shape = { ...createShapeLayer(), shape: 'svg', svg, shadow: {
    color: '#000000', opacity: 0.5, radius: 12, offsetX: 4, offsetY: -6,
  } };
  const parsed = parseCollageDocument(documentWith([shape]));
  assert.equal(parsed.layers[0].svg, svg);
  assert.deepEqual(parsed.layers[0].shadow, shape.shadow);
  assert.throws(() => validateSvg('<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>'));
});

test('render bounds include shape borders and shadows across page edges', () => {
  const shape = createShapeLayer('flower');
  shape.transform = { ...shape.transform, x: 0.82, y: 0.2, width: 0.16, height: 0.2 };
  shape.strokeWidth = 8;
  shape.shadow = { color: '#000000', opacity: 0.5, radius: 12, offsetX: 18, offsetY: -8 };
  const outsets = shapeStyleOutsets(shape.strokeWidth, shape.shadow);
  assert.deepEqual(outsets, { x: 46, y: 36 });
  const bounds = getLayerRenderBounds(shape, 0.75);
  close(bounds.x, shape.transform.x - 46 / 390);
  close(bounds.y, shape.transform.y - 36 * 0.75 / 390);
  assert.ok(bounds.x + bounds.width > 1);
});

test('disabled shadows do not expand shape bounds', () => {
  const shape = createShapeLayer('heart');
  assert.deepEqual(shapeStyleOutsets(0, shape.shadow), { x: 0, y: 0 });
  assert.deepEqual(getLayerRenderBounds(shape, 1), getLayerBounds(shape.transform, 1));
});

test('every shape paint change invalidates the canvas content memo', () => {
  const shape = createShapeLayer('flower');
  for (const patch of [
    { shape: 'leaf' }, { svg: '<svg viewBox="0 0 1 1"/>' }, { fill: '#FF0000' },
    { stroke: '#00FF00' }, { strokeWidth: 12 }, { strokeStyle: 'dashed' }, { strokeOpacity: 0.3 },
    { shadow: { ...shape.shadow, opacity: 0.6 } },
    { shadow: { ...shape.shadow, color: '#FF0000' } },
    { shadow: { ...shape.shadow, radius: 24 } },
    { shadow: { ...shape.shadow, offsetX: -12 } },
    { shadow: { ...shape.shadow, offsetY: 14 } },
  ]) {
    assert.equal(shapeContentEqual(shape, { ...shape, ...patch }), false, JSON.stringify(patch));
  }
});

test('transform and outer-opacity changes keep unchanged shape content memoized', () => {
  const shape = createShapeLayer('flower');
  assert.equal(shapeContentEqual(shape, { ...shape }), true);
  assert.equal(shapeContentEqual(shape, {
    ...shape, opacity: 0.5, transform: { ...shape.transform, x: 0.7, rotation: 45 },
  }), true);
});

test('media style defaults remain unchanged', () => {
  const frame = createMediaLayer().frame;
  assert.equal(frame.borderWidth, 0);
  assert.equal(frame.borderOpacity, 0);
  assert.equal(frame.borderStyle, 'solid');
  assert.equal(frame.borderPosition, 'inside');
  assert.deepEqual(frame.shadow, { color: '#000000', opacity: 0, radius: 12, offsetX: 0, offsetY: 4 });
});

test('new text layers start without a shadow', () => {
  assert.equal(createTextLayer().style.shadow.opacity, 0);
});

function slider(events) {
  return createSliderGesture({
    onTap: (x) => events.push(['tap', x]),
    onReset: () => events.push('reset'),
    onDragStart: () => events.push('start'),
    onDrag: (x) => events.push(['drag', x]),
    onDragEnd: () => events.push('end'),
  });
}

test('a double tap resets once without applying either tap position', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const gesture = slider(events);
  gesture.start(48, 20);
  gesture.end(1, -1);
  t.mock.timers.tick(120);
  gesture.start(52, 20);
  gesture.end(0, 0);
  t.mock.timers.tick(500);
  assert.deepEqual(events, ['reset']);
});

test('separate taps apply in order and a canceled slider leaves no delayed edit', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const first = slider(events);
  const second = slider(events);
  first.start(20, 20);
  first.end(0, 0);
  first.start(120, 20);
  first.end(0, 0);
  second.start(120, 20);
  second.end(0, 0);
  first.cancel();
  t.mock.timers.tick(500);
  assert.deepEqual(events, [['tap', 20], ['tap', 120], ['tap', 120]]);
  second.start(120, 20);
  second.end(0, 0);
  second.cancel();
  t.mock.timers.tick(500);
  assert.equal(events.length, 3);
});

test('a drag near a prior tap responds immediately and cannot trigger reset', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const gesture = slider(events);
  gesture.start(60, 20);
  gesture.end(0, 0);
  gesture.start(60, 20);
  gesture.move(22, 0);
  assert.deepEqual(events, ['start', ['drag', 82]]);
  gesture.end(1, 0);
  t.mock.timers.tick(500);
  assert.deepEqual(events, ['start', ['drag', 82], ['drag', 61], 'end']);
});

test('built-ins have distinct covers and fill each slide with multiple photos', () => {
  const covers = new Set();
  for (const { name, canvas, layers } of BUILTIN_TEMPLATES) {
    const tiles = layers.filter((layer) => layer.type === 'media').map((layer) => layer.transform);
    for (let page = 0; page < canvas.pageCount; page++) {
      const visible = tiles.filter(({ x, width }) => x < page + 1 && x + width > page)
        .map(({ x, y, width, height }) => ({
          left: Math.max(page, x), right: Math.min(page + 1, x + width), y, height,
        }));
      assert.ok(visible.length > 1, `${name} slide ${page + 1}`);
      close(visible.reduce((area, tile) => area + (tile.right - tile.left) * tile.height, 0), 1);
      if (page === 0) {
        const layout = visible.map(({ left, right, y, height }) => [left, right, y, height]);
        covers.add(JSON.stringify(layout.sort()));
      }
    }
  }
  assert.equal(BUILTIN_TEMPLATES.length, 16);
  assert.equal(covers.size, BUILTIN_TEMPLATES.length);
});

test('blank projects and built-in templates start with a white canvas', () => {
  assert.equal(createBlankProject().canvas.background.color, '#FFFFFF');
  const imported = parseCollageDocument({ schemaVersion: 1, canvas: {}, layers: [] });
  assert.equal(imported.canvas.background.color, '#FFFFFF');
  for (const template of BUILTIN_TEMPLATES) {
    assert.equal(instantiateTemplate(template).canvas.background.color, '#FFFFFF', template.name);
  }
});

test('every built-in template keeps its preview photos but creates empty media slots', () => {
  for (const template of BUILTIN_TEMPLATES) {
    const preview = structuredClone(template);
    const project = instantiateTemplate(template);
    assert.deepEqual(template, preview);
    assert.deepEqual(project.requirements, template.requirements);
    assert.deepEqual(project.canvas, template.canvas);
    assert.equal(project.layers.length, template.layers.length);
    project.layers.forEach((layer, index) => {
      assert.equal(layer.source, undefined, template.name);
      assert.deepEqual(layer.transform, template.layers[index].transform);
      assert.deepEqual(layer.frame, template.layers[index].frame);
    });
  }
});

test('template placeholders are removed without stripping intentional artwork', () => {
  const stock = { uri: 'https://example.com/preview.jpg', role: 'placeholder' };
  const gif = { uri: 'https://example.com/animation.mp4', role: 'remote' };
  const template = projectToTemplate(documentWith([
    { ...createMediaLayer('image'), source: stock },
    { ...createMediaLayer('video'), source: gif },
    createTextLayer('Caption'),
  ]));
  template.canvas.background = { type: 'image', color: '#333333', blur: 0, source: stock };
  template.metadata.previewUri = stock.uri;
  const project = instantiateTemplate(template);
  assert.equal(project.layers[0].source, undefined);
  assert.deepEqual(project.layers[1].source, gif);
  assert.equal(project.layers[2].text, 'Caption');
  assert.equal(project.canvas.background.type, 'color');
  assert.equal(project.canvas.background.source, undefined);
  assert.equal(project.metadata.previewUri, undefined);
  assert.deepEqual(template.canvas.background.source, stock);
});

test('picked files fill compatible slots without changing the layout or adding layers', () => {
  const flexible = createMediaLayer('any', { x: 1.2, rotation: 30 });
  const photo = createMediaLayer('image');
  const caption = createTextLayer('Title');
  const layers = [flexible, caption, photo];
  const image = { kind: 'image', source: { uri: 'file:///photo.jpg', role: 'user' } };
  const video = { kind: 'video', source: { uri: 'file:///clip.mp4', role: 'user' } };
  const { layers: filled, unused } = fillMediaSlots(layers, [flexible.id, photo.id], [image, video]);
  assert.deepEqual(unused, []);
  assert.equal(filled.length, layers.length);
  assert.equal(filled[0].source, video.source);
  assert.equal(filled[0].mediaKind, 'video');
  assert.deepEqual(filled[0].transform, flexible.transform);
  assert.deepEqual(filled[0].crop, flexible.crop);
  assert.equal(filled[1], caption);
  assert.equal(filled[2].source, image.source);
  assert.equal(flexible.source, undefined);
  const unmatched = fillMediaSlots(layers, [photo.id], [video]);
  assert.deepEqual(unmatched.layers, layers);
  assert.deepEqual(unmatched.unused, [video]);
});

test('isVideoLayer identifies video media layers and excludes images, text, and shapes', () => {
  const videoSlot = createMediaLayer('video');
  const videoByMime = {
    ...createMediaLayer('any'),
    source: { uri: 'file:///clip.mp4', mimeType: 'video/mp4', role: 'user' },
  };
  const imageLayer = {
    ...createMediaLayer('image'),
    source: { uri: 'file:///photo.jpg', mimeType: 'image/jpeg', role: 'user' },
  };
  const emptyAny = createMediaLayer('any');
  assert.equal(isVideoLayer(videoSlot), true);
  assert.equal(isVideoLayer(videoByMime), true);
  assert.equal(isVideoLayer(imageLayer), false);
  assert.equal(isVideoLayer(emptyAny), false);
  assert.equal(isVideoLayer(createTextLayer('Hi')), false);
  assert.equal(isVideoLayer(createShapeLayer('heart')), false);
});

test('video trim helpers edit length, segment position, and bounds safely', () => {
  const base = createMediaLayer('video').playback;
  const duration = 20000;

  assert.deepEqual(resolveVideoTrim(base, duration), {
    startMs: 0,
    endMs: 20000,
    lengthMs: 20000,
    durationMs: 20000,
    minLengthMs: MIN_VIDEO_SEGMENT_MS,
    isTrimmed: false,
  });

  const shortened = setVideoSegmentLength(base, 5000, duration);
  assert.equal(shortened.trimStartMs, 0);
  assert.equal(shortened.trimEndMs, 5000);

  const shifted = shiftVideoSegment(shortened, 9000, duration);
  assert.equal(shifted.trimStartMs, 9000);
  assert.equal(shifted.trimEndMs, 14000);

  const clampedShift = shiftVideoSegment(shortened, 18000, duration);
  assert.equal(clampedShift.trimStartMs, 15000);
  assert.equal(clampedShift.trimEndMs, 20000);

  const extendedNearEnd = setVideoSegmentLength(clampedShift, 8000, duration);
  assert.equal(extendedNearEnd.trimStartMs, 12000);
  assert.equal(extendedNearEnd.trimEndMs, 20000);

  const trimmedStart = setVideoSegmentStart(shifted, 13950, duration);
  assert.equal(trimmedStart.trimStartMs, 14000 - MIN_VIDEO_SEGMENT_MS);
  assert.equal(trimmedStart.trimEndMs, 14000);

  const trimmedEnd = setVideoSegmentEnd(shifted, 9050, duration);
  assert.equal(trimmedEnd.trimStartMs, 9000);
  assert.equal(trimmedEnd.trimEndMs, 9000 + MIN_VIDEO_SEGMENT_MS);

  const backToFull = setVideoSegmentLength(shifted, 25000, duration);
  assert.equal(backToFull.trimStartMs, 0);
  assert.equal(backToFull.trimEndMs, undefined);

  const reset = resetVideoTrim(shifted);
  assert.equal(reset.trimStartMs, 0);
  assert.equal(reset.trimEndMs, undefined);

  const shortClip = resolveVideoTrim(base, 120);
  assert.equal(shortClip.minLengthMs, 120);
  assert.equal(shortClip.lengthMs, 120);
});

test('trim range drag mode detects handles, segment body, and outside jumps', () => {
  assert.equal(resolveTrimDragMode(108, 108, 208, 116, 200), 'start');
  assert.equal(resolveTrimDragMode(208, 108, 208, 116, 200), 'end');
  assert.equal(resolveTrimDragMode(158, 108, 208, 116, 200), 'move');
  assert.equal(resolveTrimDragMode(30, 108, 208, 116, 200), 'jump');
  assert.equal(resolveTrimDragMode(280, 108, 208, 116, 200), 'jump');
});

test('videoTimeMs respects trimmed segment bounds for looping and non-looping playback', () => {
  const layer = {
    ...createMediaLayer('video'),
    source: { uri: 'file:///clip.mp4', durationMs: 20000, role: 'user' },
    playback: { muted: true, loop: true, speed: 1, trimStartMs: 5000, trimEndMs: 10000 },
  };
  assert.equal(videoTimeMs(layer, 0), 5000);
  assert.equal(videoTimeMs(layer, 2500), 7500);
  assert.equal(videoTimeMs(layer, 6000), 6000);

  const nonLooping = { ...layer, playback: { ...layer.playback, loop: false } };
  assert.equal(videoTimeMs(nonLooping, 6000), 9999);
});

test('syncDocumentDuration and resolvePageDurationMs keep timings valid for export and JSON', () => {
  const video = {
    ...createMediaLayer('video', { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }),
    source: { uri: 'file:///clip.mp4', durationMs: 20000, role: 'user' },
    playback: { muted: true, loop: true, speed: 1, trimStartMs: 4000, trimEndMs: 16000 },
  };
  const caption = createTextLayer('Summer');
  const longerDoc = syncDocumentDuration(documentWith([video, caption]));
  assert.equal(longerDoc.canvas.durationMs, 12000);
  assert.deepEqual(longerDoc.layers[0].timing, { startMs: 0, endMs: 12000 });
  assert.deepEqual(longerDoc.layers[1].timing, { startMs: 0, endMs: 12000 });

  const trimmedShorter = {
    ...longerDoc,
    layers: [
      { ...longerDoc.layers[0], playback: { ...video.playback, trimStartMs: 5000, trimEndMs: 8500 } },
      longerDoc.layers[1],
    ],
  };
  const shorterDoc = syncDocumentDuration(trimmedShorter);
  assert.equal(shorterDoc.canvas.durationMs, 3500);
  assert.deepEqual(shorterDoc.layers[0].timing, { startMs: 0, endMs: 3500 });
  assert.deepEqual(shorterDoc.layers[1].timing, { startMs: 0, endMs: 3500 });

  const parsed = parseCollageDocument(JSON.parse(JSON.stringify(shorterDoc)));
  assert.equal(parsed.canvas.durationMs, 3500);
  assert.equal(parsed.layers[0].playback.trimStartMs, 5000);
  assert.equal(parsed.layers[0].playback.trimEndMs, 8500);

  const page2Video = {
    ...createMediaLayer('video', { x: 1.1, y: 0.1, width: 0.8, height: 0.8 }),
    source: { uri: 'file:///clip2.mp4', durationMs: 15000, role: 'user' },
    playback: { muted: true, loop: true, speed: 1, trimStartMs: 0, trimEndMs: 9000 },
  };
  const multiPage = syncDocumentDuration({
    ...shorterDoc,
    canvas: { ...shorterDoc.canvas, pageCount: 2, pageOrder: [0, 1] },
    layers: [...shorterDoc.layers, page2Video],
  });
  assert.equal(multiPage.canvas.durationMs, 9000);
  assert.equal(resolvePageDurationMs(multiPage, 0), 3500);
  assert.equal(resolvePageDurationMs(multiPage, 1), 9000);
  assert.equal(videoSegmentDurationMs(page2Video), 9000);
});

test('video time formatters produce compact readable timestamps and durations', () => {
  assert.equal(formatVideoTimestamp(0), '0:00.0');
  assert.equal(formatVideoTimestamp(4250), '0:04.3');
  assert.equal(formatVideoTimestamp(75400), '1:15.4');
  assert.equal(formatVideoDuration(5000), '5.0s');
  assert.equal(formatVideoDuration(65200), '1m 5.2s');
});

test('clampLayerPosition allows panning far beyond canvas edges within schema bounds', () => {
  const wide = createMediaLayer('image', { x: -12.5, y: -8.25, width: 2.5, height: 2.0 });
  const movedWide = clampLayerPosition(wide.transform, 1, 1);
  close(movedWide.x, -12.5);
  close(movedWide.y, -8.25);

  const far = clampLayerPosition({ ...wide.transform, x: -2000, y: 2000 }, 1, 1);
  close(far.x, -1000);
  close(far.y, 1000);
});
