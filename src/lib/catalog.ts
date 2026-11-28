/**
 * Unified catalogue model. Both sources (a plain M3U, or an Xtream account) end up here:
 * categories per kind, items with their streams, and a few curated home rows.
 */
import { EPISODE_RE, extOf, hash, makeYielder, type Entry } from './m3u';

export type Kind = 'live' | 'movie' | 'series';

export interface Stream {
  id: string;
  url: string;
  headers?: Record<string, string>;
  /** Quality label for channel variants (HD, FHD, 4K, SD). */
  label?: string;
}

export interface Episode {
  id: string;
  season: number;
  episode: number;
  title: string;
  image?: string;
  plot?: string;
  duration?: string;
  stream: Stream;
}

export interface Item {
  id: string;
  kind: Kind;
  name: string;
  search: string;
  categoryId: string;
  image?: string;
  backdrop?: string;
  plot?: string;
  year?: string;
  rating?: number;
  genre?: string;
  added?: number;
  adult: boolean;
  /** Live: quality variants, best first. Movie: the file. Series: empty. */
  streams: Stream[];
  /** Xtream series/movie id, for lazily fetched details. */
  remoteId?: string;
  /** M3U series: episodes are known up-front. */
  episodes?: Episode[];
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  items: Item[];
  adult: boolean;
  preferred: boolean;
}

export interface Catalog {
  byId: Map<string, Item>;
  categories: Record<Kind, Category[]>;
  categoryById: Map<string, Category>;
  hero: Item[];
  /** Items per kind, newest first when the source has dates. */
  newest: Record<Kind, Item[]>;
}

export const EMPTY_CATALOG: Catalog = {
  byId: new Map(),
  categories: { live: [], movie: [], series: [] },
  categoryById: new Map(),
  hero: [],
  newest: { live: [], movie: [], series: [] },
};

// ------------------------------------------------------------------ name helpers

