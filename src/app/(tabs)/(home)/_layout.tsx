import { Stack } from 'expo-router';

import { TabStack } from '@/components/TabStack';
import { C } from '@/lib/theme';

export const unstable_settings = { anchor: 'index' };

export default function HomeLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ headerShown: false, title: 'Home' }} />
      <Stack.Screen
        name="categories"
        options={{
          presentation: 'formSheet',
          headerShown: false,
          sheetAllowedDetents: [0.6, 1],
          sheetGrabberVisible: true,
          sheetCornerRadius: 28,
          contentStyle: { backgroundColor: C.bg },
        }}
      />
    </TabStack>
  );
}
