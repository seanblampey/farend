// The map before there is anything to draw on it.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Router } from 'wouter';
import { cord, device, siteOf } from '../../../shared/live/test-kit.ts';
import type { Site } from '../../../shared/schema.ts';
import { slips, words } from '../../../test/slips.ts';
import { MapPage } from './MapPage.tsx';

const page = vi.hoisted(() => ({ site: null as unknown, canEdit: true }));
vi.mock('../../app/wide.ts', () => ({ useWide: () => true, useBeside: () => true, useNarrow: () => false, notch: () => 0, forLetters: (px: number) => px }));
vi.mock('../../app/theme.ts', () => ({ useLightsOff: () => {}, useReducedMotion: () => true }));
vi.mock('../../app/site.tsx', () => ({ useSite: (pick: (s: unknown) => unknown) => pick({ site: page.site }), useSiteStore: () => ({}), useCanEdit: () => page.canEdit, useSelectionInAddress: () => {} }));

const draw = (site: Site, canEdit = true): string => { Object.assign(page, { site, canEdit }); return renderToStaticMarkup(<Router ssrPath="/sites/x/map"><MapPage /></Router>); };
const toPress = (drawn: string): string[] => [...drawn.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => words(m[2]).trim());

describe('a map with nothing on it', () => {
  // A patch panel can't answer on the network, so a cable in it wouldn't put anything on the map either.
  const panels = siteOf([device('a', 'patch-panel'), device('b', 'patch-panel')], { cables: [cord('a/p-1', 'b/p-1')] });
  it.each<[string, Site]>([['nothing at all written down', siteOf([])], ['only patch panels', panels]])('has a title, and offers what puts something on it, with %s', (_, site) => {
    const drawn = draw(site);
    expect(slips(drawn)).toEqual([]);
    expect(drawn.match(/<h1\b/g)).toHaveLength(1);
    expect(toPress(drawn)).toEqual(['Scan this network', 'Add equipment']);
    expect(toPress(draw(site, false))).toEqual([]);
  });
});
