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
  createBlankProject, createMediaLayer, createShapeLayer, createTextLayer, getLayerBounds,
  getLayerRenderBounds, projectToTemplate, snapLayerTransformWithGuides,
} = require(path.join(__dirname, '..', 'src', 'utils', 'collage.ts'));
const { SHAPES, SHAPE_IDS, SHAPE_ARTWORK_LICENSE } =
  require(path.join(__dirname, '..', 'src', 'constants', 'shapes.ts'));
const { parseCollageDocument } =
  require(path.join(__dirname, '..', 'src', 'services', 'jsonTransfer.ts'));
const { mediaRenderKey } = require(path.join(__dirname, '..', 'src', 'utils', 'playback.ts'));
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
  assert.equal(SHAPE_IDS.length, 26);
  for (const id of SHAPE_IDS) {
    const definition = SHAPES[id];
    const layer = createShapeLayer(id);
    const svg = validateSvg(`<svg viewBox="${definition.viewBox ?? '0 0 100 100'}"><path d="${definition.path}"/></svg>`);
    assert.ok(svg.width > 0 && svg.height > 0);
    assert.ok((definition.aspectRatio ?? 1) > 0);
    if (definition.outline) assert.ok(layer.strokeWidth > 0, `${id} needs a visible line`);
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
