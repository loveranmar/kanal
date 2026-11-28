import { fetch as expoFetch } from 'expo/fetch';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { engineHtml } from '@/lib/engine/page';

export type EngineEvent =
  | { type: 'ready'; d?: number }
  | { type: 'time'; t: number; d: number }
  | { type: 'buffering' }
  | { type: 'ended' }
  | { type: 'fullscreen'; on: boolean }
  | { type: 'unsupported'; reason: string; codec?: string }
  | { type: 'warning'; message: string }
  | { type: 'error'; message: string };

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

let cachedHtml: string | null = null;
const html = () => (cachedHtml ??= engineHtml());

/**
 * Follow redirects natively first, so the engine page can be served from the media server's
 * own origin: same-origin requests need no CORS headers, whatever the provider sends.
 */
async function resolveMedia(url: string, headers?: Record<string, string>) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await expoFetch(url, { headers: { 'User-Agent': UA, ...headers, Range: 'bytes=0-1' }, signal: ctrl.signal });
    const status = res.status;
    const finalUrl = res.url || url;
    ctrl.abort();
    return { url: finalUrl, status };
  } catch {
    return { url, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

function originOf(url: string) {
  const m = /^(https?:\/\/[^/?#]+)/i.exec(url);
  return m ? m[1] + '/' : undefined;
}

export function EnginePlayer({
  url,
  headers,
  start,
  onEvent,
}: {
  url: string;
  headers?: Record<string, string>;
  start?: number;
  onEvent: (e: EngineEvent) => void;
}) {
  const [resolved, setResolved] = useState<{ url: string; for: string } | null>(null);

  useEffect(() => {
    let alive = true;
    resolveMedia(url, headers).then((r) => {
      if (!alive) return;
      if (r.status >= 400) {
        onEvent({ type: 'error', message: `HTTP ${r.status}` });
        return;
      }
      setResolved({ url: r.url, for: url });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const injected = useMemo(() => {
    if (!resolved) return '';
    const cfg = { url: resolved.url, headers: stripForbidden(headers), start: start ?? 0 };
    return `window.__CFG=${JSON.stringify(cfg)};true;`;
    // start is only read once per file
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved]);

  if (!resolved || resolved.for !== url) return <View style={styles.fill} />;

  return (
    <WebView
      key={resolved.url}
      source={{ html: html(), baseUrl: originOf(resolved.url) }}
      injectedJavaScriptBeforeContentLoaded={injected}
      onMessage={(e: WebViewMessageEvent): void => {
        try {
          onEvent(JSON.parse(e.nativeEvent.data) as EngineEvent);
        } catch {}
      }}
      originWhitelist={['*']}
      userAgent={headers?.['User-Agent'] ?? UA}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      allowsPictureInPictureMediaPlayback
      allowsAirPlayForMediaPlayback={false}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      javaScriptEnabled
      style={styles.fill}
      containerStyle={styles.fill}
      onContentProcessDidTerminate={() => onEvent({ type: 'error', message: 'The player stopped unexpectedly.' })}
    />
  );
}

/** Browsers refuse to let pages set these; the WebView's userAgent prop covers User-Agent. */
function stripForbidden(h?: Record<string, string>) {
  if (!h) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (!/^(user-agent|referer|origin|cookie|host)$/i.test(k)) out[k] = v;
  return out;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
});
