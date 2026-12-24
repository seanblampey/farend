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

/** What the address asks for at this very moment. Pages hear of a move a little after it was made. */
export const asksNow = (): URLSearchParams => new URLSearchParams(__DEMO_ONLY__ ? inHash()[1] : location.search);

export type Section = 'rack' | 'map' | 'devices' | 'cables' | 'network' | 'history' | 'share';

/** What can be printed or saved under 'Share and print'. */
export type Sheet = 'sign' | 'labels' | 'racks' | 'ports' | 'files';

const asking = (path: string, asks: Record<string, string>): string => {
  const said = Object.entries(asks).filter(([, x]) => x).map(([name, x]) => `${name}=${encodeURIComponent(x)}`).join('&');
  return said ? `${path}?${said}` : path;
};

/**
 * Address of a section of a site, relative to the app (the sample's '/demo' is added by the router).
 * `at` selects something there. `see` lands on the part of the page with that id instead of its top.
 */
export const siteLink = (siteId: string, section: Section = 'rack', at?: Target | null, see = ''): string =>
  asking(`/sites/${encodeURIComponent(siteId)}${section === 'rack' ? '' : `/${section}`}`, { at: at ? targetToText(at) : '', see });

/** A list with only what there is to do for one reason: 'confirm' for what nobody has confirmed. */
export const todoLink = (siteId: string, list: 'devices' | 'cables', why: string): string => asking(siteLink(siteId, list), { todo: why });

/** The same for something to print, set up for one rack or device. */
export const printLink = (siteId: string, sheet: Sheet, at?: Target | null): string =>
  asking(siteLink(siteId, 'share'), { print: sheet === 'sign' ? '' : sheet, at: at ? targetToText(at) : '' });

/** A whole address to hand to somebody else. `here` is where this page is. A visitor with a code has no page but this one, so theirs stays on it. */
export function passOn(here: string, to: { siteId: string; section: Section; at: Target }, visiting: boolean): string {
  const page = here.split(/[?#]/)[0];
  if (visiting) return asking(page, { at: targetToText(to.at) });
  const link = siteLink(to.siteId, to.section, to.at);
  return __DEMO_ONLY__ ? `${here.split('#')[0]}#/demo${link}` : `${page.replace(/\/sites\/.*$/, '')}${link}`;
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

/** Left in the browser's history with an address that Farend wrote itself, so that isn't taken for a link. `from` is the card in the place just before it. */
type Mark = { from: string };
export const markNow = (): Mark | null => { const state = history.state as Partial<Mark> | null; return typeof state?.from === 'string' ? { from: state.from } : null; };
export const cameFrom = (): Target | null => textToTarget(markNow()?.from ?? null);
/**
 * What the address does when something else is selected: `was` is what the page showed until now, and `said` what the address names. With `steps`,
 * the next card gets a place of its own in the browser's history, right after the one somebody came from. Otherwise it takes over the place they
 * are at, with whatever that is known to come `from`.
 */
export function inAddress({ said, was, now, steps, from = '' }: { said: Target | null; was: Target | null; now: Target | null; steps: boolean; from?: string }): { to: Target | null; replace: boolean; state: Mark }[] {
  if (sameTarget(said, now)) return [];
  const here = { replace: true, state: { from } };
  if (!steps || !was || !now) return [{ to: now, ...here }];
  // The place that is left has to name its card, or going back there would find nothing to open.
  return [...(sameTarget(said, was) ? [] : [{ to: was, ...here }]), { to: now, replace: false, state: { from: targetToText(was) } }];
}