const ADULT_RE = /\b(adult|adults|xxx|porn|18\s*\+|\+\s*18)\b|18\+|for adults/i;
/** Fake "channels" providers use as headings (`-= Sweden =-`, `#####`) or notices. */
const SEPARATOR_RE = /^\s*[-=#*~_|•]{2,}|reload your playlist/i;
const COUNTRY_PREFIX_RE = /^\s*(\|[A-Z0-9]{2,4}\|\s*|[A-Z]{2,3}\s?[|:]\s+|[A-Z]{2}\s-\s|\[[A-Z]{2,3}\]\s*)/;
const QUALITY_WORDS = /\b(UHD|FHD|HD|SD|HEVC|H\.?26[45]|4K|8K|1080P?|720P?|50\s?FPS|60\s?FPS|RAW|BACKUP)\b/gi;
const QUALITY_SUP = /[ᴴᴰᵁᶠˢᴿᴬᵂ]+/g;

/** Display name for a category: drop `[Multi-Sub]`-style tags and padding. */
export function categoryLabel(raw: string): string {
  const s = raw.replace(/\s*\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
  return s || raw.trim();
}

/** Clean labels, but keep the original text where cleaning would make two categories look the same. */
function uniqueLabels(names: string[]): string[] {
  const clean = names.map(categoryLabel);
  const seen = new Map<string, number>();
  clean.forEach((c) => seen.set(c.toLowerCase(), (seen.get(c.toLowerCase()) ?? 0) + 1));
  return clean.map((c, i) => ((seen.get(c.toLowerCase()) ?? 0) > 1 ? names[i].replace(/\s{2,}/g, ' ').trim() : c));
}

/** Movie/series title cleanup: pull out the year, drop tags like `[KIDS]` and country prefixes. */
export function cleanTitle(raw: string): { name: string; year?: string } {
  let s = raw.replace(COUNTRY_PREFIX_RE, '');
  let year: string | undefined;
  const m =
    /[[(]((?:19|20)\d{2})[\])]/.exec(s) || /\s[-–]\s((?:19|20)\d{2})\s*$/.exec(s) || /\s((?:19|20)\d{2})\s*$/.exec(s);
  if (m && m.index > 0) {
    year = m[1];
    s = s.slice(0, m.index) + s.slice(m.index + m[0].length);
  }
  s = s
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*\((?:\d{3,4}p|4K|UHD|FHD|HD|SD|Multi[- ]?Sub|ENG|SWE)\)/gi, '')
    .replace(/[\s\-–:|]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { name: s || raw.trim(), year };
}

function qualityOf(name: string): string {
  if (/\b(UHD|4K|8K)\b|ᵁᴴᴰ/i.test(name)) return '4K';
  if (/\bFHD\b|1080|ᶠᴴᴰ/i.test(name)) return 'FHD';
  if (/\bHD\b|720|ᴴᴰ/i.test(name)) return 'HD';
  if (/\bSD\b|ˢᴰ/i.test(name)) return 'SD';
  return '';
}
const QUALITY_RANK: Record<string, number> = { HD: 0, FHD: 1, '': 2, '4K': 3, SD: 4 };

function channelBase(name: string): string {
  return name
    .replace(COUNTRY_PREFIX_RE, '')
    .replace(QUALITY_SUP, '')
    .replace(/\s*\[(B|BACKUP|ALT)\]\s*/gi, ' ')
    .replace(/\s*\((?:\d{3,4}[pi]|4K|UHD|FHD|HD|SD)\)/gi, '')
    .replace(QUALITY_WORDS, '')
    .replace(/\s*\[[^\]]*\]\s*$/g, '')
    .replace(/[\s\-–|:]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Merge quality variants of the same channel (`AIK SE`, `AIK HD SE`) into one item, and drop
 * words every channel in the category repeats (`Allsvenskan … SE` → `AIK`).
 */
function buildChannels(categoryId: string, categoryName: string, raw: { stream: Stream; name: string; logo?: string; adult: boolean }[]): Item[] {
  const groups = new Map<string, { name: string; logo?: string; adult: boolean; streams: Stream[] }>();
  for (const r of raw) {
    if (SEPARATOR_RE.test(r.name)) continue;
    const base = channelBase(r.name) || r.name.trim();
    const key = base.toLowerCase();
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { name: base, logo: r.logo, adult: r.adult, streams: [] }));
    if (!g.logo && r.logo) g.logo = r.logo;
    g.streams.push({ ...r.stream, label: qualityOf(r.name) });
  }
  const list = [...groups.values()];

  // Drop words the category name already says (`Allsvenskan AIK SE` in "Allsvenskan & Superettan SE"
  // → `AIK`), when at least three channels repeat them.
  if (list.length >= 3) {
    const cat = tokens(categoryName);
    const strip = (pick: (w: string[]) => string, cut: (name: string, word: string) => string, countryTag = false) => {
      const counts = new Map<string, number>();
      for (const g of list) {
        const w = g.name.split(' ');
        if (w.length > 1) counts.set(pick(w), (counts.get(pick(w)) ?? 0) + 1);
      }
      for (const g of list) {
        const w = g.name.split(' ');
        const word = pick(w);
        const known = cat.includes(` ${word.toLowerCase()} `) || (countryTag && /^[A-Z]{2,3}$/.test(word));
        if (w.length > 1 && (counts.get(word) ?? 0) >= 3 && known) g.name = cut(g.name, word);
      }
    };
    strip((w) => w[0], (n, word) => n.slice(word.length).trim());
    // trailing words, including a country tag every channel repeats (`SVT1 SE` → `SVT1`)
    strip((w) => w[w.length - 1], (n, word) => n.slice(0, n.length - word.length).trim(), true);
  }

  return list.map((g) => {
    g.streams.sort((a, b) => (QUALITY_RANK[a.label ?? ''] ?? 2) - (QUALITY_RANK[b.label ?? ''] ?? 2));
    return {
      id: 'c' + g.streams[0].id,
      kind: 'live' as const,
      name: g.name,
      search: g.name.toLowerCase(),
      categoryId,
      image: g.logo,
      adult: g.adult,
      streams: g.streams,
    };
  });
}

// ------------------------------------------------------------------ locale preference

/** Whole words (or phrases) that mark a category as local to the viewer's region. */
const REGION_WORDS: Record<string, string[]> = {
  SE: ['se', 'sweden', 'sverige', 'svensk', 'svenska', 'swedish', 'nordic', 'barn'],
  NO: ['no', 'norway', 'norge', 'norsk', 'nordic'],
  DK: ['dk', 'denmark', 'danmark', 'dansk', 'danske', 'nordic'],
  FI: ['fi', 'finland', 'suomi', 'suomalainen', 'nordic'],
  DE: ['de', 'germany', 'deutsch', 'deutschland'],
  GB: ['uk', 'united kingdom', 'british', 'english', 'britbox'],
  US: ['us', 'usa', 'english', 'american'],
  NL: ['nl', 'netherlands', 'nederland', 'dutch'],
  FR: ['fr', 'france', 'french', 'français'],
  ES: ['es', 'spain', 'españa', 'spanish'],
  IT: ['it', 'italy', 'italia', 'italian'],
  PL: ['pl', 'poland', 'polska', 'polish'],
};

let regionOverride: string | null = null;
/** For tests: pretend the device is in this region. */
export const setRegion = (r: string | null) => (regionOverride = r);

function regionWords(): string[] {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = regionOverride ?? /[-_]([A-Z]{2})\b/.exec(loc)?.[1] ?? '';
    return REGION_WORDS[region] ?? REGION_WORDS.GB;
  } catch {
    return REGION_WORDS.GB;
  }
}

