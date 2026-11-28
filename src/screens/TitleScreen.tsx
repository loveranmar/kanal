import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PillButton, PlayButton } from '@/components/Buttons';
import { ChannelRow } from '@/components/ChannelRow';
import { HeroArt } from '@/components/Hero';
import { Icon } from '@/components/Icon';
import { Row } from '@/components/Row';
import { play } from '@/lib/actions';
import { metaLine, type Episode } from '@/lib/catalog';
import { activeCreds, toggleFavorite, useApp } from '@/lib/store';
import { C, GUTTER } from '@/lib/theme';
import { fetchDetails, type Details } from '@/lib/xtream';

export default function TitleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const catalog = useApp((s) => s.catalog);
  const fav = useApp((s) => s.favorites.includes(id));
  const lastEpId = useApp((s) => s.lastEpisode[id]);
  const progress = useApp((s) => s.progress);
  const item = catalog.byId.get(id);

  const [details, setDetails] = useState<Details | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [season, setSeason] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const creds = activeCreds();
    if (!item || item.kind === 'live' || !item.remoteId || !creds) return;
    let alive = true;
    const t = setTimeout(() => alive && setLoading(true), 0);
    fetchDetails(creds, item.kind, item.remoteId)
      .then((d) => alive && setDetails(d))
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [item]);

  const episodes: Episode[] = useMemo(() => item?.episodes ?? details?.episodes ?? [], [item, details]);
  const seasons = useMemo(() => [...new Set(episodes.map((e) => e.season))], [episodes]);
  const lastEp = episodes.find((e) => e.id === lastEpId);
  const activeSeason = season ?? lastEp?.season ?? seasons[0] ?? 1;
  const seasonEps = episodes.filter((e) => e.season === activeSeason);

  if (!item) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const category = catalog.categoryById.get(item.categoryId);
  const heroH = Math.min(Math.round(width * 1.2), Math.round(screenH * 0.58));
  const rating = details?.rating ?? item.rating;
  const meta = [
    item.kind === 'series' && seasons.length ? `${seasons.length} ${seasons.length === 1 ? 'Season' : 'Seasons'}` : metaLine(item, category?.name),
    details?.year ?? item.year,
    details?.duration,
  ]
    .filter(Boolean)
    .join(' • ');
  const genre = details?.genre ?? item.genre;
  const plot = details?.plot ?? item.plot;
  const moviePos = item.kind === 'movie' ? progress[item.streams[0]?.id] : undefined;

  const onPlay = () => {
    if (item.kind === 'series') {
      const ep = lastEp ?? episodes[0];
      if (ep) play(item, ep);
    } else play(item);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
      <View style={{ height: heroH }}>
        <HeroArt item={item} height={heroH} backdrop={details?.backdrop} />
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.6}>
            {item.name}
          </Text>
          <Text style={styles.meta}>{meta}</Text>
          {genre || rating ? (
            <Text style={styles.metaDim} numberOfLines={1}>
              {[genre, rating ? `★ ${rating.toFixed(1)}` : null].filter(Boolean).join('   ')}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.buttons}>
        <PlayButton onPress={onPlay} />
        <PillButton
          label={fav ? 'In My list' : 'My list'}
          icon={fav ? 'checkmark' : 'plus'}
          onPress={() => toggleFavorite(item.id)}
          style={{ paddingHorizontal: 30 }}
        />
      </View>
      {item.kind === 'series' && lastEp ? (
        <Text style={styles.resume}>
          Continue S{lastEp.season} E{lastEp.episode}
        </Text>
      ) : null}
      {moviePos ? <Text style={styles.resume}>Resume from {fmt(moviePos.t)}</Text> : null}
      {item.kind === 'live' ? (
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Live now</Text>
        </View>
      ) : null}

      {plot ? (
        <Pressable onPress={() => setExpanded((x) => !x)} style={styles.plotWrap}>
          <Text style={styles.plot} numberOfLines={expanded ? undefined : 4}>
            {plot}
          </Text>
          {details?.cast && expanded ? <Text style={styles.cast}>Cast: {details.cast}</Text> : null}
        </Pressable>
      ) : null}

      {loading ? <ActivityIndicator color={C.textDim} style={{ marginTop: 30 }} /> : null}
      {failed && item.kind === 'series' && !episodes.length ? (
        <Text style={styles.note}>Couldn’t load the episodes. Pull back and try again.</Text>
      ) : null}

      {item.kind === 'series' && episodes.length ? (
        <View style={{ marginTop: 26 }}>
          {seasons.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasons}>
              {seasons.map((s) => (
                <Pressable key={s} onPress={() => setSeason(s)} style={[styles.season, s === activeSeason && styles.seasonActive]}>
                  <Text style={[styles.seasonText, s === activeSeason && { color: C.bg }]}>Season {s}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Text style={styles.section}>Episodes</Text>
          )}
          {seasonEps.map((e) => {
            const p = progress[e.id];
            return (
              <Pressable key={e.id} onPress={() => play(item, e)} style={({ pressed }) => [styles.episode, pressed && { opacity: 0.7 }]}>
                <View style={styles.epThumb}>
                  {e.image || item.backdrop || item.image ? (
                    <Image source={e.image || item.backdrop || item.image} contentFit="cover" style={StyleSheet.absoluteFill} cachePolicy="memory-disk" />
                  ) : null}
                  <View style={styles.epPlay}>
                    <Icon name="play.fill" size={12} color="#fff" />
                  </View>
                  {p ? (
                    <View style={styles.track}>
                      <View style={[styles.bar, { width: `${Math.min(100, (p.t / p.d) * 100)}%` }]} />
                    </View>
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.epTitle, e.id === lastEpId && { color: '#fff' }]} numberOfLines={2}>
                    {e.episode}. {cleanEpisodeTitle(e.title, item.name)}
                  </Text>
                  <Text style={styles.epSub} numberOfLines={2}>
                    {[e.duration?.replace(/^00:/, ''), e.plot].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {item.kind === 'live' && category ? (
        <View style={{ marginTop: 30 }}>
          <Text style={styles.section}>More in {category.name}</Text>
          {category.items
            .filter((i) => i.id !== item.id)
            .slice(0, 40)
            .map((i) => (
              <ChannelRow key={i.id} item={i} />
            ))}
        </View>
      ) : null}

      {item.kind === 'movie' && category ? (
        <Row title="More like this" items={category.items.filter((i) => i.id !== item.id).slice(0, 20)} variant="poster" categoryId={category.id} kind="movie" />
      ) : null}
    </ScrollView>
  );
}

function fmt(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function cleanEpisodeTitle(title: string, show: string) {
  const t = title
    .replace(new RegExp(`^${show.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–:]?\\s*`, 'i'), '')
    .replace(/^S\d{1,2}\s*E\d{1,3}\s*[-–:]?\s*/i, '')
    .trim();
  return t || title;
}

const styles = StyleSheet.create({
  info: { position: 'absolute', left: 24, right: 24, bottom: 6, alignItems: 'center' },
  title: { color: '#fff', fontSize: 38, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center', marginBottom: 8 },
  meta: { color: C.text, fontSize: 17, lineHeight: 25, textAlign: 'center' },
  metaDim: { color: C.textDim, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 2 },
  buttons: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 22 },
  resume: { color: C.textDim, fontSize: 14, textAlign: 'center', marginTop: 12 },
  note: { color: C.textDim, fontSize: 13, textAlign: 'center', marginTop: 10, paddingHorizontal: 24 },
  liveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent },
  liveText: { color: C.textDim, fontSize: 15, fontWeight: '500' },
  plotWrap: { paddingHorizontal: GUTTER + 4, marginTop: 24 },
  plot: { color: C.text, fontSize: 15, lineHeight: 22, opacity: 0.9 },
  cast: { color: C.textDim, fontSize: 13, lineHeight: 19, marginTop: 10 },
  section: { color: C.text, fontSize: 22, fontWeight: '600', paddingHorizontal: GUTTER, marginBottom: 10 },
  seasons: { gap: 8, paddingHorizontal: GUTTER, marginBottom: 12 },
  season: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.surface, justifyContent: 'center' },
  seasonActive: { backgroundColor: C.text },
  seasonText: { color: C.text, fontSize: 15, fontWeight: '600' },
  episode: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GUTTER, paddingVertical: 8 },
  epThumb: {
    width: 136,
    height: 76,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  epPlay: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(24,24,32,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  track: { position: 'absolute', left: 6, right: 6, bottom: 6, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  bar: { height: 3, borderRadius: 2, backgroundColor: C.accent },
  epTitle: { color: C.text, fontSize: 15, fontWeight: '600' },
  epSub: { color: C.textDim, fontSize: 13, marginTop: 4, lineHeight: 18 },
});
