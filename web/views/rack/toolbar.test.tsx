// The bar under the racks: what is in plain sight there, before anything has been written down and after.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import type { Site } from '../../../shared/schema.ts';
import { words } from '../../../test/slips.ts';
import { LookBar } from './Toolbar.tsx';

const page = vi.hoisted(() => ({ site: null as unknown, canEdit: true, narrow: false }));
vi.mock('../../app/wide.ts', () => ({ useNarrow: () => page.narrow }));
vi.mock('../../app/site.tsx', () => ({
  useSite: (pick: (s: unknown) => unknown) => pick({ site: page.site, lights: true, setLights: () => {}, setMode: () => {} }),
  useCanEdit: () => page.canEdit,
}));

const full = demoSite();
const empty: Site = { ...full, devices: [], cables: [], photos: [] };
/** What somebody can press there without opening a menu. A button that is only a picture is in brackets. */
function inSight(o: { site: Site; canEdit?: boolean; narrow?: boolean; flat?: boolean }): string[] {
  Object.assign(page, { canEdit: true, narrow: false, ...o });
  const bar = renderToStaticMarkup(<LookBar angle="home" onAngle={() => {}} onWhole={() => {}} flat={o.flat ?? false} onFlat={() => {}} onPicture={() => {}} />);
  return [...bar.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, about, inside]) => { const name = /aria-label="([^"]*)"/.exec(about)?.[1]; return name ? `(${name})` : words(inside).trim(); });
}

describe('the bar under the racks', () => {
  it('has adding equipment in plain sight before there is any, and nothing that can’t be done yet', () => {
    for (const o of [{}, { narrow: true }, { flat: true }, { flat: true, narrow: true }]) {
      const buttons = inSight({ site: empty, ...o });
      expect(buttons, JSON.stringify(o)).toContain('Add equipment');
      expect(buttons.filter((b) => /Edit|Connect/.test(b)), JSON.stringify(o)).toEqual([]);
    }
  });
  it('keeps it there afterwards, where there is room for it', () => {
    expect(inSight({ site: full })).toEqual(expect.arrayContaining(['Edit', 'Connect', 'Add equipment', '(More)']));
    expect(inSight({ site: full, narrow: true }).filter((b) => /Edit|Connect|Add/.test(b))).toEqual(['(Edit)']);
  });
  it('offers none of it to somebody who can only look', () => {
    for (const site of [empty, full]) expect(inSight({ site, canEdit: false }).filter((b) => /Edit|Connect|Add/.test(b))).toEqual([]);
  });
});
