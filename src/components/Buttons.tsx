import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/Text';

import { C } from '@/lib/theme';

import { Icon } from './Icon';

export function PlayButton({ onPress, size = 50 }: { onPress: () => void; size?: number }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel="Play"
      style={({ pressed }) => [
        styles.play,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && styles.pressed,
      ]}>
      <Icon name="play.fill" size={size * 0.4} color="#fff" weight="bold" />
    </Pressable>
  );
}

export function PillButton({
  label,
  icon,
  onPress,
  style,
}: {
  label: string;
  icon?: React.ComponentProps<typeof Icon>['name'];
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.pill, pressed && styles.pressed, style]}>
      {icon ? <Icon name={icon} size={17} /> : null}
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  play: {
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 3,
  },
  pill: {
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 36,
    backgroundColor: 'rgba(47,47,60,0.94)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pillText: { color: C.text, fontSize: 17, fontWeight: '500' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
});
