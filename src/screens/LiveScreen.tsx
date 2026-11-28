import { Stack, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { ChannelRow } from '@/components/ChannelRow';
import { Chips, type Chip } from '@/components/Chips';
import { Icon } from '@/components/Icon';
import type { Item } from '@/lib/catalog';
import { setLiveCategory, useApp } from '@/lib/store';
import { C } from '@/lib/theme';

const FAVS = '__favs';

/** Live TV: pinned category chips and a fast channel list. */
export default function LiveScreen() {
  const params = useLocalSearchParams<{ c?: string }>();
  const catalog = useApp((s) => s.catalog);
  const favorites = useApp((s) => s.favorites);
  const remembered = useApp((s) => s.liveCategory);
  // a chip tap wins until a new category arrives via the route (e.g. a Home row's "see all")
  const [picked, setPicked] = useState<{ param?: string; id: string } | null>(null);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());

  const favChannels = useMemo(
    () => favorites.map((id) => catalog.byId.get(id)).filter((i): i is Item => !!i && i.kind === 'live'),
    [favorites, catalog],
  );

  const chips = useMemo<Chip[]>(() => {
    const list = catalog.categories.live.map((c) => ({ id: c.id, label: c.name }));
    return favChannels.length ? [{ id: FAVS, label: '★ My channels' }, ...list] : list;
  }, [catalog, favChannels.length]);

  const fromParam = params.c && catalog.categoryById.has(params.c) ? params.c : null;
  const selected =
    (picked && picked.param === params.c ? picked.id : null) ?? fromParam ?? (remembered && (remembered === FAVS || catalog.categoryById.has(remembered)) ? remembered : null) ?? chips[0]?.id ?? null;

  const items = useMemo<Item[]>(() => {
    if (q) {
      const out: Item[] = [];
      for (const c of catalog.categories.live) {
        for (const i of c.items) if (i.search.includes(q)) out.push(i);
        if (out.length > 300) break;
      }
      return out;
    }
    if (selected === FAVS) return favChannels;
    return selected ? (catalog.categoryById.get(selected)?.items ?? []) : [];
  }, [q, selected, catalog, favChannels]);

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      stickyHeaderIndices={q ? undefined : [0]}
      ListHeaderComponent={
        <>
          <Stack.Screen
            options={{
              headerSearchBarOptions: {
                placeholder: 'Find a channel',
                onChangeText: (e) => setQuery(e.nativeEvent.text),
                autoCapitalize: 'none',
                hideWhenScrolling: true,
              },
            }}
          />
          {q ? (
            <Text style={styles.resultLabel}>{items.length ? `${items.length} channels` : ''}</Text>
          ) : (
            <View style={styles.chipBar}>
              <Chips
                chips={chips}
                selected={selected}
                onSelect={(id) => {
                  setPicked({ param: params.c, id });
                  setLiveCategory(id);
                }}
              />
            </View>
          )}
        </>
      }
      renderItem={({ item }) => <ChannelRow item={item} />}
      initialNumToRender={14}
      maxToRenderPerBatch={14}
      windowSize={9}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Icon name="tv" size={32} color={C.textDim} />
          <Text style={styles.emptyText}>{q ? `No channels match “${query.trim()}”` : 'No channels here yet'}</Text>
        </View>
      }
      contentContainerStyle={{ paddingBottom: 40 }}
    />
  );
}

const styles = StyleSheet.create({
  chipBar: { backgroundColor: C.bg },
  resultLabel: { color: C.textDim, fontSize: 13, paddingHorizontal: 16, paddingVertical: 8 },
  empty: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: C.textDim, fontSize: 16 },
});
