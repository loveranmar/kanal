import { memo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { openBrowse } from '@/lib/actions';
import type { Item, Kind } from '@/lib/catalog';
import { C, GUTTER } from '@/lib/theme';

import { Card } from './Card';
import { Icon } from './Icon';

export function SectionTitle({ title, onPress }: { title: string; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={styles.header} hitSlop={6}>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {onPress ? <Icon name="chevron.right" size={15} color={C.textDim} weight="bold" /> : null}
    </Pressable>
  );
}

function RowBase({
  title,
  items,
  variant,
  categoryId,
  kind,
  progress,
}: {
  title: string;
  items: Item[];
  variant: 'poster' | 'wide';
  categoryId?: string;
  kind?: Kind;
  progress?: Record<string, number>;
}) {
  return (
    <View style={styles.row}>
      <SectionTitle title={title} onPress={categoryId && kind ? () => openBrowse(kind, categoryId) : undefined} />
      <FlatList
        horizontal
        data={items}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => <Card item={item} variant={variant} progress={progress?.[item.id]} />}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={Gap}
        initialNumToRender={5}
        maxToRenderPerBatch={6}
        windowSize={3}
        decelerationRate="fast"
      />
    </View>
  );
}

export const Row = memo(RowBase);

const Gap = () => <View style={{ width: 8 }} />;

const styles = StyleSheet.create({
  row: { marginTop: 30 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: GUTTER,
    marginBottom: 12,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  title: { color: C.text, fontSize: 22, fontWeight: '600', letterSpacing: -0.2, flexShrink: 1 },
  list: { paddingHorizontal: GUTTER },
});
