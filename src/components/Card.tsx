import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { activate, showItemActions } from '@/lib/actions';
import type { Item } from '@/lib/catalog';
import { C, POSTER, RADIUS, WIDE } from '@/lib/theme';

import { Icon } from './Icon';

type Props = { item: Item; variant: 'poster' | 'wide'; width?: number; progress?: number };

function CardBase({ item, variant, width, progress }: Props) {
  const [failed, setFailed] = useState(false);
  const base = variant === 'poster' ? POSTER : WIDE;
  const w = width ?? base.w;
  const h = Math.round((w * base.h) / base.w);
  const isLogo = item.kind === 'live';
  const showImage = !!item.image && !failed;
  const hd = item.streams.some((s) => s.label === 'HD' || s.label === 'FHD' || s.label === '4K');

  return (
    <Pressable
      onPress={() => activate(item)}
      onLongPress={() => showItemActions(item)}
      delayLongPress={300}
      style={({ pressed }) => [{ width: w }, pressed && styles.pressed]}>
      <View style={[styles.card, { height: h }, isLogo && styles.logoCard]}>
        {showImage ? (
          <Image
            source={item.image}
            recyclingKey={item.id}
            contentFit={isLogo ? 'contain' : 'cover'}
            transition={150}
            cachePolicy="memory-disk"
            onError={() => setFailed(true)}
            style={isLogo ? [styles.fill, { margin: variant === 'wide' ? 20 : 16 }] : styles.fill}
          />
        ) : (
          <View style={styles.nameWrap}>
            <Text style={styles.name} numberOfLines={3}>
              {item.name}
            </Text>
          </View>
        )}
        {variant === 'poster' ? (
          <Pressable hitSlop={8} onPress={() => showItemActions(item)} style={styles.more} accessibilityLabel="More">
            <Icon name="ellipsis" size={13} color="#fff" weight="bold" />
          </Pressable>
        ) : null}
        {progress != null ? (
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${Math.max(4, Math.min(100, progress * 100))}%` }]} />
          </View>
        ) : null}
      </View>
      {variant === 'wide' ? (
        <View style={styles.labelRow}>
          <Text style={styles.label} numberOfLines={1}>
            {item.name}
          </Text>
          {hd ? <Text style={styles.badge}>HD</Text> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

export const Card = memo(CardBase);

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS, overflow: 'hidden', backgroundColor: C.surface },
  logoCard: { backgroundColor: C.tile, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.06)' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  nameWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', padding: 10 },
  name: { color: C.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  more: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(24,24,32,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { position: 'absolute', left: 8, right: 8, bottom: 8, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  bar: { height: 3, borderRadius: 2, backgroundColor: C.accent },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingRight: 4 },
  label: { color: C.text, fontSize: 14, fontWeight: '500', flexShrink: 1 },
  badge: {
    color: C.textDim,
    fontSize: 10,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 3,
    paddingHorizontal: 3,
    overflow: 'hidden',
  },
});
