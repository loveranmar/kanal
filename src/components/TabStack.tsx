import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { C } from '@/lib/theme';

/** Native stack used inside every tab, so detail pages keep the tab bar and swipe-back. */
export function TabStack({ children }: { children?: ReactNode }) {
  return (
    <Stack
      screenOptions={{
        headerTintColor: C.text,
        headerBackButtonDisplayMode: 'minimal',
        headerTitleStyle: { fontFamily: 'Figtree_700Bold' },
        headerLargeTitleStyle: { fontFamily: 'Figtree_800ExtraBold' },
        contentStyle: { backgroundColor: C.bg },
      }}>
      {children}
      <Stack.Screen name="title/[id]" options={{ headerTransparent: true, title: '' }} />
      <Stack.Screen name="browse/[kind]" options={{ headerLargeTitleEnabled: true, headerTransparent: true }} />
    </Stack>
  );
}
