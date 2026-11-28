import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ActionSheetIOS } from 'react-native';

import type { Episode, Item, Kind } from './catalog';
import { getState, toggleFavorite } from './store';

export function openItem(i: Item) {
  router.push({ pathname: '/title/[id]', params: { id: i.id } });
}

export function play(i: Item, episode?: Episode) {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  router.push({ pathname: '/player', params: episode ? { id: i.id, ep: episode.id } : { id: i.id } });
}

/** Default tap: channels start playing right away, movies and series open their page. */
export function activate(i: Item) {
  if (i.kind === 'live') play(i);
  else openItem(i);
}

export function openBrowse(kind: Kind, categoryId?: string) {
  if (kind === 'live') {
    router.navigate({ pathname: '/live', params: categoryId ? { c: categoryId } : {} });
    return;
  }
  router.push({ pathname: '/browse/[kind]', params: categoryId ? { kind, c: categoryId } : { kind } });
}

export function showItemActions(i: Item) {
  Haptics.selectionAsync().catch(() => {});
  const fav = getState().favorites.includes(i.id);
  const options = ['Play', i.kind === 'live' ? 'Channel info' : 'Read more', fav ? 'Remove from My list' : 'Add to My list', 'Cancel'];
  ActionSheetIOS.showActionSheetWithOptions(
    { title: i.name, options, cancelButtonIndex: 3, userInterfaceStyle: 'dark' },
    (n) => {
      if (n === 0 && i.kind === 'series') openItem(i);
      else if (n === 0) play(i);
      else if (n === 1) openItem(i);
      else if (n === 2) toggleFavorite(i.id);
    },
  );
}
