import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/Text';

import { Card } from '@/components/Card';
import { Chips, type Chip } from '@/components/Chips';
import type { Item, Kind } from '@/lib/catalog';
import { useApp } from '@/lib/store';
import { C, GUTTER } from '@/lib/theme';

const ALL = '__all';
const GAP = 8;

/** Movies or Series: pinned category chips and a poster grid. */
export default function BrowseScreen() {
  const params = useLocalSearchParams<{ kind: Kind; c?: string }>();
  const kind: Kind = params.kind === 'series' ? 'series' : 'movie';
  const catalog = useApp((s) => s.catalog);
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<string | null>(null);

  const chips = useMemo<Chip[]>(
    () => [{ id: ALL, label: kind === 'movie' ? 'New movies' : 'New series' }, ...catalog.categories[kind].map((c) => ({ id: c.id, label: c.name }))],
    [catalog, kind],
  );
  const selected = picked ?? (params.c && catalog.categoryById.has(params.c) ? params.c : ALL);
  const items = useMemo<Item[]>(
    () => (selected === ALL ? catalog.newest[kind].slice(0, 300) : (catalog.categoryById.get(selected)?.items ?? [])),
    [selected, catalog, kind],
  );

  const cols = width > 600 ? 5 : 3;
  const cardW = Math.floor((width - GUTTER * 2 - GAP * (cols - 1)) / cols);

  return (
    <FlatList
      key={cols}
      data={items}
      numColumns={cols}
      keyExtractor={(i) => i.id}
      contentInsetAdjustmentBehavior="automatic"
      stickyHeaderIndices={[0]}
      ListHeaderComponent={
        <View style={{ backgroundColor: C.bg }}>
          <Stack.Screen options={{ title: kind === 'movie' ? 'Movies' : 'Series' }} />
          <Chips chips={chips} selected={selected} onSelect={setPicked} />
        </View>
      }
      columnWrapperStyle={{ gap: GAP, paddingHorizontal: GUTTER }}
      ItemSeparatorComponent={() => <View style={{ height: GAP }} />}
      renderItem={({ item }) => <Card item={item} variant="poster" width={cardW} />}
      initialNumToRender={15}
      maxToRenderPerBatch={15}
      windowSize={7}
      ListEmptyComponent={<Text style={styles.empty}>Nothing here yet</Text>}
      contentContainerStyle={{ paddingBottom: 40 }}
    />
  );
}

const styles = StyleSheet.create({
  empty: { color: C.textDim, fontSize: 16, textAlign: 'center', paddingTop: 80 },
});
