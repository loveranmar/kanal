import { router, Stack } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/Text';

import { Card } from '@/components/Card';
import { ChannelRow } from '@/components/ChannelRow';
import { Icon } from '@/components/Icon';
import { Row, SectionTitle } from '@/components/Row';
import type { Item } from '@/lib/catalog';
import { clearRecents, setActive, useApp } from '@/lib/store';
import { C, GUTTER } from '@/lib/theme';

export default function LibraryScreen() {
  const { width } = useWindowDimensions();
  const catalog = useApp((s) => s.catalog);
  const favorites = useApp((s) => s.favorites);
  const recents = useApp((s) => s.recents);
  const playlists = useApp((s) => s.playlists);
  const activeId = useApp((s) => s.activeId);
  const progress = useApp((s) => s.progress);
  const lastEpisode = useApp((s) => s.lastEpisode);

  const favs = useMemo(() => favorites.map((id) => catalog.byId.get(id)).filter((t): t is Item => !!t), [favorites, catalog]);
  const favLive = favs.filter((i) => i.kind === 'live');
  const favVod = favs.filter((i) => i.kind !== 'live');
  const recent = useMemo(() => recents.map((r) => catalog.byId.get(r.id)).filter((t): t is Item => !!t && t.kind !== 'live'), [recents, catalog]);
  const pmap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of recent) {
      const sid = i.kind === 'series' ? lastEpisode[i.id] : i.streams[0]?.id;
      const p = sid ? progress[sid] : undefined;
      if (p) m[i.id] = p.t / p.d;
    }
    return m;
  }, [recent, progress, lastEpisode]);
  const cardW = Math.floor((width - GUTTER * 2 - 16) / 3);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: 60 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/playlists')} hitSlop={10} accessibilityLabel="Settings">
              <Icon name="gearshape" size={20} />
            </Pressable>
          ),
        }}
      />

      {recent.length ? <Row title="Continue watching" items={recent} variant="poster" progress={pmap} /> : null}

      {favLive.length ? (
        <View style={{ marginTop: 30 }}>
          <SectionTitle title="My channels" />
          {favLive.map((i) => (
            <ChannelRow key={i.id} item={i} />
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: 30 }}>
        <SectionTitle title="My list" />
        {favVod.length ? (
          <View style={styles.grid}>
            {favVod.map((t) => (
              <Card key={t.id} item={t} variant="poster" width={cardW} />
            ))}
          </View>
        ) : !favLive.length ? (
          <View style={styles.empty}>
            <Icon name="plus.circle" size={30} color={C.textDim} weight="regular" />
            <Text style={styles.emptyText}>
              Press and hold a channel, movie or series{'\n'}and choose “Add to My list”.
            </Text>
          </View>
        ) : null}
      </View>

      {recent.length ? (
        <Pressable onPress={clearRecents} style={styles.clear} hitSlop={8}>
          <Text style={styles.clearText}>Clear watch history</Text>
        </Pressable>
      ) : null}

      <View style={{ marginTop: 30 }}>
        <SectionTitle title="Playlists" onPress={() => router.push('/playlists')} />
        <View style={styles.list}>
          {playlists.map((p, i) => (
            <Pressable
              key={p.id}
              onPress={() => setActive(p.id)}
              style={({ pressed }) => [styles.item, i > 0 && styles.itemBorder, pressed && { opacity: 0.7 }]}>
              <View style={styles.itemIcon}>
                <Icon name="tv" size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={styles.itemSub}>{p.count != null ? `${p.count.toLocaleString()} titles` : 'Not loaded yet'}</Text>
              </View>
              {p.id === activeId ? <Icon name="checkmark" size={17} color={C.accent} weight="bold" /> : null}
            </Pressable>
          ))}
          <Pressable
            onPress={() => router.push('/playlists')}
            style={({ pressed }) => [styles.item, playlists.length > 0 && styles.itemBorder, pressed && { opacity: 0.7 }]}>
            <View style={[styles.itemIcon, { backgroundColor: C.accent }]}>
              <Icon name="plus" size={17} color="#fff" weight="bold" />
            </View>
            <Text style={styles.itemTitle}>Add playlist</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: GUTTER },
  empty: { marginHorizontal: GUTTER, borderRadius: 10, backgroundColor: C.surface, padding: 24, alignItems: 'center', gap: 10 },
  emptyText: { color: C.textDim, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  clear: { alignSelf: 'flex-start', marginLeft: GUTTER, marginTop: 16 },
  clearText: { color: C.textDim, fontSize: 14 },
  list: { marginHorizontal: GUTTER, borderRadius: 10, backgroundColor: C.surface, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 62 },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  itemIcon: { width: 34, height: 34, borderRadius: 8, backgroundColor: C.surfaceHi, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { color: C.text, fontSize: 17, fontWeight: '500' },
  itemSub: { color: C.textDim, fontSize: 13, marginTop: 2 },
});
