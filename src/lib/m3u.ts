/**
 * M3U / M3U8 playlist parser.
 *
 * Mechanism modelled on how mature IPTV players handle real-world playlists:
 *  - one left-to-right scan for `key="value"` attributes (no per-key re-scans, no suffix mismatches)
 *  - the display name is everything after the first comma that sits OUTSIDE a quoted value
 *  - per-channel HTTP headers from `#EXTVLCOPT:http-*`, `#EXTHTTP:{json}`,
 *    `#KODIPROP:…stream_headers=` and the `url|User-Agent=…&Referer=…` pipe suffix
 *  - VOD detection: an explicit `type` / `tvg-type` tag wins, then the Xtream path
 *    (`/movie/`, `/series/`), then a single-file video extension (mp4, mkv, …)
 */

export type Kind = 'live' | 'movie' | 'series';

export interface Entry {
  id: string;
  name: string;
  url: string;
  logo?: string;
  group: string;
  kind: Kind;
  headers?: Record<string, string>;
  season?: number;
  episode?: number;
}

/** 53-bit string hash (cyrb53), base36. Stable ids for favourites and history. */
export function hash(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const VIDEO_EXT = new Set(['mp4', 'm4v', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'mpg', 'mpeg']);
const CANONICAL: Record<string, string> = {
  'user-agent': 'User-Agent',
  referer: 'Referer',
  referrer: 'Referer', // VLC spells it `http-referrer`
  origin: 'Origin',
  cookie: 'Cookie',
  authorization: 'Authorization',
  'x-forwarded-for': 'X-Forwarded-For',
};
const RESERVED = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'range']);

export const EPISODE_RE = /S(\d{1,2})\s*[._-]?\s*E(\d{1,3})/i;

function headerName(raw: string): string | null {
  const name = raw.trim();
  if (!name || /[:\r\n]/.test(name)) return null;
  const lower = name.toLowerCase();
  if (RESERVED.has(lower)) return null;
  return CANONICAL[lower] ?? name;
}

function safeDecode(v: string): string {
  if (v.indexOf('%') < 0 && v.indexOf('+') < 0) return v;
  try {
    return decodeURIComponent(v.replace(/\+/g, ' '));
  } catch {
    return v;
  }
}

/** `User-Agent=Foo&Referer=Bar` → header map. */
function ampersandHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of raw.trim().split('&')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = headerName(pair.slice(0, eq));
    const value = safeDecode(pair.slice(eq + 1)).trim();
    if (name && value) out[name] = value;
  }
  return out;
}

function attrs(line: string): Record<string, string> {
  const map: Record<string, string> = {};
  let eq = line.indexOf('="');
  while (eq >= 0) {
    const end = line.indexOf('"', eq + 2);
    if (end < 0) break;
    let start = eq;
    while (start > 0 && /[A-Za-z0-9_-]/.test(line[start - 1])) start--;
    if (start < eq) {
      const v = line.slice(eq + 2, end).trim();
      if (v) map[line.slice(start, eq)] = v;
    }
    eq = line.indexOf('="', end + 1);
  }
  return map;
}

function displayName(line: string, a: Record<string, string>): string {
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ',' && !inQuote) return line.slice(i + 1).trim() || a['tvg-name'] || '';
  }
  const last = line.lastIndexOf(',');
  return (last >= 0 ? line.slice(last + 1).trim() : '') || a['tvg-name'] || '';
}

function directiveHeaders(line: string): Record<string, string> | null {
  if (line.startsWith('#EXTVLCOPT:')) {
    const opt = line.slice(11).trim();
    const eq = opt.indexOf('=');
    if (eq <= 0) return null;
    const key = opt.slice(0, eq).trim().toLowerCase();
    if (!key.startsWith('http-')) return null; // other VLC options are player settings
    const name = headerName(key.slice(5));
    const value = opt.slice(eq + 1).trim().replace(/^"|"$/g, '');
    return name && value ? { [name]: value } : null;
  }
  if (line.startsWith('#EXTHTTP:')) {
    try {
      const json = JSON.parse(line.slice(9).trim()) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(json)) {
        const name = headerName(k);
        const value = String(v ?? '').trim();
        if (name && value) out[name] = value;
      }
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }
  if (line.startsWith('#KODIPROP:')) {
    const prop = line.slice(10).trim();
    const eq = prop.indexOf('=');
    const key = eq > 0 ? prop.slice(0, eq).trim().toLowerCase() : '';
    if (/\.(stream_headers?|manifest_headers)$/.test(key)) {
      const h = ampersandHeaders(prop.slice(eq + 1));
      return Object.keys(h).length ? h : null;
    }
  }
  return null;
}

/** Index of a `|Header=…` suffix on a URL line, or -1. Only counts after the scheme. */
function pipeAt(line: string): number {
  const pipe = line.indexOf('|');
  if (pipe <= 0) return -1;
  const scheme = line.indexOf('://');
  return scheme >= 0 && scheme < pipe && line.indexOf('=', pipe) > pipe ? pipe : -1;
}

