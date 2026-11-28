import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { play, showItemActions } from '@/lib/actions';
import type { Item } from '@/lib/catalog';
import { C, GUTTER } from '@/lib/theme';

import { Icon } from './Icon';

function ChannelRowBase({ item, active, onPress }: { item: Item; active?: boolean; onPress?: () => void }) {
  const [failed, setFailed] = useState(false);
  const quality = item.streams.find((s) => s.label && s.label !== 'SD')?.label;
  return (
    <Pressable
      onPress={onPress ?? (() => play(item))}
      onLongPress={() => showItemActions(item)}
      delayLongPress={300}
      style={({ pressed }) => [styles.row, active && styles.active, pressed && { backgroundColor: C.surface }]}>
      <View style={styles.logo}>
        {item.image && !failed ? (
          <Image
            source={item.image}
            recyclingKey={item.id}
            contentFit="contain"
            cachePolicy="memory-disk"
            onError={() => setFailed(true)}
            style={styles.logoImg}
          />
        ) : (
          <Text style={styles.initials} numberOfLines={1}>
            {item.name.slice(0, 3).toUpperCase()}
          </Text>
        )}
      </View>
      <View style={styles.text}>
        <Text style={[styles.name, active && { fontWeight: '700' }]} numberOfLines={1}>
          {item.name}
        </Text>
        {quality || item.streams.length > 1 ? (
          <View style={styles.badges}>
            {quality ? <Text style={styles.badge}>{quality}</Text> : null}
            {item.streams.length > 1 ? <Text style={styles.sub}>{item.streams.length} sources</Text> : null}
          </View>
        ) : null}
      </View>
      {active ? (
        <Icon name="waveform" size={18} color={C.accent} />
      ) : (
        <View style={styles.play}>
          <Icon name="play.fill" size={11} color={C.text} />
        </View>
      )}
    </Pressable>
  );
}

export const ChannelRow = memo(ChannelRowBase);

export const CHANNEL_ROW_HEIGHT = 68;

const styles = StyleSheet.create({
  row: { height: CHANNEL_ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: GUTTER },
  active: { backgroundColor: 'rgba(198,45,82,0.14)' },
  logo: {
    width: 80,
    height: 46,
    borderRadius: 6,
    backgroundColor: C.tile,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImg: { position: 'absolute', top: 6, bottom: 6, left: 10, right: 10 },
  initials: { color: C.textDim, fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  text: { flex: 1, gap: 4 },
  name: { color: C.text, fontSize: 16, fontWeight: '500' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    color: C.textDim,
    fontSize: 10,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 3,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  sub: { color: C.textDim, fontSize: 12 },
  play: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
});
