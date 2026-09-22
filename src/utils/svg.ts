export const MAX_SVG_LENGTH = 64 * 1024;

const ELEMENTS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs',
  'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'text', 'tspan', 'title', 'desc',
]);
const NUMERIC_ATTRIBUTES = new Set([
  'd', 'points', 'viewbox', 'transform', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'stroke-width', 'stroke-dasharray',
]);

export function validateSvg(input: string): { xml: string; width: number; height: number } {
  if (input.length > MAX_SVG_LENGTH) {
    throw new Error('Use an SVG smaller than 64 KB.');
  }
  let xml = input.replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml[\s\S]*?\?>/i, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<metadata\b[\s\S]*?<\/metadata\s*>/gi, '')
    .trim();
  if (/<!|<\?/.test(xml)) {
    throw new Error('SVG declarations and external entities are not supported.');
  }
  const stack: Array<{ tag: string; owner?: string }> = [];
  const ids = new Set<string>();
  const edges = new Map<string, Set<string>>();
  const references: Array<{ owner?: string; target: string }> = [];
  let rootAttributes: Record<string, string> | null = null;
  let rootTag = '';
  let cursor = 0;
  let elements = 0;
  const edge = (owner: string | undefined, target: string) => {
    if (owner) {
      const targets = edges.get(owner) ?? new Set<string>();
      targets.add(target);
      edges.set(owner, targets);
    }
  };
  for (const token of xml.matchAll(/<(?:[^"'<>]|"[^"]*"|'[^']*')*>/g)) {
    const gap = xml.slice(cursor, token.index);
    if (gap.trim() && !stack.some((entry) => ['text', 'tspan', 'title', 'desc'].includes(entry.tag))) {
      throw new Error('The SVG contains invalid markup.');
    }
    cursor = token.index + token[0].length;
    const closing = token[0].match(/^<\/([\w:.-]+)\s*>$/);
    if (closing) {
      if (stack.pop()?.tag !== closing[1]) {
        throw new Error('The SVG contains mismatched elements.');
      }
      continue;
    }
    const opening = token[0].match(/^<([\w:.-]+)([\s\S]*?)\/?>$/);
    const tag = opening?.[1];
    if (!tag || !ELEMENTS.has(tag.toLowerCase()) || ++elements > 256 || stack.length >= 32) {
      throw new Error('Use a simple, self-contained SVG with at most 256 vector elements.');
    }
    if (!stack.length && (rootAttributes || tag !== 'svg')) {
      throw new Error('The file must contain one SVG root element.');
    }
    const attributes: Record<string, string> = Object.create(null);
    const attributeText = opening?.[2] ?? '';
    const pattern = /\s+([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
    let attributeCursor = 0;
    let attributeCount = 0;
    while (attributeText.slice(attributeCursor).trim()) {
      pattern.lastIndex = attributeCursor;
      const attribute = pattern.exec(attributeText);
      if (!attribute || ++attributeCount > 64) {
        throw new Error('SVG attributes must be quoted and reasonably sized.');
      }
      attributeCursor = pattern.lastIndex;
      const name = attribute[1] ?? '';
      const value = attribute[2] ?? attribute[3] ?? '';
      if (Object.hasOwn(attributes, name)) {
        throw new Error('SVG attributes must be unique.');
      }
      if (/^on/i.test(name) || name === 'xml:base' || /[<>]/.test(value) ||
        (!name.startsWith('xmlns') && /(?:https?:|data:|file:|javascript:)/i.test(value))) {
        throw new Error('SVG scripts and external resources are not supported.');
      }
      if (NUMERIC_ATTRIBUTES.has(name.toLowerCase())) {
        if (/\b(?:NaN|Infinity)\b/i.test(value) ||
          [...value.matchAll(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi)]
            .some((number) => !Number.isFinite(Number(number[0])) || Math.abs(Number(number[0])) > 1000000)) {
          throw new Error('The SVG contains unsupported coordinates.');
        }
      }
      if (name === 'stroke-dasharray' && value !== 'none' &&
        value.split(/[\s,]+/).some((number) => {
          const length = Number(number);
          return !Number.isFinite(length) || length < 0 || (length > 0 && length < 0.1);
        })) {
        throw new Error('The SVG dash pattern is too dense.');
      }
      attributes[name] = value;
    }
    const parent = stack.at(-1)?.owner;
    const id = attributes.id;
    if (id) {
      if (!/^[\w:.-]{1,128}$/.test(id) || ids.has(id)) {
        throw new Error('SVG element IDs must be unique and simple.');
      }
      ids.add(id);
      edge(parent, id);
    }
    const owner = id ?? parent;
    for (const [name, value] of Object.entries(attributes)) {
      const targets = name === 'href' || name === 'xlink:href' ? [value] : [];
      for (const match of value.matchAll(/url\s*\(([^)]*)\)/gi)) {
        targets.push((match[1] ?? '').trim().replace(/^['"]|['"]$/g, ''));
      }
      for (const target of targets) {
        if (!/^#[\w:.-]{1,128}$/.test(target)) {
          throw new Error('Only local SVG references are supported.');
        }
        references.push({ owner, target: target.slice(1) });
      }
    }
    if (!rootAttributes) {
      rootAttributes = attributes;
      rootTag = token[0];
    }
    if (!token[0].endsWith('/>')) {
      stack.push({ tag, owner });
    }
  }
  if (!rootAttributes || stack.length || xml.slice(cursor).trim()) {
    throw new Error('The SVG is incomplete.');
  }
  for (const reference of references) {
    if (!ids.has(reference.target)) {
      throw new Error('The SVG contains a missing reference.');
    }
    edge(reference.owner, reference.target);
  }
  const visited = new Set<string>();
  const visit = (id: string, active: Set<string>) => {
    if (active.has(id) || active.size > 32) {
      throw new Error('Cyclic or deeply nested SVG references are not supported.');
    }
    if (visited.has(id)) {
      return;
    }
    active.add(id);
    for (const target of edges.get(id) ?? []) {
      visit(target, active);
    }
    active.delete(id);
    visited.add(id);
  };
  for (const id of ids) {
    visit(id, new Set());
  }
  const viewBox = rootAttributes.viewBox?.trim().split(/[\s,]+/).map(Number);
  const dimension = (value: string | undefined) =>
    value && /^\d*\.?\d+(?:px)?$/.test(value) ? Number(value.replace(/px$/, '')) : NaN;
  const width = viewBox?.length === 4 ? viewBox[2] : dimension(rootAttributes.width);
  const height = viewBox?.length === 4 ? viewBox[3] : dimension(rootAttributes.height);
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height) ||
    width <= 0 || height <= 0 || width > 100000 || height > 100000 ||
    (viewBox && (viewBox.length !== 4 || viewBox.some((value) => !Number.isFinite(value))))) {
    throw new Error('The SVG needs a valid viewBox or pixel width and height.');
  }
  if (!viewBox) {
    xml = xml.replace(rootTag, rootTag.replace(/(\/?>)$/, ` viewBox="0 0 ${width} ${height}"$1`));
  }
  if (xml.length > MAX_SVG_LENGTH) {
    throw new Error('The normalized SVG must be smaller than 64 KB.');
  }
  return { xml, width, height };
}
