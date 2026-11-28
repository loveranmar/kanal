import { Text as RNText, StyleSheet, type TextProps, type TextStyle } from 'react-native';

/** Figtree font files per weight (each weight is its own family on iOS). */
export const FONT: Record<string, string> = {
  '300': 'Figtree_300Light',
  '400': 'Figtree_400Regular',
  normal: 'Figtree_400Regular',
  '500': 'Figtree_500Medium',
  '600': 'Figtree_600SemiBold',
  '700': 'Figtree_700Bold',
  bold: 'Figtree_700Bold',
  '800': 'Figtree_800ExtraBold',
  '900': 'Figtree_900Black',
};

export function fontFor(weight?: TextStyle['fontWeight']) {
  return FONT[String(weight ?? '400')] ?? FONT['400'];
}

/** Drop-in replacement for React Native's Text that renders in Figtree. */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontWeight, ...others } = flat;
  return <RNText {...rest} style={[others, { fontFamily: fontFor(fontWeight) }]} />;
}
