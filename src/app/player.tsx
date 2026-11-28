import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useVideoPlayer, VideoAirPlayButton, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PillButton } from '@/components/Buttons';
import { ChannelRow } from '@/components/ChannelRow';
import { EnginePlayer, type EngineEvent } from '@/components/EnginePlayer';
import { Icon } from '@/components/Icon';
import { metaLine, needsExternalPlayer, type Episode, type Item } from '@/lib/catalog';
import { activeCreds, getState, markWatched, saveProgress, selectActive, toggleFavorite, useApp } from '@/lib/store';
import { classifyError, EXTERNAL_PLAYERS, openExternal, streamCandidates, type FailKind } from '@/lib/stream';
import { C, GUTTER } from '@/lib/theme';
import { fetchDetails } from '@/lib/xtream';

const ATTEMPT_TIMEOUT_MS = 15_000;

/** Resume position (kept outside the component: players are mutable native objects). */
function seekTo(player: VideoPlayer, t: number) {
  player.currentTime = t;
}
/** How often to re-ask a busy/refusing provider before moving to the next source. */
const RETRIES: Partial<Record<FailKind, number>> = { busy: 3, refused: 1 };
const RETRY_DELAY: Partial<Record<FailKind, number>> = { busy: 3000, refused: 2500 };

type Attempt = { key: string; index: number; retry: number; nonce: number; waiting: string | null; error: { kind: FailKind; message: string } | null };

