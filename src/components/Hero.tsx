import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/Text';

import { openItem, play } from '@/lib/actions';
import { metaLine, type Item } from '@/lib/catalog';
import { C } from '@/lib/theme';

import { PillButton, PlayButton } from './Buttons';

/** Full-bleed artwork that fades into the page background. */
export function HeroArt({ item, height, backdrop }: { item: Item; height: number; backdrop?: string }) {
  const art = backdrop ?? item.backdrop;
  const isLogo = !art && item.kind === 'live';
  return (
    <View style={[StyleSheet.absoluteFill, { height, backgroundColor: C.tile }]}>
      {art ? (
        <Image source={art} contentFit="cover" transition={300} style={StyleSheet.absoluteFill} cachePolicy="memory-disk" />
      ) : item.image && !isLogo ? (
        <Image source={item.image} contentFit="cover" transition={300} style={StyleSheet.absoluteFill} cachePolicy="memory-disk" />
      ) : item.image ? (
        <>
          <Image
            source={item.image}
            contentFit="cover"
            blurRadius={40}
            style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
          />
          <Image
            source={item.image}
            contentFit="contain"
            transition={300}
            style={{ position: 'absolute', left: '22%', right: '22%', top: height * 0.22, height: height * 0.26 }}
          />
        </>
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 160 }} />
      <LinearGradient
        colors={[C.bgClear, 'rgba(27,27,35,0.5)', 'rgba(27,27,35,0.92)', C.bg]}
        locations={[0.35, 0.6, 0.85, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const HeroPage = memo(function HeroPage({ item, width, height }: { item: Item; width: number; height: number }) {
  const meta = [metaLine(item), item.year].filter(Boolean).join(' • ');
  return (
    <View style={{ width, height }}>
      <HeroArt item={item} height={height} />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
          {item.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
        <View style={styles.buttons}>
          <PlayButton onPress={() => (item.kind === 'series' ? openItem(item) : play(item))} />
          <PillButton label="Read more" onPress={() => openItem(item)} />
        </View>
      </View>
    </View>
  );
});

export function HeroCarousel({ items }: { items: Item[] }) {
  const { width, height: screenH } = useWindowDimensions();
  const height = Math.min(Math.round(width * 1.35), Math.round(screenH * 0.66));
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const listRef = useRef<FlatList<Item>>(null);
  const dragging = useRef(false);

  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => {
      if (dragging.current) return;
      const next = (indexRef.current + 1) % items.length;
      indexRef.current = next;
      listRef.current?.scrollToOffset({ offset: next * width, animated: true });
      setIndex(next);
    }, 7000);
    return () => clearInterval(t);
  }, [items.length, width]);

  if (!items.length) return null;

  return (
    <View style={{ height: height + 22 }}>
      <FlatList
        ref={listRef}
        data={items}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => <HeroPage item={item} width={width} height={height} />}
        onScrollBeginDrag={() => (dragging.current = true)}
        onMomentumScrollEnd={(e) => {
          dragging.current = false;
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          indexRef.current = i;
          setIndex(i);
        }}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
      />
      <View style={styles.dots} pointerEvents="none">
        {items.map((t, i) => (
          <View key={t.id} style={[styles.dot, i === index && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  info: { position: 'absolute', left: 24, right: 24, bottom: 22, alignItems: 'center' },
  title: {
    color: '#fff',
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 12,
    marginBottom: 8,
  },
  meta: {
    color: C.text,
    fontSize: 17,
    lineHeight: 26,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowRadius: 8,
  },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  dots: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 11 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: C.textDim },
  dotActive: { backgroundColor: C.text },
});
