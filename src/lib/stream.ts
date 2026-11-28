import type { VideoSource } from 'expo-video';
import { Linking } from 'react-native';

import type { Kind, Stream } from './catalog';
import { extOf } from './m3u';

/**
 * Ordered list of sources to try for one stream.
 *
 * iOS (AVPlayer) cannot play a raw MPEG-TS stream, which is what Xtream panels serve at
 * `/live/user/pass/123.ts` and at the short form `/user/pass/123`. The same panels serve real HLS at
 * `/live/user/pass/123.m3u8` (usually via a redirect to an extensionless playlist), so that is
 * tried first. The original URL stays as the last resort.
 */
export function streamCandidates(stream: Stream, kind: Kind, meta: { title: string; artwork?: string }): VideoSource[] {
  const { url, headers } = stream;
  const ext = extOf(url);
  const make = (uri: string, contentType: 'hls' | 'auto' | 'progressive'): VideoSource => ({
    uri,
    contentType,
    headers,
    metadata: { title: meta.title, artwork: meta.artwork },
  });

  if (ext === 'm3u8' || ext === 'm3u') return [make(url, 'hls')];

  if (kind === 'live') {
    const out: VideoSource[] = [];
    const xtream = xtreamHls(url);
    if (xtream) out.push(make(xtream, 'hls'));
    else if (ext === 'ts') out.push(make(swapExt(url, 'm3u8'), 'hls'));
    out.push(make(url, 'auto'));
    return out;
  }

  return [make(url, ext ? 'progressive' : 'auto')];
}

/** `…/[live/]user/pass/123[.ts]` → `…/live/user/pass/123.m3u8`, or null if the URL isn't that shape. */
function xtreamHls(url: string): string | null {
  const m = /^(https?:\/\/[^/?#]+)([^?#]*)([?#].*)?$/i.exec(url);
  if (!m) return null;
  const [, origin, path, rest = ''] = m;
  const p = /^(.*?)\/(?:live\/)?([^/]+)\/([^/]+)\/(\d+)(?:\.(?:ts|m3u8))?$/i.exec(path);
  if (!p) return null;
  const [, prefix, user, pass, id] = p;
  return `${origin}${prefix}/live/${user}/${pass}/${id}.m3u8${rest}`;
}

function swapExt(url: string, ext: string) {
  const i = url.search(/[?#]/);
  const [base, rest] = i < 0 ? [url, ''] : [url.slice(0, i), url.slice(i)];
  return base.replace(/\.[A-Za-z0-9]+$/, `.${ext}`) + rest;
}

// ------------------------------------------------------------------ external players

export const EXTERNAL_PLAYERS = [
  {
    name: 'VLC',
    url: (u: string) => `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(u)}`,
    store: 'https://apps.apple.com/app/id650377962',
  },
  {
    name: 'Infuse',
    url: (u: string) => `infuse://x-callback-url/play?url=${encodeURIComponent(u)}`,
    store: 'https://apps.apple.com/app/id1136220934',
  },
] as const;

export async function openExternal(player: (typeof EXTERNAL_PLAYERS)[number], streamUrl: string) {
  try {
    await Linking.openURL(player.url(streamUrl));
  } catch {
    await Linking.openURL(player.store).catch(() => {});
  }
}

// ------------------------------------------------------------------ errors

export type FailKind = 'refused' | 'busy' | 'missing' | 'network' | 'format' | 'expired' | 'other';

/** Classify AVPlayer / HTTP failures so the player knows whether to wait, retry or move on. */
export function classifyError(message = ''): FailKind {
  if (/\b451\b|expired/i.test(message)) return 'expired';
  if (/-1013|\b407\b|\b401\b|\b403\b|authentication/i.test(message)) return 'refused';
  if (/\b503\b|\b502\b|\b504\b|-1001|timed out|too long|unavailable/i.test(message)) return 'busy';
  if (/\b404\b|-1100|\b551\b|not found/i.test(message)) return 'missing';
  if (/-1009|-1004|-1005|offline|connection was lost|could not connect/i.test(message)) return 'network';
  return 'other';
}