export default function Player() {
  const params = useLocalSearchParams<{ id: string; ep?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const catalog = useApp((s) => s.catalog);
  const favorites = useApp((s) => s.favorites);
  const maxConnections = useApp((s) => selectActive(s)?.account?.maxConnections);

  const [target, setTarget] = useState<{ itemId: string; epId?: string }>({ itemId: params.id, epId: params.ep });
  const item = catalog.byId.get(target.itemId);

  // series episodes: known for M3U, fetched (and cached) for Xtream
  const [fetchedEps, setFetchedEps] = useState<Episode[] | null>(null);
  useEffect(() => {
    const creds = activeCreds();
    if (!item || item.kind !== 'series' || item.episodes || !item.remoteId || !creds) return;
    let alive = true;
    fetchDetails(creds, 'series', item.remoteId)
      .then((d) => alive && setFetchedEps(d.episodes ?? []))
      .catch(() => alive && setFetchedEps([]));
    return () => {
      alive = false;
    };
  }, [item]);
  const episodes = useMemo(() => item?.episodes ?? fetchedEps ?? [], [item, fetchedEps]);
  const episode = episodes.find((e) => e.id === target.epId);

  const streams = useMemo(() => (item?.kind === 'series' ? (episode ? [episode.stream] : []) : (item?.streams ?? [])), [item, episode]);
  const candidates = useMemo(
    () =>
      item
        ? streams.flatMap((s) =>
            streamCandidates(s, item.kind, { title: episode?.title ?? item.name, artwork: episode?.image ?? item.image }).map((src) => ({
              src,
              label: s.label,
              streamId: s.id,
            })),
          )
        : [],
    [streams, item, episode],
  );

  // MKV/AVI etc. go through the in-app compatibility engine instead of AVPlayer
  const useEngine = !!streams[0] && item?.kind !== 'live' && needsExternalPlayer(streams[0]);

  const key = `${target.itemId}|${target.epId ?? ''}`;
  const [attempt, setAttempt] = useState<Attempt>({ key, index: 0, retry: 0, nonce: 0, waiting: null, error: null });
  // a new target starts from scratch
  const a = attempt.key === key ? attempt : { key, index: 0, retry: 0, nonce: attempt.nonce + 1, waiting: null, error: null };

  const [readyKey, setReadyKey] = useState<string | null>(null);
  const sourceKey = `${a.key}:${a.index}:${a.retry}:${a.nonce}`;

  const live = useRef({ candidates, sourceKey, item, episode, a });
  useEffect(() => {
    live.current = { candidates, sourceKey, item, episode, a };
  });
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumed = useRef<string | null>(null);

  const player = useVideoPlayer(null, (p) => {
    p.allowsExternalPlayback = true;
  });

  /** Decide what to do after a failure. Safe to call from stale closures. */
  const fail = (message?: string) => {
    const kind = classifyError(message);
    const cur = live.current.a;
    const max = RETRIES[kind] ?? 0;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (cur.retry < max) {
      setAttempt({ ...cur, waiting: kind === 'busy' ? 'Your provider is starting the stream…' : 'Waiting for your provider…' });
      retryTimer.current = setTimeout(() => setAttempt({ ...cur, retry: cur.retry + 1, waiting: null }), RETRY_DELAY[kind] ?? 2000);
    } else if (cur.index + 1 < live.current.candidates.length) {
      setAttempt({ ...cur, index: cur.index + 1, retry: 0, waiting: null });
    } else {
      setAttempt({ ...cur, waiting: null, error: { kind, message: message ?? '' } });
    }
  };

  useEffect(() => {
    const c = candidates[a.index];
    if (useEngine) {
      player.pause();
      return;
    }
    if (!c || a.error || a.waiting) return;
    let cancelled = false;
    player.pause();
    player
      .replaceAsync(c.src)
      .then(() => !cancelled && player.play())
      .catch((e: unknown) => !cancelled && fail(e instanceof Error ? e.message : undefined));
    const timer = setTimeout(() => {
      if (!cancelled && player.status !== 'readyToPlay') fail('The stream took too long to start (timed out).');
    }, ATTEMPT_TIMEOUT_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, useEngine, a.key, a.index, a.retry, a.nonce, a.error, a.waiting]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    const { sourceKey: sk, item: it, episode: ep, candidates: cs, a: cur } = live.current;
    if (status === 'readyToPlay') {
      setReadyKey(sk);
      if (it && resumed.current !== sk) {
        resumed.current = sk;
        markWatched(it.id, ep?.id);
        const sid = cs[cur.index]?.streamId;
        const p = sid && it.kind !== 'live' ? getState().progress[sid] : undefined;
        if (p) seekTo(player, p.t);
      }
    } else if (status === 'error') {
      fail(error?.message);
    }
  });

  // remember the position of movies and episodes
  useEffect(() => {
    if (!item || item.kind === 'live' || useEngine) return;
    const save = () => {
      const sid = live.current.candidates[live.current.a.index]?.streamId;
      if (sid && player.duration > 0) saveProgress(sid, player.currentTime, player.duration);
    };
    const t = setInterval(save, 10_000);
    return () => {
      clearInterval(t);
      save();
    };
  }, [item, player, key, useEngine]);

  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    },
    [],
  );

  const ready = readyKey === sourceKey;

  const onEngineEvent = (e: EngineEvent) => {
    const { sourceKey: sk, item: it, episode: ep, candidates: cs, a: cur } = live.current;
    const sid = cs[cur.index]?.streamId;
    if (e.type === 'ready') {
      setReadyKey(sk);
      if (it && resumed.current !== sk) {
        resumed.current = sk;
        markWatched(it.id, ep?.id);
      }
    } else if (e.type === 'time') {
      if (sid) saveProgress(sid, e.t, e.d);
    } else if (e.type === 'fullscreen') {
      if (e.on) ScreenOrientation.unlockAsync().catch(() => {});
      else ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    } else if (e.type === 'unsupported') {
      setAttempt({ ...cur, waiting: null, error: { kind: 'format', message: e.codec ?? e.reason } });
    } else if (e.type === 'error') {
      fail(e.message);
    }
  };
  const zapTo = (next: Item) => next.id !== target.itemId && setTarget({ itemId: next.id });
  const restart = () => setAttempt({ key, index: 0, retry: 0, nonce: a.nonce + 1, waiting: null, error: null });

  const channelList = useMemo(
    () => (item?.kind === 'live' ? (catalog.categoryById.get(item.categoryId)?.items ?? []) : []),
    [item, catalog],
  );
  const seasonEps = useMemo(() => (episode ? episodes.filter((e) => e.season === episode.season) : []), [episodes, episode]);

  if (!item) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.errTitle}>This title is no longer in your playlist.</Text>
      </View>
    );
  }

  const videoH = Math.round((width * 9) / 16);
  const fav = favorites.includes(item.id);
  const current = candidates[a.index];
  const externalUrl = streams[0] && needsExternalPlayer(streams[0]) ? streams[0].url : null;
  const heading = episode ? `S${episode.season} E${episode.episode} · ${item.name}` : item.name;

  return (
    <View style={[styles.screen, { paddingTop: 8 }]}>
      <View style={styles.grabber} />
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.roundBtn} hitSlop={8} accessibilityLabel="Close">
          <Icon name="chevron.down" size={17} weight="bold" />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {heading}
        </Text>
        <View style={styles.roundBtn}>
          <VideoAirPlayButton tint={C.text} activeTint={C.accent} style={{ width: 26, height: 26 }} />
        </View>
      </View>

      <View style={{ width, height: videoH, backgroundColor: '#000' }}>
        {useEngine && streams[0] && !a.error && !a.waiting ? (
          <EnginePlayer
            key={sourceKey}
            url={streams[0].url}
            headers={streams[0].headers}
            start={getState().progress[streams[0].id]?.t}
            onEvent={onEngineEvent}
          />
        ) : null}
        <VideoView
          style={useEngine ? styles.hidden : StyleSheet.absoluteFill}
          player={player}
          contentFit="contain"
          nativeControls
          allowsPictureInPicture
          startsPictureInPictureAutomatically
          fullscreenOptions={{ enable: true }}
          onFullscreenEnter={() => ScreenOrientation.unlockAsync().catch(() => {})}
          onFullscreenExit={() => ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {})}
        />
        {!ready && !a.error ? (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.overlayText}>
              {a.waiting ?? (a.index > 0 ? `Trying another source${current?.label ? ` (${current.label})` : ''}…` : 'Connecting…')}
            </Text>
          </View>
        ) : null}
        {a.error ? (
          <ErrorPanel
            kind={a.error.kind}
            message={a.error.message}
            maxConnections={maxConnections}
            externalUrl={externalUrl}
            onRetry={restart}
          />
        ) : null}
      </View>

      <FlatList<Item | Episode>
        data={item.kind === 'live' ? channelList : seasonEps}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <View style={styles.info}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {item.kind === 'live' ? (
                <View style={styles.live}>
                  <Text style={styles.liveText}>LIVE</Text>
                </View>
              ) : null}
              <Text style={styles.title} numberOfLines={2}>
                {item.name}
              </Text>
            </View>
            <Text style={styles.meta}>
              {[metaLine(item, catalog.categoryById.get(item.categoryId)?.name), current?.label && ready ? current.label : null]
                .filter(Boolean)
                .join(' • ')}
            </Text>
            {episode?.plot || (item.kind === 'movie' && item.plot) ? (
              <Text style={styles.plot} numberOfLines={4}>
                {episode?.plot ?? item.plot}
              </Text>
            ) : null}
            <PillButton
              label={fav ? 'In My list' : 'My list'}
              icon={fav ? 'checkmark' : 'plus'}
              onPress={() => toggleFavorite(item.id)}
              style={{ alignSelf: 'flex-start', height: 40, paddingHorizontal: 20, marginTop: 16 }}
            />
            {item.kind === 'live' && channelList.length > 1 ? (
              <Text style={styles.section}>{catalog.categoryById.get(item.categoryId)?.name}</Text>
            ) : null}
            {item.kind === 'series' && seasonEps.length > 1 ? <Text style={styles.section}>Season {episode?.season}</Text> : null}
          </View>
        }
        renderItem={({ item: x }) =>
          'kind' in x ? (
            <ChannelRow item={x} active={x.id === item.id} onPress={() => zapTo(x)} />
          ) : (
            <Pressable
              onPress={() => setTarget({ itemId: item.id, epId: x.id })}
              style={({ pressed }) => [styles.ep, x.id === episode?.id && styles.epActive, pressed && { opacity: 0.7 }]}>
              <View style={styles.epThumb}>
                {x.image || item.backdrop ? (
                  <Image source={x.image || item.backdrop} contentFit="cover" style={StyleSheet.absoluteFill} cachePolicy="memory-disk" />
                ) : null}
              </View>
              <Text style={[styles.epName, x.id === episode?.id && { fontWeight: '700' }]} numberOfLines={2}>
                Episode {x.episode}
              </Text>
              {x.id === episode?.id ? <Icon name="waveform" size={16} color={C.accent} /> : null}
            </Pressable>
          )
        }
      />
    </View>
  );
}

