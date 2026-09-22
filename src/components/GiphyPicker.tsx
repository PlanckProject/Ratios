import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius } from '../constants/theme';
import { gifFromGiphyMedia, giphySdkKey, type GiphyGif } from '../services/giphy';
import { RenderErrorBoundary } from './RenderErrorBoundary';

type GiphyModule = typeof import('@giphy/react-native-sdk');
let configuredKey: string | null = null;

export function GiphyPicker({ onSelect }: { onSelect: (gif: GiphyGif) => boolean }): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sdk, setSdk] = useState<GiphyModule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const apiKey = giphySdkKey(Platform.OS);
  const supported = Platform.OS === 'android' || Platform.OS === 'ios';
  const retry = () => setRevision((value) => value + 1);

  useEffect(() => {
    if (!supported) {
      setError('The GIPHY SDK is available in the Android and iOS apps.');
      return;
    }
    if (!apiKey) {
      setError(`Set EXPO_PUBLIC_GIPHY_${Platform.OS === 'android' ? 'ANDROID' : 'IOS'}_SDK_KEY to a GIPHY SDK key and reload the app.`);
      return;
    }
    setError(null);
    try {
      const module: GiphyModule = require('@giphy/react-native-sdk');
      if (configuredKey !== apiKey) {
        module.GiphySDK.configure({ apiKey, videoCacheMaxBytes: 0 });
        configuredKey = apiKey;
      }
      setSdk(module);
    } catch (failure: unknown) {
      console.warn('Unable to initialize GIPHY SDK', failure);
      setSdk(null);
      setError('The GIPHY SDK could not start. Install the declared dependencies and rebuild the native app; Expo Go is not supported.');
    }
  }, [apiKey, revision, supported]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(query), query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <View style={styles.picker}>
      <View style={styles.search}>
        <Ionicons color={colors.textMuted} name="search-outline" size={20} />
        <TextInput
          accessibilityLabel="Search GIPHY GIFs"
          autoCorrect={false}
          editable={Boolean(sdk) && !error}
          maxLength={200}
          onChangeText={setQuery}
          onSubmitEditing={() => { setSearchQuery(query); retry(); }}
          placeholder="Search GIPHY"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          style={styles.input}
          value={query}
        />
        {query ? (
          <Pressable accessibilityLabel="Clear GIF search" hitSlop={10} onPress={() => setQuery('')}>
            <Ionicons color={colors.textMuted} name="close-circle" size={20} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.heading}>
        <Text style={styles.label}>{searchQuery.trim() ? 'Search results' : 'Trending GIFs'}</Text>
        <Text style={styles.credit}>Powered by GIPHY</Text>
      </View>
      {error ? (
        <View style={styles.empty}>
          <Text style={styles.message}>{error}</Text>
          {supported && apiKey ? (
            <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : sdk ? (
        <RenderErrorBoundary key={`${searchQuery}:${revision}`} kind="GIPHY">
          <GiphyResults onRetry={retry} onSelect={onSelect} query={searchQuery} sdk={sdk} />
        </RenderErrorBoundary>
      ) : <ActivityIndicator color={colors.accent} style={styles.loading} />}
      <Text style={styles.message}>GIFs stream from GIPHY and loop during Preview and video export.</Text>
    </View>
  );
}

function GiphyResults({
  onRetry,
  onSelect,
  query,
  sdk,
}: {
  onRetry: () => void;
  onSelect: (gif: GiphyGif) => boolean;
  query: string;
  sdk: GiphyModule;
}): React.JSX.Element {
  const [resultCount, setResultCount] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const active = useRef(true);
  const selected = useRef(false);
  const content = useMemo(() => query.trim()
    ? sdk.GiphyContent.search({ searchQuery: query, mediaType: sdk.GiphyMediaType.Gif, rating: sdk.GiphyRating.G })
    : sdk.GiphyContent.trendingGifs({ rating: sdk.GiphyRating.G }), [query, sdk]);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (resultCount !== null) {
      return;
    }
    const timer = setTimeout(() => {
      if (active.current) {
        setTimedOut(true);
      }
    }, 15000);
    return () => clearTimeout(timer);
  }, [resultCount]);

  return (
    <View style={styles.results}>
      <sdk.GiphyGridView
        cellPadding={6}
        content={content}
        onContentUpdate={(event) => {
          if (active.current) {
            const count = event.nativeEvent.resultCount;
            setResultCount((previous) => Math.max(previous ?? 0, count));
            setTimedOut(false);
          }
        }}
        onMediaSelect={(event) => {
          if (!active.current || selected.current) {
            return;
          }
          let gif: GiphyGif;
          try {
            gif = gifFromGiphyMedia(event.nativeEvent.media);
          } catch (failure: unknown) {
            console.warn('Unable to add GIPHY selection', failure);
            setSelectionError(failure instanceof Error ? failure.message : 'This GIF could not be added.');
            return;
          }
          setSelectionError(null);
          selected.current = true;
          if (!onSelect(gif)) {
            selected.current = false;
          }
        }}
        renditionType={sdk.GiphyRendition.FixedWidth}
        spanCount={2}
        style={styles.nativeGrid}
        theme={sdk.GiphyThemePreset.Dark}
      />
      {resultCount === null && !timedOut ? (
        <View pointerEvents="none" style={styles.status}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}
      {timedOut || resultCount === 0 ? (
        <View style={styles.status}>
          <Text style={styles.message}>
            {timedOut ? 'GIPHY did not respond. Check your connection and SDK key, then retry.'
              : 'No GIFs found. Try another search or check your connection and SDK key.'}
          </Text>
          <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {selectionError ? <Text accessibilityRole="alert" style={styles.message}>{selectionError}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { flex: 1, minHeight: 0 },
  search: {
    alignItems: 'center',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  input: { color: colors.text, flex: 1, fontSize: 14, minHeight: 48 },
  heading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginVertical: 16 },
  label: { color: colors.text, fontSize: 13, fontWeight: '700' },
  credit: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  loading: { flex: 1 },
  results: { flex: 1, minHeight: 0 },
  nativeGrid: { flex: 1 },
  status: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 16 },
  message: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginVertical: 12 },
  empty: { alignItems: 'center', paddingVertical: 12 },
  retry: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: colors.accentInk, fontSize: 12, fontWeight: '700' },
});
