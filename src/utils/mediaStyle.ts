import type { MediaLayer } from '../types/collage';

export function borderOutset(frame: MediaLayer['frame']): number {
  return frame.borderPosition === 'outside' ? frame.borderWidth
    : frame.borderPosition === 'center' ? frame.borderWidth / 2 : 0;
}

export function mediaStyleOutsets(frame: MediaLayer['frame']): { x: number; y: number } {
  const border = frame.borderOpacity > 0 ? borderOutset(frame) : 0;
  const shadow = frame.shadow;
  return {
    x: border + (shadow.opacity > 0 ? Math.abs(shadow.offsetX) + shadow.radius * 2 : 0),
    y: border + (shadow.opacity > 0 ? Math.abs(shadow.offsetY) + shadow.radius * 2 : 0),
  };
}

export function roundedBorderDots(
  width: number,
  height: number,
  radius: number,
  diameter: number,
  gap: number,
): Array<{ x: number; y: number; size: number }> {
  const size = Math.min(diameter, width, height);
  if (size <= 0) {
    return [];
  }
  const w = width - size;
  const h = height - size;
  const r = Math.max(0, Math.min(radius - size / 2, w / 2, h / 2));
  const horizontal = w - r * 2;
  const vertical = h - r * 2;
  const arc = Math.PI * r / 2;
  const perimeter = 2 * horizontal + 2 * vertical + 4 * arc;
  const count = Math.min(192, Math.max(1, Math.floor(perimeter / Math.max(size + gap, 1))));

  const pointAt = (distance: number): { x: number; y: number } => {
    if (distance <= horizontal) {
      return { x: r + distance, y: 0 };
    }
    distance -= horizontal;
    if (distance < arc) {
      const angle = distance / r - Math.PI / 2;
      return { x: w - r + Math.cos(angle) * r, y: r + Math.sin(angle) * r };
    }
    distance -= arc;
    if (distance <= vertical) {
      return { x: w, y: r + distance };
    }
    distance -= vertical;
    if (distance < arc) {
      const angle = distance / r;
      return { x: w - r + Math.cos(angle) * r, y: h - r + Math.sin(angle) * r };
    }
    distance -= arc;
    if (distance <= horizontal) {
      return { x: w - r - distance, y: h };
    }
    distance -= horizontal;
    if (distance < arc) {
      const angle = distance / r + Math.PI / 2;
      return { x: r + Math.cos(angle) * r, y: h - r + Math.sin(angle) * r };
    }
    distance -= arc;
    if (distance <= vertical) {
      return { x: 0, y: h - r - distance };
    }
    distance -= vertical;
    const angle = r > 0 ? distance / r + Math.PI : Math.PI;
    return { x: r + Math.cos(angle) * r, y: r + Math.sin(angle) * r };
  };

  return Array.from({ length: count }, (_, index) => ({
    ...pointAt(index * perimeter / count),
    size,
  }));
}
