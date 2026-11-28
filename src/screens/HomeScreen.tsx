import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo, ProfileButton } from '@/components/Brand';
import { PillButton } from '@/components/Buttons';
import { HeroCarousel } from '@/components/Hero';
import { Icon } from '@/components/Icon';
import { Onboarding } from '@/components/Onboarding';
import { Row } from '@/components/Row';
import { homeRows, type HomeRow, type Item } from '@/lib/catalog';
import { refresh, selectActive, useApp } from '@/lib/store';
import { expiredMessage, isExpired } from '@/lib/xtream';
import { C, GUTTER } from '@/lib/theme';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const hasPlaylists = useApp((s) => s.playlists.length > 0);
  const catalog = useApp((s) => s.catalog);
  const recents = useApp((s) => s.recents);
  const favorites = useApp((s) => s.favorites);
  const progress = useApp((s) => s.progress);
  const lastEpisode = useApp((s) => s.lastEpisode);
  const [refreshing, setRefreshing] = useState(false);
  const account = useApp((s) => selectActive(s)?.account);

  const base = useMemo(() => homeRows(catalog), [catalog]);

  const { rows, progressMap } = useMemo(() => {
    const out: (HomeRow & { progress?: boolean })[] = [];
    const pmap: Record<string, number> = {};
    const recent = recents.map((r) => catalog.byId.get(r.id)).filter((t): t is Item => !!t);
    for (const i of recent) {
      const sid = i.kind === 'series' ? lastEpisode[i.id] : i.streams[0]?.id;
      const p = sid ? progress[sid] : undefined;
      if (p) pmap[i.id] = p.t / p.d;
    }
    const recentVod = recent.filter((i) => i.kind !== 'live');
    const recentLive = recent.filter((i) => i.kind === 'live');
    if (recentVod.length) out.push({ key: 'recent', title: 'Continue watching', items: recentVod, variant: 'poster', progress: true });
    if (recentLive.length) out.push({ key: 'recent-live', title: 'Recently watched channels', items: recentLive, variant: 'wide' });
    const favs = favorites.map((id) => catalog.byId.get(id)).filter((t): t is Item => !!t);
    const favVod = favs.filter((i) => i.kind !== 'live');
    const favLive = favs.filter((i) => i.kind === 'live');
    if (favLive.length) out.push({ key: 'fav-live', title: 'My channels', items: favLive, variant: 'wide' });
    if (favVod.length) out.push({ key: 'fav', title: 'My list', items: favVod, variant: 'poster' });
    const all: (HomeRow & { progress?: boolean })[] = [...out, ...base];
    return { rows: all, progressMap: pmap };
  }, [base, catalog, recents, favorites, progress, lastEpisode]);

  if (!hasPlaylists) return <Onboarding />;

  const header = (
    <View>
      {catalog.hero.length ? <HeroCarousel items={catalog.hero} /> : <View style={{ height: insets.top + 120 }} />}
      <View style={[styles.topBar, { top: insets.top + 2 }]} pointerEvents="box-none">
        <Logo />
        <View style={styles.profile}>
          <ProfileButton />
        </View>
      </View>
      {catalog.byId.size ? (
        <Pressable
          onPress={() => router.push('/categories')}
          style={({ pressed }) => [styles.picker, pressed && { backgroundColor: C.surfaceHi }]}>
          <Text style={styles.pickerText}>Choose a category</Text>
          <Icon name="chevron.down" size={18} weight="medium" />
        </Pressable>
      ) : null}
      {account && isExpired(account) ? (
        <Pressable onPress={() => router.push('/playlists')} style={styles.banner}>
          <Icon name="exclamationmark.circle.fill" size={20} color={C.accent} />
          <Text style={styles.bannerText}>{expiredMessage(account)}</Text>
          <Icon name="chevron.right" size={13} color={C.textDim} weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={catalog.byId.size ? rows : []}
        keyExtractor={(r) => r.key}
        contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={header}
        ListEmptyComponent={<StatusView />}
        renderItem={({ item }) => (
          <Row
            title={item.title}
            items={item.items}
            variant={item.variant}
            categoryId={item.categoryId}
            kind={item.items[0]?.kind}
            progress={item.progress ? progressMap : undefined}
          />
        )}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
        refreshControl={
          <RefreshControl
            tintColor={C.text}
            refreshing={refreshing}
            progressViewOffset={insets.top}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }
      />
    </View>
  );
}

function StatusView() {
  const status = useApp((s) => s.status);
  const active = useApp(selectActive);
  if (status.state === 'error') {
    return (
      <View style={styles.status}>
        <Icon name="wifi.exclamationmark" size={34} color={C.textDim} />
        <Text style={styles.statusTitle}>Couldn’t load {active?.name ?? 'playlist'}</Text>
        <Text style={styles.statusText}>{status.message}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
          <PillButton label="Try again" onPress={refresh} style={{ paddingHorizontal: 26 }} />
          <PillButton label="Playlists" onPress={() => router.push('/playlists')} style={{ paddingHorizontal: 26 }} />
        </View>
      </View>
    );
  }
  if (status.state === 'ready') {
    return (
      <View style={styles.status}>
        <Text style={styles.statusTitle}>This playlist is empty</Text>
      </View>
    );
  }
  const pct = status.state === 'loading' && status.progress != null ? Math.round(status.progress * 100) : null;
  return (
    <View style={styles.status}>
      <ActivityIndicator color={C.text} size="large" />
      <Text style={styles.statusText}>
        {status.state === 'loading' ? status.label : 'Loading…'}
        {pct != null && pct < 100 ? ` ${pct}%` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  topBar: { position: 'absolute', left: 0, right: 0, height: 52, alignItems: 'center', justifyContent: 'center' },
  profile: { position: 'absolute', right: GUTTER, top: 4 },
  picker: {
    marginHorizontal: GUTTER,
    marginTop: 26,
    height: 50,
    borderRadius: 8,
    backgroundColor: C.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 24,
    paddingRight: 26,
  },
  pickerText: { color: C.text, fontSize: 17, fontWeight: '500' },
  banner: {
    marginHorizontal: GUTTER,
    marginTop: 12,
    borderRadius: 8,
    backgroundColor: C.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  bannerText: { flex: 1, color: C.text, fontSize: 14, lineHeight: 20 },
  status: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 },
  statusTitle: { color: C.text, fontSize: 20, fontWeight: '600', marginTop: 16, textAlign: 'center' },
  statusText: { color: C.textDim, fontSize: 15, marginTop: 14, textAlign: 'center', lineHeight: 21 },
});
