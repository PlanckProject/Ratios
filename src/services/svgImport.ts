import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import { MAX_SVG_LENGTH, validateSvg } from '../utils/svg';

export async function importSvg(): Promise<{
  xml: string;
  width: number;
  height: number;
  name: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['image/svg+xml', 'application/xml', 'text/xml'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) {
    return null;
  }
  const asset = result.assets[0];
  if (!asset) {
    throw new Error('The selected SVG could not be read.');
  }
  const info = await FileSystem.getInfoAsync(asset.uri);
  if (!info.exists || info.isDirectory || info.size > MAX_SVG_LENGTH) {
    throw new Error('Choose an SVG file smaller than 64 KB.');
  }
  const xml = await FileSystem.readAsStringAsync(asset.uri);
  return { ...validateSvg(xml), name: asset.name };
}
