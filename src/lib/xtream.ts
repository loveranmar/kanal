/**
 * Xtream Codes client. Providers hand out `get.php?username=…&password=…` links as "your M3U",
 * but the same account answers the `player_api.php` catalogue API, which is far smaller than the
 * flat playlist, groups series into shows and carries posters, backdrops and plots.
 */
import type { Episode, XtRaw, XtreamCreds } from './catalog';

const UA = 'VLC/3.0.21 LibVLC/3.0.21';

export function parseXtreamLink(url: string): XtreamCreds | null {
  // short form some panels hand out: http://host/playlist/USER/PASS/m3u_plus
  const short = /^(https?:\/\/[^/?#]+)\/playlist\/([^/?#]+)\/([^/?#]+)\/m3u/i.exec(url.trim());
  if (short) return { server: short[1], username: decodeURIComponent(short[2]), password: decodeURIComponent(short[3]) };
  const m = /^(https?:\/\/[^/?#]+)([^?#]*?)\/(?:get|player_api)\.php\?([^#]*)/i.exec(url.trim());
  if (!m) return null;
  const params = new Map<string, string>();
  for (const pair of m[3].split('&')) {
    const i = pair.indexOf('=');
    if (i <= 0) continue;
    try {
      params.set(pair.slice(0, i).toLowerCase(), decodeURIComponent(pair.slice(i + 1)));
    } catch {
      params.set(pair.slice(0, i).toLowerCase(), pair.slice(i + 1));
    }
  }
  const username = params.get('username');
  const password = params.get('password');
  if (!username || !password) return null;
  return { server: m[1] + m[2], username, password };
}

function api(c: XtreamCreds, action?: string, extra = '') {
  const q = `username=${encodeURIComponent(c.username)}&password=${encodeURIComponent(c.password)}`;
  return `${c.server}/player_api.php?${q}${action ? `&action=${action}` : ''}${extra}`;
}

async function getJson<T>(url: string, timeoutMs = 60_000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`The provider answered ${res.status}.`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export interface XtAccount {
  status?: string;
  expires?: number;
  maxConnections?: number;
  trial?: boolean;
}

export function isExpired(a?: XtAccount): boolean {
  if (!a) return false;
  return /expired|disabled|banned/i.test(a.status ?? '') || (!!a.expires && a.expires < Date.now());
}

export function expiredMessage(a: XtAccount): string {
  const when = a.expires ? ` on ${new Date(a.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : '';
  return `Your ${a.trial ? 'trial' : 'subscription'} ended${when}. Renew it with your TV provider to keep watching.`;
}

export async function fetchAccount(c: XtreamCreds): Promise<XtAccount> {
  const j = await getJson<{ user_info?: Record<string, unknown> }>(api(c), 20_000);
  const u = j.user_info;
  if (!u || String(u.auth) === '0') throw new Error('The provider rejected this username or password.');
  return {
    status: u.status ? String(u.status) : undefined,
    expires: u.exp_date ? Number(u.exp_date) * 1000 : undefined,
    maxConnections: u.max_connections ? Number(u.max_connections) : undefined,
    trial: String(u.is_trial) === '1',
  };
}

export async function fetchCatalog(c: XtreamCreds, onProgress: (n: number) => void): Promise<XtRaw> {
  let done = 0;
  const tick = <T,>(p: Promise<T>) =>
    p.then((v) => {
      onProgress(++done / 6);
      return v;
    });
  const asArray = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  const [liveCategories, vodCategories, seriesCategories, live, vod, series] = await Promise.all([
    tick(getJson(api(c, 'get_live_categories'))),
    tick(getJson(api(c, 'get_vod_categories'))),
    tick(getJson(api(c, 'get_series_categories'))),
    tick(getJson(api(c, 'get_live_streams'))),
    tick(getJson(api(c, 'get_vod_streams'))),
    tick(getJson(api(c, 'get_series'))),
  ]);
  return {
    liveCategories: asArray(liveCategories),
    vodCategories: asArray(vodCategories),
    seriesCategories: asArray(seriesCategories),
    live: asArray(live),
    vod: asArray(vod),
    series: asArray(series),
  };
}

// --------------------------------------------------------------- lazily loaded details

export interface Details {
  plot?: string;
  backdrop?: string;
  genre?: string;
  cast?: string;
  director?: string;
  duration?: string;
  rating?: number;
  year?: string;
  episodes?: Episode[];
}

const detailCache = new Map<string, Promise<Details>>();

const s = (v: unknown) => (v == null ? '' : String(v)).trim();
const first = (v: unknown) => (Array.isArray(v) ? s(v[0]) : s(v));

export function fetchDetails(c: XtreamCreds, kind: 'movie' | 'series', remoteId: string): Promise<Details> {
  const key = `${c.server}|${kind}|${remoteId}`;
  let p = detailCache.get(key);
  if (!p) {
    p = (kind === 'movie' ? movieDetails(c, remoteId) : seriesDetails(c, remoteId)).catch((e) => {
      detailCache.delete(key);
      throw e;
    });
    detailCache.set(key, p);
  }
  return p;
}

async function movieDetails(c: XtreamCreds, id: string): Promise<Details> {
  const j = await getJson<{ info?: Record<string, unknown> }>(api(c, 'get_vod_info', `&vod_id=${id}`), 20_000);
  const i = j.info ?? {};
  return {
    plot: s(i.plot || i.description) || undefined,
    backdrop: first(i.backdrop_path) || undefined,
    genre: s(i.genre) || undefined,
    cast: s(i.cast || i.actors) || undefined,
    director: s(i.director) || undefined,
    duration: s(i.duration) || undefined,
    rating: parseFloat(s(i.rating)) || undefined,
    year: s(i.releasedate).slice(0, 4) || undefined,
  };
}

async function seriesDetails(c: XtreamCreds, id: string): Promise<Details> {
  const j = await getJson<{ info?: Record<string, unknown>; episodes?: Record<string, Record<string, unknown>[]> }>(
    api(c, 'get_series_info', `&series_id=${id}`),
    30_000,
  );
  const i = j.info ?? {};
  const enc = encodeURIComponent;
  const episodes: Episode[] = [];
  for (const [season, list] of Object.entries(j.episodes ?? {})) {
    for (const e of list ?? []) {
      const info = (e.info ?? {}) as Record<string, unknown>;
      const eid = s(e.id);
      const ext = s(e.container_extension).replace(/[^a-z0-9]/gi, '') || 'mp4';
      episodes.push({
        id: 'e' + eid,
        season: Number(e.season ?? season) || 1,
        episode: Number(e.episode_num) || episodes.length + 1,
        title: s(e.title),
        image: s(info.movie_image || info.cover_big) || undefined,
        plot: s(info.plot) || undefined,
        duration: s(info.duration) || undefined,
        stream: { id: 'e' + eid, url: `${c.server}/series/${enc(c.username)}/${enc(c.password)}/${eid}.${ext}` },
      });
    }
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return {
    plot: s(i.plot) || undefined,
    backdrop: first(i.backdrop_path) || undefined,
    genre: s(i.genre) || undefined,
    cast: s(i.cast) || undefined,
    director: s(i.director) || undefined,
    rating: parseFloat(s(i.rating)) || undefined,
    year: s(i.releaseDate || i.release_date).slice(0, 4) || undefined,
    episodes,
  };
}
