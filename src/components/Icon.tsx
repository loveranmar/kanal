import { SymbolView, type SymbolViewProps } from 'expo-symbols';

import { C } from '@/lib/theme';

type Props = {
  name: SymbolViewProps['name'];
  size?: number;
  color?: string;
  weight?: SymbolViewProps['weight'];
};

export function Icon({ name, size = 20, color = C.text, weight = 'semibold' }: Props) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight={weight}
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
    />
  );
}