function ErrorPanel({
  kind,
  message,
  maxConnections,
  externalUrl,
  onRetry,
}: {
  kind: FailKind;
  message: string;
  maxConnections?: number;
  externalUrl: string | null;
  onRetry: () => void;
}) {
  const copy: Record<FailKind, [string, string]> = {
    refused: [
      'Your provider won’t play this channel',
      `It may not be included in your subscription${
        maxConnections ? `, or another device is using your ${maxConnections === 1 ? 'only connection' : `${maxConnections} connections`}` : ''
      }.`,
    ],
    busy: ['Your provider is busy', 'The stream didn’t start in time. Try again in a moment.'],
    missing: ['This stream is offline', 'The provider doesn’t have it right now.'],
    network: ['No connection', 'Check your internet connection and try again.'],
    other: ['This video can’t be played right now', message.slice(0, 140)],
    format: ['This video format isn’t supported', 'You can still open it in VLC or Infuse.'],
    expired: ['Your subscription has ended', 'Renew it with your TV provider to keep watching.'],
  };
  const [title, body] = copy[kind];
  return (
    <View style={styles.overlay}>
      <Icon name={kind === 'network' ? 'wifi.exclamationmark' : 'exclamationmark.triangle'} size={24} color={C.textDim} />
      <Text style={styles.errTitle}>{title}</Text>
      <Text style={styles.errText} numberOfLines={3}>
        {body}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <PillButton label="Try again" onPress={onRetry} style={{ height: 38, paddingHorizontal: 18 }} />
        {externalUrl && kind === 'format'
          ? EXTERNAL_PLAYERS.map((p) => (
              <PillButton key={p.name} label={p.name} onPress={() => openExternal(p, externalUrl)} style={{ height: 38, paddingHorizontal: 18 }} />
            ))
          : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  hidden: { width: 0, height: 0, opacity: 0 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: 2 },
  topBar: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, gap: 12 },
  roundBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, color: C.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 20,
  },
  overlayText: { color: 'rgba(255,255,255,0.8)', fontSize: 14, marginTop: 12 },
  errTitle: { color: C.text, fontSize: 16, fontWeight: '600', marginTop: 8, textAlign: 'center' },
  errText: { color: C.textDim, fontSize: 13, marginTop: 4, textAlign: 'center', lineHeight: 18 },
  info: { paddingHorizontal: GUTTER, paddingTop: 20 },
  live: { backgroundColor: C.accent, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  liveText: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  title: { color: C.text, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  meta: { color: C.textDim, fontSize: 15, marginTop: 6 },
  plot: { color: C.text, opacity: 0.85, fontSize: 14, lineHeight: 20, marginTop: 12 },
  section: { color: C.text, fontSize: 20, fontWeight: '600', marginTop: 28, marginBottom: 6 },
  ep: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GUTTER, paddingVertical: 7 },
  epActive: { backgroundColor: 'rgba(198,45,82,0.14)' },
  epThumb: { width: 96, height: 54, borderRadius: 5, overflow: 'hidden', backgroundColor: C.surface },
  epName: { flex: 1, color: C.text, fontSize: 15 },
});
