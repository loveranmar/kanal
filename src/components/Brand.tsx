import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/components/Text';
import { C } from '@/lib/theme';

import { Icon } from './Icon';

/**
 * The Kanal mark: a "next" glyph (▶|), the gesture of flipping to the next channel.
 * Geometry lives in a 32×32 box so the app icon generator can reuse it.
 */
export function Mark({ size = 28, color = C.accent }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Path
        d="M5.5 6.2 L19.6 14.4 Q22 16 19.6 17.6 L5.5 25.8 Q3 27.2 3 24.4 L3 7.6 Q3 4.8 5.5 6.2 Z"
        fill={color}
      />
      <Rect x={23.5} y={5} width={5.5} height={22} rx={2.75} fill={color} />
    </Svg>
  );
}

/** Wordmark used at the top of Home and on the welcome screen. */
export function Logo({ scale = 1 }: { scale?: number }) {
  return (
    <View style={styles.logo}>
      <Mark size={26 * scale} />
      <Text style={[styles.word, { fontSize: 28 * scale, letterSpacing: -0.8 * scale }]}>kanal</Text>
    </View>
  );
}

/** Round profile button (top right on Home): playlists and settings. */
export function ProfileButton() {
  return (
    <Pressable
      onPress={() => router.push('/playlists')}
      accessibilityLabel="Playlists and settings"
      hitSlop={6}
      style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.75 }]}>
      <Icon name="person.fill" size={17} color={C.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  word: { color: '#fff', fontWeight: '800' },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(47,47,60,0.85)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