const tokens = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

function isPreferred(name: string, words: string[]) {
  const n = tokens(name);
  return words.some((w) => n.includes(` ${w} `));
}

// ------------------------------------------------------------------ assembly

function finish(categories: Category[]): Catalog {
  const byId = new Map<string, Item>();
  const categoryById = new Map<string, Category>();
  const out: Record<Kind, Category[]> = { live: [], movie: [], series: [] };
  for (const c of categories) {
    if (!c.items.length) continue;
    categoryById.set(c.id, c);
    out[c.kind].push(c);
    for (const it of c.items) if (!byId.has(it.id)) byId.set(it.id, it);
  }
  // preferred (local) categories first, otherwise provider order
  for (const k of ['live', 'movie', 'series'] as Kind[]) {
    out[k] = out[k].map((c, i) => [c, i] as const).sort((a, b) => Number(b[0].preferred) - Number(a[0].preferred) || a[1] - b[1]).map(([c]) => c);
  }

  const newest: Record<Kind, Item[]> = { live: [], movie: [], series: [] };
  for (const k of ['live', 'movie', 'series'] as Kind[]) {
    const all = out[k].filter((c) => !c.adult).flatMap((c) => c.items);
    const dated = all.some((i) => i.added);
    newest[k] = dated ? [...all].sort((a, b) => (b.added ?? 0) - (a.added ?? 0)) : all;
  }
  return { byId, categories: out, categoryById, hero: pickHero(newest, out), newest };
}

/** Six featured titles, stable for the day: recent movies & series with artwork, else channels. */
function pickHero(newest: Record<Kind, Item[]>, cats: Record<Kind, Category[]>): Item[] {
  const day = Math.floor(Date.now() / 86_400_000);
  const score = (i: Item) => parseInt(hash(i.id, day).slice(-6), 36);
  const pref = [...cats.movie, ...cats.series].filter((c) => c.preferred && !c.adult).flatMap((c) => c.items.slice(0, 40));
  let pool = [...newest.movie.slice(0, 120), ...newest.series.slice(0, 120), ...pref].filter(
    (i) => i.backdrop && (i.rating ?? 6) >= 5.5,
  );
  if (pool.length < 6) pool = [...newest.movie.slice(0, 200), ...newest.series.slice(0, 200)].filter((i) => i.image);
  if (pool.length < 6) pool = newest.live.filter((i) => i.image).slice(0, 400);
  const seen = new Set<string>();
  return pool
    .filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .map((i) => [score(i), i] as const)
    .sort((a, b) => a[0] - b[0])
    .slice(0, 6)
    .map(([, i]) => i);
}

// ------------------------------------------------------------------ M3U source

export async function catalogFromM3U(entries: Entry[], showAdult: boolean): Promise<Catalog> {
  const maybeYield = makeYielder();
  const words = regionWords();
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    let g = groups.get(e.group);
    if (!g) groups.set(e.group, (g = []));
    g.push(e);
  }

  const categories: Category[] = [];
  const groupNames = [...groups.keys()];
  const labels = new Map(uniqueLabels(groupNames).map((l, i) => [groupNames[i], l]));
  for (const [group, list] of groups) {
    await maybeYield();
    const adultCat = ADULT_RE.test(group);
    if (adultCat && !showAdult) continue;
    const counts = { live: 0, movie: 0, series: 0 };
    list.forEach((e) => counts[e.kind]++);
    const kind: Kind = counts.series >= counts.movie && counts.series > counts.live ? 'series' : counts.movie > counts.live ? 'movie' : 'live';
    const id = 'g' + hash(group);
    const label = labels.get(group) ?? group;
    let items: Item[];

    if (kind === 'live') {
      items = buildChannels(
        id,
        label,
        list.map((e) => ({ name: e.name, logo: e.logo, adult: adultCat, stream: { id: e.id, url: e.url, headers: e.headers } })),
      );
    } else {
      items = [];
      const shows = new Map<string, Item>();
      for (const e of list) {
        if (e.kind === 'series') {
          const m = EPISODE_RE.exec(e.name);
          const showRaw = (m ? e.name.slice(0, m.index) : e.name).replace(/[\s._:|-]+$/, '') || e.name;
          const { name, year } = cleanTitle(showRaw);
          const sid = 's' + hash(`${group}|${name}`);
          let show = shows.get(sid);
          if (!show) {
            show = { id: sid, kind: 'series', name, year, search: name.toLowerCase(), categoryId: id, image: e.logo, adult: adultCat, streams: [], episodes: [] };
            shows.set(sid, show);
            items.push(show);
          }
          show.image ??= e.logo;
          show.episodes!.push({
            id: e.id,
            season: e.season ?? 1,
            episode: e.episode ?? show.episodes!.length + 1,
            title: e.name,
            image: e.logo,
            stream: { id: e.id, url: e.url, headers: e.headers },
          });
        } else {
          const { name, year } = cleanTitle(e.name);
          items.push({
            id: 'm' + e.id,
            kind: 'movie',
            name,
            year,
            search: name.toLowerCase(),
            categoryId: id,
            image: e.logo,
            adult: adultCat,
            streams: [{ id: e.id, url: e.url, headers: e.headers }],
          });
        }
      }
      for (const s of shows.values()) s.episodes!.sort((a, b) => a.season - b.season || a.episode - b.episode);
    }
    categories.push({ id, name: label, kind, items, adult: adultCat, preferred: isPreferred(group, words) });
  }
  return finish(categories);
}

