import { Stack } from 'expo-router';

import { TabStack } from '@/components/TabStack';

export const unstable_settings = { anchor: 'live' };

export default function LiveLayout() {
  return (
    <TabStack>
      <Stack.Screen name="live" options={{ title: 'Live TV', headerLargeTitleEnabled: true, headerTransparent: true }} />
    </TabStack>
  );
}
