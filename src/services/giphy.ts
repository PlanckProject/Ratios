export interface GiphyGif {
  id: string;
  title: string;
  videoUrl: string;
  pageUrl: string;
  width: number;
  height: number;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function providerUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096 || /[\u0000-\u0020\u007f\\]/.test(value)) {
    return null;
  }
  const match = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*(?:giphy\.com|giphyusercontent\.com))(?::443)?(?=\/|[?#]|$)/i.exec(value);
  const host = match?.[1];
  if (!match || !host) {
    return null;
  }
  const suffix = value.slice(match[0].length);
  return `https://${host.toLowerCase()}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}

function dimension(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value))) {
    return null;
  }
  const result = Number(value);
  return Number.isFinite(result) && result > 0 && result <= 10000 ? result : null;
}

export function gifFromGiphyMedia(value: unknown): GiphyGif {
  const media = record(value);
  const gif = record(media?.data);
  const images = record(gif?.images);
  if (!media || !gif || !images || media.isVideo || media.isDynamic ||
    typeof media.id !== 'string' || media.id !== gif.id || !/^[a-z0-9_-]{1,128}$/i.test(media.id)) {
    throw new Error('GIPHY returned unsupported media. Choose a GIF rather than a Clip or animated text.');
  }
  const rendition = [images.fixed_width, images.downsized_small, images.original]
    .map(record)
    .find((candidate) => candidate && providerUrl(candidate.mp4) &&
      dimension(candidate.width) !== null && dimension(candidate.height) !== null);
  const videoUrl = providerUrl(rendition?.mp4);
  const pageUrl = providerUrl(gif.url);
  const width = dimension(rendition?.width);
  const height = dimension(rendition?.height);
  if (!videoUrl || !pageUrl || width === null || height === null) {
    throw new Error('This GIF has no compatible video rendition for collage export. Choose another GIF.');
  }
  return {
    id: media.id,
    title: typeof gif.title === 'string' && gif.title.trim() ? gif.title.slice(0, 160) : 'GIPHY GIF',
    videoUrl,
    pageUrl: pageUrl.split(/[?#]/)[0] ?? pageUrl,
    width,
    height,
  };
}

export function giphySdkKey(platform: string): string {
  if (platform === 'android') {
    return process.env.EXPO_PUBLIC_GIPHY_ANDROID_SDK_KEY?.trim() ?? '';
  }
  if (platform === 'ios') {
    return process.env.EXPO_PUBLIC_GIPHY_IOS_SDK_KEY?.trim() ?? '';
  }
  return '';
}