// ------------------------------------------------------------------ Xtream source

export interface XtreamCreds {
  server: string;
  username: string;
  password: string;
}

interface XtCategory {
  category_id: string;
  category_name: string;
}
export interface XtRaw {
  liveCategories: XtCategory[];
  vodCategories: XtCategory[];
  seriesCategories: XtCategory[];
  live: Record<string, unknown>[];
  vod: Record<string, unknown>[];
  series: Record<string, unknown>[];
}

const str = (v: unknown) => (v == null ? '' : String(v));
const num = (v: unknown) => {
  const n = parseFloat(str(v));
  return Number.isFinite(n) ? n : undefined;
};

export async function catalogFromXtream(raw: XtRaw, creds: XtreamCreds, showAdult: boolean): Promise<Catalog> {
  const maybeYield = makeYielder();
  const words = regionWords();
  const { server, username: u, password: p } = creds;
  const enc = (s: string) => encodeURIComponent(s);
  const base = `${server}`;

  const makeCats = (list: XtCategory[], kind: Kind) => {
    const labels = uniqueLabels(list.map((c) => c.category_name));
    return new Map(
      list.map((c, i) => {
        const adult = ADULT_RE.test(c.category_name);
        return [
          str(c.category_id),
          {
            id: kind[0] + str(c.category_id),
            name: labels[i],
            kind,
            items: [] as Item[],
            adult,
            preferred: isPreferred(c.category_name, words),
          } as Category,
        ];
      }),
    );
  };

  const liveCats = makeCats(raw.liveCategories, 'live');
  const vodCats = makeCats(raw.vodCategories, 'movie');
  const seriesCats = makeCats(raw.seriesCategories, 'series');

  // live: collect per category, then merge variants
  const liveRaw = new Map<string, { stream: Stream; name: string; logo?: string; adult: boolean }[]>();
  for (let i = 0; i < raw.live.length; i++) {
    if ((i & 1023) === 0) await maybeYield();
    const s = raw.live[i];
    const cat = liveCats.get(str(s.category_id));
    if (!cat) continue;
    const adult = cat.adult || str(s.is_adult) === '1';
    if (adult && !showAdult) continue;
    const id = str(s.stream_id);
    let list = liveRaw.get(cat.id);
    if (!list) liveRaw.set(cat.id, (list = []));
    list.push({
      name: str(s.name),
      logo: str(s.stream_icon) || undefined,
      adult,
      stream: { id: 'l' + id, url: `${base}/live/${enc(u)}/${enc(p)}/${id}.ts` },
    });
  }
  for (const cat of liveCats.values()) {
    const list = liveRaw.get(cat.id);
    if (list) cat.items = buildChannels(cat.id, cat.name, list);
  }

  for (let i = 0; i < raw.vod.length; i++) {
    if ((i & 1023) === 0) await maybeYield();
    const s = raw.vod[i];
    const cat = vodCats.get(str(s.category_id));
    if (!cat) continue;
    const adult = cat.adult || str(s.is_adult) === '1';
    if (adult && !showAdult) continue;
    const id = str(s.stream_id);
    const ext = str(s.container_extension).replace(/[^a-z0-9]/gi, '') || 'mp4';
    const { name, year } = cleanTitle(str(s.name));
    cat.items.push({
      id: 'm' + id,
      kind: 'movie',
      name,
      year,
      search: name.toLowerCase(),
      categoryId: cat.id,
      image: str(s.stream_icon) || undefined,
      rating: num(s.rating) || undefined,
      added: num(s.added),
      adult,
      remoteId: id,
      streams: [{ id: 'm' + id, url: `${base}/movie/${enc(u)}/${enc(p)}/${id}.${ext}` }],
    });
  }

  for (let i = 0; i < raw.series.length; i++) {
    if ((i & 1023) === 0) await maybeYield();
    const s = raw.series[i];
    const cat = seriesCats.get(str(s.category_id));
    if (!cat) continue;
    if (cat.adult && !showAdult) continue;
    const id = str(s.series_id);
    const { name, year } = cleanTitle(str(s.name));
    const bd = Array.isArray(s.backdrop_path) ? str(s.backdrop_path[0]) : str(s.backdrop_path);
    cat.items.push({
      id: 's' + id,
      kind: 'series',
      name,
      year: year ?? (str(s.releaseDate || s.release_date).slice(0, 4) || undefined),
      search: name.toLowerCase(),
      categoryId: cat.id,
      image: str(s.cover) || undefined,
      backdrop: bd || undefined,
      plot: str(s.plot) || undefined,
      genre: str(s.genre) || undefined,
      rating: num(s.rating) || undefined,
      added: num(s.last_modified),
      adult: cat.adult,
      remoteId: id,
      streams: [],
    });
  }

  return finish([...liveCats.values(), ...vodCats.values(), ...seriesCats.values()]);
}

