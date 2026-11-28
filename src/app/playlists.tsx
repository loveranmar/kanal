import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { fontFor, Text } from '@/components/Text';

import { Icon } from '@/components/Icon';
import {
  addPlaylist,
  DEMO_PLAYLISTS,
  refresh,
  removePlaylist,
  setActive,
  setShowAdult,
  useApp,
  type Playlist,
} from '@/lib/store';
import { C, GUTTER } from '@/lib/theme';

function accountLine(p: Playlist) {
  const a = p.account!;
  const parts: string[] = [];
  if (a.trial) parts.push('Trial');
  if (a.expires) parts.push(`expires ${new Date(a.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`);
  if (a.maxConnections) parts.push(`${a.maxConnections} ${a.maxConnections === 1 ? 'screen' : 'screens'} at a time`);
  return parts.join(' · ');
}

function ago(ts?: number) {
  if (!ts) return 'never';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export default function Playlists() {
  const playlists = useApp((s) => s.playlists);
  const activeId = useApp((s) => s.activeId);
  const status = useApp((s) => s.status);
  const showAdult = useApp((s) => s.showAdult);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async (n: string, u: string) => {
    setError(null);
    try {
      await addPlaylist(n, u);
      setName('');
      setUrl('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const manage = (p: Playlist) => {
    const isActive = p.id === activeId;
    const options = [isActive ? 'Refresh now' : 'Use this playlist', 'Delete', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: p.name, message: p.url, options, destructiveButtonIndex: 1, cancelButtonIndex: 2, userInterfaceStyle: 'dark' },
      (i) => {
        if (i === 0 && isActive) refresh();
        else if (i === 0) setActive(p.id);
        if (i === 1) removePlaylist(p.id);
      },
    );
  };

  const loading = status.state === 'loading';

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 60 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={styles.done}>Done</Text>
            </Pressable>
          ),
        }}
      />

      {playlists.length ? (
        <>
          <Text style={styles.label}>YOUR PLAYLISTS</Text>
          <View style={styles.group}>
            {playlists.map((p, i) => {
              const isActive = p.id === activeId;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setActive(p.id)}
                  onLongPress={() => manage(p)}
                  style={({ pressed }) => [styles.item, i > 0 && styles.border, pressed && { opacity: 0.7 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.itemSub} numberOfLines={1}>
                      {isActive && loading
                        ? 'Updating…'
                        : [
                            p.count != null ? `${p.count.toLocaleString()} titles` : null,
                            `updated ${ago(p.updatedAt)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                    </Text>
                    {p.account ? <Text style={styles.itemSub}>{accountLine(p)}</Text> : null}
                  </View>
                  {isActive && loading ? <ActivityIndicator color={C.textDim} /> : null}
                  {isActive && !loading ? <Icon name="checkmark" size={17} color={C.accent} weight="bold" /> : null}
                  <Pressable onPress={() => manage(p)} hitSlop={10} style={styles.more}>
                    <Icon name="ellipsis.circle" size={22} color={C.textDim} weight="regular" />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <Text style={styles.label}>ADD M3U PLAYLIST</Text>
      <View style={styles.group}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name (optional)"
          placeholderTextColor={C.textDim}
          style={styles.input}
          keyboardAppearance="dark"
        />
        <View style={styles.border} />
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://…/playlist.m3u"
          placeholderTextColor={C.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={styles.input}
          keyboardAppearance="dark"
          returnKeyType="done"
          onSubmitEditing={() => url && add(name, url)}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        disabled={!url}
        onPress={() => add(name, url)}
        style={({ pressed }) => [styles.cta, !url && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
        <Text style={styles.ctaText}>Add playlist</Text>
      </Pressable>
      <Text style={styles.foot}>
        Works with any M3U / M3U8 link, including Xtream “get.php” links from your provider.
      </Text>

      <Text style={styles.label}>CONTENT</Text>
      <View style={styles.group}>
        <View style={styles.item}>
          <Text style={[styles.itemTitle, { flex: 1 }]}>Show adult categories</Text>
          <Switch value={showAdult} onValueChange={setShowAdult} trackColor={{ true: C.accent }} />
        </View>
      </View>

      <Text style={styles.label}>FREE PUBLIC CHANNELS</Text>
      <View style={styles.group}>
        {DEMO_PLAYLISTS.map((d, i) => (
          <Pressable
            key={d.url}
            onPress={() => add(d.name, d.url)}
            style={({ pressed }) => [styles.item, i > 0 && styles.border, pressed && { opacity: 0.7 }]}>
            <Text style={[styles.itemTitle, { flex: 1 }]}>{d.name}</Text>
            <Icon name="plus.circle.fill" size={22} color={C.accent} weight="regular" />
          </Pressable>
        ))}
      </View>
      <Text style={styles.foot}>Community lists from iptv-org. Some channels may be offline.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  done: { color: C.text, fontSize: 17, fontWeight: '600' },
  label: { color: C.textDim, fontSize: 13, marginTop: 28, marginBottom: 8, marginHorizontal: GUTTER + 16 },
  group: { marginHorizontal: GUTTER, borderRadius: 12, backgroundColor: C.surface, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 60, paddingVertical: 10 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  itemTitle: { color: C.text, fontSize: 17 },
  itemSub: { color: C.textDim, fontSize: 13, marginTop: 3 },
  more: { marginLeft: 4 },
  input: { color: C.text, fontFamily: fontFor('400'), fontSize: 17, height: 52, paddingHorizontal: 16 },
  error: { color: C.danger, fontSize: 14, marginTop: 10, marginHorizontal: GUTTER + 16 },
  cta: {
    marginHorizontal: GUTTER,
    marginTop: 14,
    height: 50,
    borderRadius: 25,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  foot: { color: C.textDim, fontSize: 13, marginTop: 10, marginHorizontal: GUTTER + 16, lineHeight: 18 },
});
