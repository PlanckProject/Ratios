import type { LayerShadow, ShapeLayer } from '../types/collage';

export function shapeContentEqual(before: ShapeLayer, after: ShapeLayer): boolean {
  return before.shape === after.shape &&
    before.svg === after.svg &&
    before.fill === after.fill &&
    before.stroke === after.stroke &&
    before.strokeWidth === after.strokeWidth &&
    before.strokeStyle === after.strokeStyle &&
    before.strokeOpacity === after.strokeOpacity &&
    before.shadow === after.shadow;
}

export function shapeStyleOutsets(
  strokeWidth: number,
  shadow?: LayerShadow,
): { x: number; y: number } {
  const border = strokeWidth / 2;
  return {
    x: border + (shadow && shadow.opacity > 0 ? Math.abs(shadow.offsetX) + shadow.radius * 2 : 0),
    y: border + (shadow && shadow.opacity > 0 ? Math.abs(shadow.offsetY) + shadow.radius * 2 : 0),
  };
}
