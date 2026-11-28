import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { fontFor, Text } from '@/components/Text';

import { Icon } from '@/components/Icon';
import { openBrowse } from '@/lib/actions';
import type { Category, Kind } from '@/lib/catalog';
import { useApp } from '@/lib/store';
import { C } from '@/lib/theme';

const KIND_ICON = { live: 'dot.radiowaves.left.and.right', movie: 'film', series: 'play.rectangle.on.rectangle' } as const;
const KIND_LABEL = { live: 'Live TV', movie: 'Movies', series: 'Series' } as const;

/** "Choose a category" sheet: the three main sections, then every category with a filter. */
export default function CategoriesSheet() {
  const catalog = useApp((s) => s.catalog);
  const [filter, setFilter] = useState('');

  const go = (kind: Kind, id?: string) => {
    router.back();
    openBrowse(kind, id);
  };

  const all = useMemo<Category[]>(() => {
    const f = filter.trim().toLowerCase();
    const list = [...catalog.categories.movie, ...catalog.categories.series, ...catalog.categories.live];
    const sorted = list.map((c, i) => [c, i] as const).sort((a, b) => Number(b[0].preferred) - Number(a[0].preferred) || a[1] - b[1]).map(([c]) => c);
    return f ? sorted.filter((c) => c.name.toLowerCase().includes(f)) : sorted;
  }, [catalog, filter]);

  const kinds = (['live', 'movie', 'series'] as Kind[]).filter((k) => catalog.categories[k].length);

  return (
    <FlatList
      data={all}
      keyExtractor={(c) => c.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: 40 }}
      ListHeaderComponent={
        <View>
          <Text style={styles.heading}>Choose a category</Text>
          <View style={styles.mainGroup}>
            {kinds.map((k, i) => (
              <Pressable
                key={k}
                onPress={() => go(k)}
                style={({ pressed }) => [styles.main, i > 0 && styles.border, pressed && { backgroundColor: C.surfaceHi }]}>
                <View style={styles.mainIcon}>
                  <Icon name={KIND_ICON[k]} size={18} />
                </View>
                <Text style={styles.mainText}>{KIND_LABEL[k]}</Text>
                <Icon name="chevron.right" size={13} color={C.textDim} weight="bold" />
              </Pressable>
            ))}
          </View>
          <View style={styles.search}>
            <Icon name="magnifyingglass" size={15} color={C.textDim} />
            <TextInput
              value={filter}
              onChangeText={setFilter}
              placeholder="Filter categories"
              placeholderTextColor={C.textDim}
              style={styles.input}
              keyboardAppearance="dark"
              autoCorrect={false}
            />
          </View>
        </View>
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => go(item.kind, item.id)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: C.surface }]}>
          <Icon name={KIND_ICON[item.kind]} size={14} color={C.textDim} weight="medium" />
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.count}>{item.items.length}</Text>
        </Pressable>
      )}
      ItemSeparatorComponent={() => <View style={styles.sep} />}
    />
  );
}

const styles = StyleSheet.create({
  heading: { color: C.text, fontSize: 22, fontWeight: '700', paddingHorizontal: 20, paddingTop: 28, paddingBottom: 14 },
  mainGroup: { marginHorizontal: 16, borderRadius: 12, backgroundColor: C.surface, overflow: 'hidden' },
  main: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 58, paddingHorizontal: 16 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  mainIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: C.surfaceHi, alignItems: 'center', justifyContent: 'center' },
  mainText: { color: C.text, fontSize: 17, fontWeight: '600', flex: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 22,
    marginBottom: 8,
    height: 40,
    borderRadius: 10,
    backgroundColor: C.surface,
    paddingHorizontal: 12,
  },
  input: { flex: 1, color: C.text, fontFamily: fontFor('400'), fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, height: 50, gap: 12 },
  name: { color: C.text, fontSize: 16, flex: 1 },
  count: { color: C.textDim, fontSize: 14 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.hairline, marginLeft: 46 },
});
