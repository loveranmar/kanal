import { Stack } from 'expo-router';

import { TabStack } from '@/components/TabStack';

export const unstable_settings = { anchor: 'search' };

export default function SearchLayout() {
  return (
    <TabStack>
      <Stack.Screen name="search" options={{ title: 'Search', headerLargeTitleEnabled: true, headerTransparent: true }} />
    </TabStack>
  );
}
