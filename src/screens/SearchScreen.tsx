import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { ChannelRow } from '@/components/ChannelRow';
import { Icon } from '@/components/Icon';
import { activate, openBrowse } from '@/lib/actions';
import type { Item, Kind } from '@/lib/catalog';
import { useApp } from '@/lib/store';
import { C, GUTTER } from '@/lib/theme';

const LIMIT = 40;

function find(list: Item[], q: string) {
  const starts: Item[] = [];
  const contains: Item[] = [];
  for (const i of list) {
    const at = i.search.indexOf(q);
    if (at === 0) starts.push(i);
    else if (at > 0 && contains.length < LIMIT) contains.push(i);
    if (starts.length >= LIMIT) break;
  }
  return [...starts, ...contains].slice(0, LIMIT);
}

export default function SearchScreen() {
  const catalog = useApp((s) => s.catalog);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());

  const live = useMemo(() => catalog.categories.live.filter((c) => !c.adult).flatMap((c) => c.items), [catalog]);

  const sections = useMemo(() => {
    if (q.length < 2) return [];
    return [
      { title: 'Channels', kind: 'live' as Kind, data: find(live, q) },
      { title: 'Movies', kind: 'movie' as Kind, data: find(catalog.newest.movie, q) },
      { title: 'Series', kind: 'series' as Kind, data: find(catalog.newest.series, q) },
    ].filter((s) => s.data.length);
  }, [q, live, catalog]);

  const counts = {
    live: live.length,
    movie: catalog.newest.movie.length,
    series: catalog.newest.series.length,
  };

  return (
    <SectionList
      sections={sections}
      keyExtractor={(i) => i.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <>
          <Stack.Screen
            options={{
              headerSearchBarOptions: {
                placeholder: 'Channels, movies and series',
                onChangeText: (e) => setQuery(e.nativeEvent.text),
                autoCapitalize: 'none',
                hideWhenScrolling: false,
              },
            }}
          />
          {q.length < 2 ? (
            <View style={styles.tiles}>
              <Tile title="Live TV" count={counts.live} icon="dot.radiowaves.left.and.right" onPress={() => openBrowse('live')} />
              <Tile title="Movies" count={counts.movie} icon="film" onPress={() => openBrowse('movie')} />
              <Tile title="Series" count={counts.series} icon="play.rectangle.on.rectangle" onPress={() => openBrowse('series')} />
            </View>
          ) : null}
        </>
      }
      renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
      renderItem={({ item }) => (item.kind === 'live' ? <ChannelRow item={item} /> : <ResultRow item={item} />)}
      ListEmptyComponent={
        q.length >= 2 ? (
          <View style={styles.empty}>
            <Icon name="magnifyingglass" size={30} color={C.textDim} />
            <Text style={styles.emptyText}>No results for “{query.trim()}”</Text>
          </View>
        ) : undefined
      }
      contentContainerStyle={{ paddingBottom: 40 }}
    />
  );
}

function Tile({
  title,
  count,
  icon,
  onPress,
}: {
  title: string;
  count: number;
  icon: React.ComponentProps<typeof Icon>['name'];
  onPress: () => void;
}) {
  if (!count) return null;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
      <View style={styles.tileIcon}>
        <Icon name={icon} size={20} color={C.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.tileCount}>{count.toLocaleString()}</Text>
      </View>
      <Icon name="chevron.right" size={15} color={C.textDim} weight="bold" />
    </Pressable>
  );
}

function ResultRow({ item }: { item: Item }) {
  return (
    <Pressable onPress={() => activate(item)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: C.surface }]}>
      <View style={styles.poster}>
        {item.image ? <Image source={item.image} contentFit="cover" style={StyleSheet.absoluteFill} recyclingKey={item.id} cachePolicy="memory-disk" /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={2}>
          {item.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[item.kind === 'movie' ? 'Movie' : 'Series', item.year, item.rating ? `★ ${item.rating.toFixed(1)}` : null]
            .filter(Boolean)
            .join(' • ')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { paddingHorizontal: GUTTER, gap: 10, marginTop: 8 },
  tile: {
    height: 72,
    borderRadius: 12,
    backgroundColor: C.surface,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
  },
  tileIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: C.surfaceHi, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  tileCount: { color: C.textDim, fontSize: 13, marginTop: 2 },
  section: { color: C.text, fontSize: 20, fontWeight: '600', paddingHorizontal: GUTTER, marginTop: 22, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GUTTER, paddingVertical: 7 },
  poster: { width: 50, height: 75, borderRadius: 5, overflow: 'hidden', backgroundColor: C.surface },
  title: { color: C.text, fontSize: 16, fontWeight: '600' },
  meta: { color: C.textDim, fontSize: 13, marginTop: 4 },
  empty: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: C.textDim, fontSize: 16 },
});
