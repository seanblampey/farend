// Addresses inside Farend, and how a selected thing is written into one so it can be shared or bookmarked.
import { useSyncExternalStore } from 'react';
import type { BaseLocationHook } from 'wouter';
import { useBrowserLocation } from 'wouter/use-browser-location';
import type { Target } from '../../shared/live.ts';

// The stand-alone sample runs from any folder on any web host, so it keeps its whole place after a '#'.
const inHash = (): [path: string, search: string] => {
  const [path, ...search] = location.hash.replace(/^#?\/?/, '').split('?');
  return [`/${path}`, search.join('?')];
};
// Everything that shows the address hears of a move together. A browser that tells them one at a time lets the first redraw before the rest know.
const watching = new Set<() => void>();
const hashMoved = (): void => { for (const fn of watching) fn(); };
const watchHash = (fn: () => void) => {
  if (!watching.size) addEventListener('hashchange', hashMoved);
  watching.add(fn);
  return () => { watching.delete(fn); };
};
const goInHash = (to: string, { replace = false, state = null }: { replace?: boolean; state?: unknown } = {}): void => {
  const oldURL = location.href;
  history[replace ? 'replaceState' : 'pushState'](state, '', `#${to.startsWith('/') ? to : `/${to}`}`);
  dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href }));
};
const useHash: BaseLocationHook = Object.assign(
  (): [string, typeof goInHash] => [useSyncExternalStore(watchHash, () => inHash()[0]), goInHash],
  { hrefs: (href: string) => `#${href}`, searchHook: () => useSyncExternalStore(watchHash, () => inHash()[1]) },
);

export const useWhere: BaseLocationHook = __DEMO_ONLY__ ? useHash : useBrowserLocation;

export type Section = 'rack' | 'map' | 'devices' | 'cables' | 'network' | 'history' | 'share';

/**
 * Address of a section of a site, relative to the app (the sample's '/demo' is added by the router).
 * `at` selects something there. `see` lands on the part of the page with that id instead of its top.
 */
export function siteLink(siteId: string, section: Section = 'rack', at?: Target | null, see = ''): string {
  const base = `/sites/${encodeURIComponent(siteId)}${section === 'rack' ? '' : `/${section}`}`;
  const text = at ? targetToText(at) : '';
  const asks = [text && `at=${encodeURIComponent(text)}`, see && `see=${encodeURIComponent(see)}`].filter(Boolean).join('&');
  return asks ? `${base}?${asks}` : base;
}

export function targetToText(t: Target): string {
  switch (t.type) {
    case 'site': return '';
    case 'port': return `port.${t.deviceId}.${t.portId}`;
    case 'host': return `host.${t.key}`;
    default: return `${t.type}.${t.id}`;
  }
}
export function textToTarget(text: string | null): Target | null {
  const [type, a, b] = (text ?? '').split('.');
  if (!a) return null;
  if (type === 'port') return b ? { type, deviceId: a, portId: b } : null;
  if (type === 'host') return { type, key: a };
  if (type === 'rack' || type === 'device' || type === 'cable') return { type, id: a };
  return null;
}
export const sameTarget = (a: Target | null, b: Target | null): boolean => (a && b ? targetToText(a) === targetToText(b) : a === b);
