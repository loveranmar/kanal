import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { fontFor, Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addPlaylist, DEMO_PLAYLISTS } from '@/lib/store';
import { C } from '@/lib/theme';

import { Logo } from './Brand';

/** First-run screen: paste an M3U link (or try a free demo list). */
export function Onboarding() {
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (name: string, link: string) => {
    setError(null);
    setBusy(true);
    try {
      await addPlaylist(name, link);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 90, paddingBottom: insets.bottom + 120 }]}>
        <Logo scale={1.5} />
        <Text style={styles.h1}>All your channels.{'\n'}One beautiful place.</Text>
        <Text style={styles.sub}>Paste the M3U or Xtream link from your TV provider to get started.</Text>

        <View style={styles.field}>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://example.com/playlist.m3u"
            placeholderTextColor={C.textDim}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => url && submit('', url)}
            style={styles.input}
            keyboardAppearance="dark"
          />
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          disabled={!url || busy}
          onPress={() => submit('', url)}
          style={({ pressed }) => [styles.cta, (!url || busy) && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Add playlist</Text>}
        </Pressable>

        <Text style={styles.demoLabel}>No playlist? Try free public channels</Text>
        <View style={styles.demos}>
          {DEMO_PLAYLISTS.map((d) => (
            <Pressable
              key={d.url}
              onPress={() => submit(d.name, d.url)}
              style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}>
              <Text style={styles.chipText}>{d.name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 24, alignItems: 'center' },
  h1: { color: '#fff', fontSize: 32, fontWeight: '800', textAlign: 'center', letterSpacing: -0.6, marginTop: 40 },
  sub: { color: C.text, opacity: 0.8, fontSize: 17, textAlign: 'center', marginTop: 12, lineHeight: 23 },
  field: {
    alignSelf: 'stretch',
    height: 54,
    borderRadius: 10,
    backgroundColor: C.surface,
    marginTop: 36,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  input: { color: C.text, fontSize: 17, fontFamily: fontFor('400') },
  error: { color: C.danger, fontSize: 15, marginTop: 12, textAlign: 'center' },
  cta: {
    alignSelf: 'stretch',
    height: 54,
    borderRadius: 27,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  ctaText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  demoLabel: { color: C.textDim, fontSize: 15, marginTop: 40 },
  demos: { flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  chip: { paddingHorizontal: 20, height: 40, borderRadius: 20, backgroundColor: C.surface, justifyContent: 'center' },
  chipText: { color: C.text, fontSize: 15, fontWeight: '500' },
});
