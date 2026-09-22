export interface HsvaColor {
  hue: number;
  saturation: number;
  value: number;
  alpha: number;
}

export function parseHexColor(color: string): HsvaColor | null {
  if (!/^#(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color)) {
    return null;
  }
  let hex = color.slice(1);
  if (hex.length <= 4) {
    hex = [...hex].map((character) => character + character).join('');
  }
  const red = parseInt(hex.slice(0, 2), 16) / 255;
  const green = parseInt(hex.slice(2, 4), 16) / 255;
  const blue = parseInt(hex.slice(4, 6), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const delta = maximum - Math.min(red, green, blue);
  const hue = delta === 0 ? 0
    : maximum === red ? ((green - blue) / delta) % 6
      : maximum === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return {
    hue: (hue * 60 + 360) % 360,
    saturation: maximum === 0 ? 0 : delta / maximum,
    value: maximum,
    alpha: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
  };
}

export function hsvaToHex(color: HsvaColor): string {
  const hue = ((color.hue % 360) + 360) % 360 / 60;
  const saturation = Math.min(Math.max(color.saturation, 0), 1);
  const value = Math.min(Math.max(color.value, 0), 1);
  const chroma = value * saturation;
  const secondary = chroma * (1 - Math.abs(hue % 2 - 1));
  const base = value - chroma;
  const channels = hue < 1 ? [chroma, secondary, 0]
    : hue < 2 ? [secondary, chroma, 0]
      : hue < 3 ? [0, chroma, secondary]
        : hue < 4 ? [0, secondary, chroma]
          : hue < 5 ? [secondary, 0, chroma] : [chroma, 0, secondary];
  const byte = (component: number) =>
    Math.round(Math.min(Math.max(component, 0), 1) * 255).toString(16).padStart(2, '0');
  return `#${channels.map((component) => byte(component + base)).join('')}${
    color.alpha < 1 ? byte(color.alpha) : ''
  }`.toUpperCase();
}
