import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { catalogFromM3U, catalogFromXtream, EMPTY_CATALOG, type Catalog, type XtRaw, type XtreamCreds } from './catalog';
import { cleanUrl, hash, parseM3U, type Entry } from './m3u';
import { expiredMessage, fetchAccount, fetchCatalog, isExpired, parseXtreamLink, type XtAccount } from './xtream';

/**
 * Tiny external store. Components subscribe with a selector (`useApp(s => s.x)`) and only
 * re-render when their slice changes.
 */

export interface Playlist {
  id: string;
  name: string;
  url: string;
  updatedAt?: number;
  count?: number;
  account?: XtAccount;
}

export interface Progress {
  t: number;
  d: number;
}

interface Persisted {
  playlists: Playlist[];
  activeId: string | null;
  favorites: string[];
  recents: { id: string; at: number }[];
  progress: Record<string, Progress>;
  lastEpisode: Record<string, string>;
  showAdult: boolean;
  liveCategory: string | null;
}

export type Status =
  | { state: 'idle' }
  | { state: 'loading'; progress: number | null; label: string }
  | { state: 'ready' }
  | { state: 'error'; message: string };

export interface AppState extends Persisted {
  catalog: Catalog;
  status: Status;
}

const DEFAULTS: Persisted = {
  playlists: [],
  activeId: null,
  favorites: [],
  recents: [],
  progress: {},
  lastEpisode: {},
  showAdult: false,
  liveCategory: null,
};
const STALE_MS = 12 * 60 * 60 * 1000;
const UA = 'VLC/3.0.21 LibVLC/3.0.21';

const stateFile = () => new File(Paths.document, 'kanal-state.json');
const m3uFile = (id: string) => new File(Paths.document, `playlist-${id}.m3u`);
const xtFile = (id: string) => new File(Paths.document, `xtream-${id}.json`);

function readState(): Persisted {
  try {
    const f = stateFile();
    if (f.exists) return { ...DEFAULTS, ...(JSON.parse(f.textSync()) as Partial<Persisted>) };
  } catch {}
  return DEFAULTS;
}

let state: AppState = { ...readState(), catalog: EMPTY_CATALOG, status: { state: 'idle' } };
const listeners = new Set<() => void>();

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

let writeTimer: ReturnType<typeof setTimeout> | null = null;
function persist(fn: (s: Persisted) => Partial<Persisted>) {
  set(fn(state));
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    const { playlists, activeId, favorites, recents, progress, lastEpisode, showAdult, liveCategory } = state;
    try {
      const f = stateFile();
      if (!f.exists) f.create();
      f.write(JSON.stringify({ playlists, activeId, favorites, recents, progress, lastEpisode, showAdult, liveCategory }));
    } catch {}
  }, 300);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

export const getState = () => state;
export const selectActive = (s: AppState) => s.playlists.find((p) => p.id === s.activeId) ?? null;

/** Xtream login of the active playlist, if it is one. */
export function activeCreds(): XtreamCreds | null {
  const p = selectActive(state);
  return p ? parseXtreamLink(p.url) : null;
}

// ---------------------------------------------------------------- loading

type Source = { type: 'm3u'; entries: Entry[] } | { type: 'xtream'; raw: XtRaw; creds: XtreamCreds };
let source: Source | null = null;
let loadToken = 0;

function build(src: Source) {
  return src.type === 'm3u'
    ? catalogFromM3U(src.entries, state.showAdult)
    : catalogFromXtream(src.raw, src.creds, state.showAdult);
}

async function downloadM3U(p: Playlist, onProgress: (n: number | null) => void): Promise<string> {
  const tmp = new File(Paths.cache, `dl-${p.id}-${Date.now()}.m3u`);
  await File.downloadFileAsync(p.url, tmp, {
    headers: { 'User-Agent': UA },
    idempotent: true,
    onProgress: ({ bytesWritten, totalBytes }) => onProgress(totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : null),
  });
  const text = await tmp.text();
  if (!/#EXTINF/i.test(text.slice(0, 200_000))) {
    tmp.delete();
    throw new Error("That link didn't return an M3U playlist.");
  }
  const file = m3uFile(p.id);
  if (file.exists) file.delete();
  tmp.move(file);
  return text;
}

async function fetchSource(p: Playlist, force: boolean, token: number, report: boolean): Promise<{ src: Source; fresh: boolean; account?: XtAccount }> {
  const progress = (n: number | null, label: string) => {
    if (report && token === loadToken) set({ status: { state: 'loading', progress: n, label } });
  };
  const creds = parseXtreamLink(p.url);
  if (creds) {
    const file = xtFile(p.id);
    if (!force && file.exists) {
      progress(null, 'Loading your channels…');
      return { src: { type: 'xtream', raw: JSON.parse(await file.text()) as XtRaw, creds }, fresh: false };
    }
    progress(0, 'Signing in…');
    const account = await fetchAccount(creds);
    if (isExpired(account)) {
      // keep whatever we cached; an expired account answers with empty lists
      persist((s) => ({ playlists: s.playlists.map((x) => (x.id === p.id ? { ...x, account } : x)) }));
      if (file.exists) return { src: { type: 'xtream', raw: JSON.parse(await file.text()) as XtRaw, creds }, fresh: false, account };
      throw new Error(expiredMessage(account));
    }
    progress(0.05, 'Downloading catalogue…');
    const raw = await fetchCatalog(creds, (n) => progress(0.05 + n * 0.9, 'Downloading catalogue…'));
    try {
      if (file.exists) file.delete();
      file.create();
      file.write(JSON.stringify(raw));
    } catch {}
    return { src: { type: 'xtream', raw, creds }, fresh: true, account };
  }

  const file = m3uFile(p.id);
  let text: string;
  let fresh = false;
  if (!force && file.exists) {
    progress(null, 'Loading your channels…');
    text = await file.text();
  } else {
    progress(0, 'Downloading playlist…');
    let last = -1;
    text = await downloadM3U(p, (n) => {
      const pct = n == null ? -1 : Math.floor(n * 100);
      if (pct !== last) {
        last = pct;
        progress(n, 'Downloading playlist…');
      }
    });
    fresh = true;
  }
  progress(null, 'Reading playlist…');
  return { src: { type: 'm3u', entries: await parseM3U(text) }, fresh };
}

