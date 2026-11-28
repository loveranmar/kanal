import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/Text';

import { C, GUTTER } from '@/lib/theme';

export type Chip = { id: string; label: string };

function ChipsBase({ chips, selected, onSelect }: { chips: Chip[]; selected: string | null; onSelect: (id: string) => void }) {
  const ref = useRef<FlatList<Chip>>(null);
  const index = chips.findIndex((c) => c.id === selected);

  useEffect(() => {
    if (index > 0) {
      const t = setTimeout(() => ref.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true }), 50);
      return () => clearTimeout(t);
    }
  }, [index]);

  return (
    <FlatList
      ref={ref}
      horizontal
      data={chips}
      keyExtractor={(c) => c.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
      onScrollToIndexFailed={() => {}}
      initialNumToRender={12}
      renderItem={({ item }) => {
        const on = item.id === selected;
        return (
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onSelect(item.id);
            }}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && !on && { backgroundColor: C.surfaceHi }]}>
            <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>
              {item.label}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

export const Chips = memo(ChipsBase);

const styles = StyleSheet.create({
  list: { paddingHorizontal: GUTTER, gap: 8, paddingVertical: 10 },
  chip: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.surface, justifyContent: 'center', maxWidth: 260 },
  chipOn: { backgroundColor: C.text },
  text: { color: C.text, fontSize: 15, fontWeight: '600' },
  textOn: { color: C.bg },
});
