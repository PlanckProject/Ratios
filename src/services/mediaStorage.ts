import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { NativeModules, Platform } from 'react-native';

import type { MediaKind, MediaSource, PickedMedia } from '../types/collage';
import { createId } from '../utils/collage';

const MEDIA_DIRECTORY = `${FileSystem.documentDirectory ?? ''}ratios-media/`;

const mediaLinks = NativeModules.RatiosMediaLinks as {
  link(uri: string, isVideo: boolean): Promise<Pick<MediaSource, 'width' | 'height' | 'durationMs'>>;
};

export async function clearLegacyAndroidPickerCache(): Promise<void> {
  if (Platform.OS !== 'android' || !FileSystem.cacheDirectory) {
    return;
  }
  // Projects made with the previous Android picker reference files in documentDirectory.
  // The picker also left a temporary copy in this separate Expo cache directory.
  const pickerCache = `${FileSystem.cacheDirectory}ImagePicker/`;
  if (!(await FileSystem.getInfoAsync(pickerCache)).exists) {
    return;
  }
  const bytes = await mediaDirectoryBytes(pickerCache);
  await FileSystem.deleteAsync(pickerCache, { idempotent: true });
  console.info(`Removed ${bytes} bytes of legacy Android media picker cache.`);
  if ((await FileSystem.getInfoAsync(MEDIA_DIRECTORY)).exists) {
    const projectMediaBytes = await mediaDirectoryBytes(MEDIA_DIRECTORY);
    console.info(`Legacy Android project media uses ${projectMediaBytes} bytes.`);
  }
}

async function mediaDirectoryBytes(directory: string): Promise<number> {
  const entries = await FileSystem.readDirectoryAsync(directory);
  const files = await Promise.all(entries.map((name) =>
    FileSystem.getInfoAsync(`${directory}${encodeURIComponent(name)}`),
  ));
  return files.reduce((total, file) =>
    total + (file.exists && !file.isDirectory ? file.size : 0), 0,
  );
}

export async function pickMediaSources(
  kind: MediaKind,
  slotCount?: number,
): Promise<PickedMedia[]> {
  const limit = slotCount ?? 200;
  const multiple = limit > 1;
  if (Platform.OS === 'android') {
    const result = await DocumentPicker.getDocumentAsync({
      type: kind === 'any' ? ['image/*', 'video/*'] : `${kind}/*`,
      multiple,
      copyToCacheDirectory: false,
    });
    if (result.canceled) {
      return [];
    }
    if (result.assets.length > limit) {
      throw new Error(`Select up to ${limit} files at a time.`);
    }
    const assets: PickedMedia[] = [];
    for (const asset of result.assets) {
      const isVideo = kind === 'video' || asset.mimeType?.startsWith('video/') === true;
      const metadata = await mediaLinks.link(asset.uri, isVideo);
      assets.push({
        source: {
          ...metadata,
          uri: asset.uri,
          fileName: asset.name,
          mimeType: asset.mimeType,
          role: 'user',
        },
        kind: isVideo ? 'video' : 'image',
      });
    }
    return assets;
  }

  const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
  const permission = currentPermission.granted
    ? currentPermission
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Allow photo library access to add images and videos to a collage.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    allowsEditing: false,
    allowsMultipleSelection: multiple,
    orderedSelection: multiple && slotCount !== undefined,
    selectionLimit: limit,
    mediaTypes: kind === 'any' ? ['images', 'videos'] : [kind === 'video' ? 'videos' : 'images'],
    quality: 1,
    videoMaxDuration: 120,
  });
  if (result.canceled) {
    return [];
  }
  const assets: PickedMedia[] = [];
  try {
    for (const asset of result.assets) {
      assets.push({
        source: await persistPickedAsset(asset),
        kind: asset.type === 'video' ? 'video' : 'image',
      });
    }
    return assets;
  } catch (error) {
    await Promise.allSettled(assets.map(({ source }) => deleteManagedMedia(source.uri)));
    throw error;
  }
}

function extensionFor(asset: ImagePicker.ImagePickerAsset): string {
  const fileExtension = asset.fileName?.match(/\.([a-z0-9]+)$/i)?.[1];
  if (fileExtension) {
    return fileExtension.toLowerCase();
  }
  const mimeExtension = asset.mimeType?.split('/')[1]?.split(';')[0];
  if (mimeExtension) {
    return mimeExtension.replace('quicktime', 'mov').replace('jpeg', 'jpg');
  }
  return asset.type === 'video' ? 'mp4' : 'jpg';
}

async function ensureMediaDirectory(): Promise<void> {
  if (!FileSystem.documentDirectory) {
    throw new Error('No persistent media directory is available.');
  }
  const info = await FileSystem.getInfoAsync(MEDIA_DIRECTORY);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(MEDIA_DIRECTORY, { intermediates: true });
  }
}

async function persistPickedAsset(asset: ImagePicker.ImagePickerAsset): Promise<MediaSource> {
  await ensureMediaDirectory();
  const targetUri = `${MEDIA_DIRECTORY}${createId('asset')}.${extensionFor(asset)}`;
  try {
    await FileSystem.copyAsync({ from: asset.uri, to: targetUri });
  } catch (error: unknown) {
    try {
      await FileSystem.deleteAsync(targetUri, { idempotent: true });
    } catch (cleanupError: unknown) {
      console.warn('Unable to remove an incomplete media copy', cleanupError);
    }
    throw error;
  }

  return {
    uri: targetUri,
    mediaLibraryId: asset.assetId ?? undefined,
    fileName: asset.fileName ?? undefined,
    mimeType: asset.mimeType ?? undefined,
    width: Number.isFinite(asset.width) && asset.width > 0 ? asset.width : undefined,
    height: Number.isFinite(asset.height) && asset.height > 0 ? asset.height : undefined,
    durationMs: typeof asset.duration === 'number' && Number.isFinite(asset.duration) && asset.duration >= 0
      ? asset.duration : undefined,
    role: 'user',
  };
}

export function isManagedMediaUri(uri: string | undefined): uri is string {
  return Boolean(uri && uri.startsWith(MEDIA_DIRECTORY));
}

export async function deleteManagedMedia(uri: string | undefined): Promise<void> {
  if (!isManagedMediaUri(uri)) {
    return;
  }
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists) {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}