async function load(p: Playlist, force: boolean) {
  const token = ++loadToken;
  try {
    const { src, fresh, account } = await fetchSource(p, force, token, true);
    if (token !== loadToken) return;
    const catalog = await build(src);
    if (token !== loadToken) return;
    source = src;
    set({ catalog, status: { state: 'ready' } });
    const count = catalog.byId.size;
    persist((s) => ({
      playlists: s.playlists.map((x) =>
        x.id === p.id ? { ...x, count, account: account ?? x.account, updatedAt: fresh || !x.updatedAt ? Date.now() : x.updatedAt } : x,
      ),
    }));

    // refresh a stale cache quietly in the background
    if (!fresh && p.updatedAt && Date.now() - p.updatedAt > STALE_MS) {
      fetchSource(p, true, token, false)
        .then(async (r) => {
          if (token !== loadToken) return;
          const next = await build(r.src);
          if (token !== loadToken) return;
          source = r.src;
          set({ catalog: next });
          persist((s) => ({
            playlists: s.playlists.map((x) =>
              x.id === p.id ? { ...x, count: next.byId.size, account: r.account ?? x.account, updatedAt: Date.now() } : x,
            ),
          }));
        })
        .catch(() => {});
    } else if (parseXtreamLink(p.url) && !account) {
      // keep the account info (expiry, connections) current
      fetchAccount(parseXtreamLink(p.url)!)
        .then((acc) => persist((s) => ({ playlists: s.playlists.map((x) => (x.id === p.id ? { ...x, account: acc } : x)) })))
        .catch(() => {});
    }
  } catch (e) {
    if (token !== loadToken) return;
    const msg = e instanceof Error ? e.message : String(e);
    set({ status: { state: 'error', message: /abort/i.test(msg) ? 'The provider took too long to answer.' : msg } });
  }
}

function loadActive(force = false) {
  const active = selectActive(state);
  if (!active) {
    loadToken++;
    source = null;
    set({ catalog: EMPTY_CATALOG, status: { state: 'idle' } });
    return Promise.resolve();
  }
  return load(active, force);
}

let booted = false;
export function boot() {
  if (booted) return;
  booted = true;
  loadActive();
}

// ---------------------------------------------------------------- actions

export async function addPlaylist(name: string, rawUrl: string) {
  const url = cleanUrl(rawUrl);
  if (!/^https?:\/\//i.test(url)) throw new Error('Enter a link that starts with http:// or https://');
  const id = hash(url + Date.now());
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {}
  const p: Playlist = { id, name: name.trim() || host, url };
  persist((s) => ({ playlists: [...s.playlists, p], activeId: id, liveCategory: null }));
  loadActive();
}

export function removePlaylist(id: string) {
  for (const f of [m3uFile(id), xtFile(id)]) {
    try {
      if (f.exists) f.delete();
    } catch {}
  }
  const wasActive = state.activeId === id;
  persist((s) => {
    const playlists = s.playlists.filter((p) => p.id !== id);
    return { playlists, activeId: s.activeId === id ? (playlists[0]?.id ?? null) : s.activeId };
  });
  if (wasActive) loadActive();
}

export function setActive(id: string) {
  if (state.activeId === id) return;
  persist(() => ({ activeId: id, liveCategory: null }));
  loadActive();
}

export const refresh = () => loadActive(true);

export async function setShowAdult(on: boolean) {
  persist(() => ({ showAdult: on }));
  if (source) set({ catalog: await build(source) });
}

export const setLiveCategory = (id: string) => persist(() => ({ liveCategory: id }));

export function toggleFavorite(itemId: string) {
  persist((s) => ({
    favorites: s.favorites.includes(itemId) ? s.favorites.filter((x) => x !== itemId) : [itemId, ...s.favorites],
  }));
}

export function markWatched(itemId: string, episodeId?: string) {
  persist((s) => ({
    recents: [{ id: itemId, at: Date.now() }, ...s.recents.filter((r) => r.id !== itemId)].slice(0, 40),
    lastEpisode: episodeId ? { ...s.lastEpisode, [itemId]: episodeId } : s.lastEpisode,
  }));
}

export function saveProgress(streamId: string, t: number, d: number) {
  if (!(d > 0) || !(t >= 0)) return;
  persist((s) => {
    const progress = { ...s.progress };
    if (t < 20 || t > d - 60) delete progress[streamId];
    else progress[streamId] = { t: Math.round(t), d: Math.round(d) };
    return { progress };
  });
}

export const clearRecents = () => persist(() => ({ recents: [], progress: {} }));

export const DEMO_PLAYLISTS = [
  { name: 'Sweden', url: 'https://iptv-org.github.io/iptv/countries/se.m3u' },
  { name: 'News', url: 'https://iptv-org.github.io/iptv/categories/news.m3u' },
  { name: 'Movies', url: 'https://iptv-org.github.io/iptv/categories/movies.m3u' },
];