// ------------------------------------------------------------------ helpers for screens

export function metaLine(i: Item, categoryName?: string): string {
  const parts: string[] = [];
  if (i.kind === 'live') parts.push('Live TV');
  if (i.kind === 'movie') parts.push('Movie');
  if (i.kind === 'series') parts.push(i.episodes ? `${new Set(i.episodes.map((e) => e.season)).size} Seasons` : 'Series');
  if (i.genre) parts.push(i.genre.split(/[,/&]/)[0].trim());
  else if (categoryName) parts.push(categoryName);
  return parts.join(' • ');
}

/** Formats this app can hand to Apple's player; anything else goes to VLC/Infuse. */
export function needsExternalPlayer(s: Stream): boolean {
  return ['mkv', 'avi', 'wmv', 'flv', 'webm', 'mpg', 'mpeg', 'divx', 'xvid'].includes(extOf(s.url));
}

export interface HomeRow {
  key: string;
  title: string;
  items: Item[];
  variant: 'poster' | 'wide';
  categoryId?: string;
}

export function homeRows(cat: Catalog): HomeRow[] {
  const rows: HomeRow[] = [];
  let liveRows = 0;
  const pushCat = (c: Category | undefined, title = c?.name) => {
    if (!c || c.items.length < 4 || c.adult || rows.some((r) => r.categoryId === c.id)) return;
    // Home stays mostly movies & series; the Live TV tab has every channel category
    if (c.kind === 'live' && liveRows++ >= 3) return;
    rows.push({ key: c.id, title: title!, items: c.items.slice(0, 20), variant: c.kind === 'live' ? 'wide' : 'poster', categoryId: c.id });
  };
  const hasDates = cat.newest.movie.some((i) => i.added) || cat.newest.series.some((i) => i.added);
  const live = cat.categories.live.filter((c) => !c.adult);
  const movie = cat.categories.movie.filter((c) => !c.adult);
  const series = cat.categories.series.filter((c) => !c.adult);

  pushCat(live[0]);
  if (hasDates && cat.newest.movie.length) rows.push({ key: 'new-movies', title: 'New movies', items: cat.newest.movie.slice(0, 20), variant: 'poster' });
  pushCat(series.find((c) => c.preferred) ?? series[0]);
  if (hasDates && cat.newest.series.length) rows.push({ key: 'new-series', title: 'New series', items: cat.newest.series.slice(0, 20), variant: 'poster' });
  pushCat(movie.find((c) => c.preferred) ?? movie[0]);
  const top = cat.newest.movie.filter((i) => (i.rating ?? 0) >= 7.5).slice(0, 400).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  if (top.length >= 6) rows.push({ key: 'top-movies', title: 'Top rated movies', items: top.slice(0, 20), variant: 'poster' });
  pushCat(live[1]);

  // then the rest of the local categories, then everything else, capped
  const rest = [...movie, ...series, ...live].sort((a, b) => Number(b.preferred) - Number(a.preferred));
  for (const c of rest) {
    if (rows.length >= 16) break;
    pushCat(c);
  }
  return rows;
}
