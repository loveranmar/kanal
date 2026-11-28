import { Stack } from 'expo-router';

import { TabStack } from '@/components/TabStack';

export const unstable_settings = { anchor: 'library' };

export default function LibraryLayout() {
  return (
    <TabStack>
      <Stack.Screen name="library" options={{ title: 'My library', headerLargeTitleEnabled: true, headerTransparent: true }} />
    </TabStack>
  );
}