/** Path of an http(s)/file URL with query and fragment stripped; null for rtmp/udp/etc. */
export function urlPath(url: string): string | null {
  const cut = url.search(/[?#]/);
  const bare = cut < 0 ? url : url.slice(0, cut);
  const s = bare.indexOf('://');
  if (s < 0) return bare;
  if (!['http', 'https', 'file'].includes(bare.slice(0, s).toLowerCase())) return null;
  const p = bare.indexOf('/', s + 3);
  return p < 0 ? '' : bare.slice(p);
}

export function extOf(url: string): string {
  const path = urlPath(url);
  if (!path) return '';
  const seg = path.slice(path.lastIndexOf('/') + 1);
  const dot = seg.lastIndexOf('.');
  return dot > 0 ? seg.slice(dot + 1).toLowerCase() : '';
}

function classify(type: string | undefined, tvgType: string | undefined, url: string, name: string): Kind {
  const tag = (type || tvgType || '').toLowerCase();
  if (tag === 'series') return 'series';
  if (tag === 'movie' || tag === 'vod') return EPISODE_RE.test(name) ? 'series' : 'movie';
  if (tag === 'live') return 'live';
  const path = (urlPath(url) ?? '').toLowerCase();
  if (path.includes('/series/')) return 'series';
  if (path.includes('/movie/') || path.includes('/movies/')) return 'movie';
  if (VIDEO_EXT.has(extOf(url))) return EPISODE_RE.test(name) ? 'series' : 'movie';
  return 'live';
}

/** Yield to the event loop every ~12 ms so the UI keeps animating during big parses. */
export function makeYielder(budgetMs = 12) {
  let t = Date.now();
  return async () => {
    if (Date.now() - t < budgetMs) return;
    await new Promise((r) => setTimeout(r, 0));
    t = Date.now();
  };
}

export async function parseM3U(text: string): Promise<Entry[]> {
  const maybeYield = makeYielder();
  let lines = 0;
  const out: Entry[] = [];
  const seen = new Map<string, number>();
  let pending: { name: string; logo?: string; group: string; type?: string; tvgType?: string } | null = null;
  let headers: Record<string, string> | null = null;
  let pos = 0;
  const n = text.length;
  let first = true;

  while (pos < n) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = n;
    let line = text.slice(pos, end);
    pos = end + 1;
    if ((++lines & 2047) === 0) await maybeYield();
    if (first) {
      first = false;
      if (line.charCodeAt(0) === 0xfeff) line = line.slice(1);
    }
    line = line.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      const a = attrs(line);
      headers = null; // a new entry starts
      pending = {
        name: displayName(line, a),
        logo: a['tvg-logo'],
        group: a['group-title'] || '',
        type: a['type'],
        tvgType: a['tvg-type'],
      };
    } else if (line[0] === '#') {
      if (line.startsWith('#EXTGRP:') && pending && !pending.group) {
        pending.group = line.slice(8).trim();
        continue;
      }
      const h = directiveHeaders(line);
      if (h) headers = { ...(headers ?? {}), ...h };
    } else {
      const pipe = pipeAt(line);
      const url = pipe > 0 ? line.slice(0, pipe) : line;
      if (pipe > 0) {
        const h = ampersandHeaders(line.slice(pipe + 1));
        if (Object.keys(h).length) headers = { ...(headers ?? {}), ...h };
      }
      const p = pending;
      if (p && p.name) {
        const kind = classify(p.type, p.tvgType, url, p.name);
        const group = !p.group || /^undefined$/i.test(p.group) ? 'Other' : p.group.replace(/\s*;\s*/g, ' · ');
        const base = hash(`${kind}|${group}|${p.name}`);
        const dup = seen.get(base) ?? 0;
        seen.set(base, dup + 1);
        const entry: Entry = {
          id: dup ? `${base}~${dup}` : base,
          name: p.name,
          url,
          logo: p.logo,
          group,
          kind,
        };
        if (headers) entry.headers = headers;
        if (kind === 'series') {
          const m = EPISODE_RE.exec(p.name);
          if (m) {
            entry.season = Number(m[1]);
            entry.episode = Number(m[2]);
          }
        }
        out.push(entry);
      }
      pending = null;
      headers = null;
    }
  }
  return out;
}

/** Undo HTML-escaped `&amp;` that links copied from a web page carry. */
export function cleanUrl(url: string): string {
  return url.trim().replace(/&amp;/gi, '&');
}

/** Is this an Xtream `get.php?username=…&password=…` link dressed up as an M3U? */
export function isXtreamLink(url: string): boolean {
  return /\/get\.php\?/i.test(url) && /[?&]username=/i.test(url) && /[?&]password=/i.test(url);
}
