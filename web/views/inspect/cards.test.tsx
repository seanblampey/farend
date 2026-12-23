// Draws the panel for everything in the sample site, as an editor and as a viewer, and reads it through the way a fussy person would.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Router } from 'wouter';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { portsOf } from '../../../shared/faceplate.ts';
import { suggestions, type Target } from '../../../shared/live.ts';
import { templateOf } from '../../../shared/lookup.ts';
import { emptyLive, makeCable, makeDevice, placeEnd, portEnd } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Op, Role, Site, SiteLive } from '../../../shared/schema.ts';
import { Inspector } from './Inspector.tsx';

const NOW = Date.parse('2026-12-01T09:30:00.000Z');
const open = vi.hoisted(() => ({ site: null as unknown, live: null as unknown, selected: null as unknown, role: 'editor' as string }));
vi.mock('../../app/wide.ts', () => ({ useWide: () => true, useNarrow: () => false }));
vi.mock('../../app/time.ts', async (original) => ({ ...(await original<object>()), useNow: () => NOW }));
vi.mock('../../app/session.tsx', () => ({ useSession: () => ({ backend: { photoUrl: () => 'photo.jpg', mode: 'server' }, can: () => open.role !== 'viewer' }), asBackendError: (e: unknown) => e }));
vi.mock('../../app/site.tsx', () => ({
  useSite: (pick: (s: unknown) => unknown) => pick({ ...open, select: () => {}, change: async () => true, patchLive: () => {} }),
  useSiteStore: () => ({ getState: () => open }),
  useCanEdit: () => open.role !== 'viewer',
  useSuggestions: () => suggestions(open.site as Site, open.live as SiteLive),
  useSelectionInAddress: () => {},
}));

function draw(selected: Target | null, o: { site?: Site; live?: SiteLive; role?: Role } = {}): string {
  Object.assign(open, { site: o.site ?? site, live: o.live ?? live, role: o.role ?? 'editor', selected });
  return renderToStaticMarkup(<Router ssrPath="/sites/x"><Inspector section="rack" size="half" onSize={() => {}} zoomTo={() => {}} /></Router>);
}
const words = (page: string): string => page.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<\/?(?:b|i|em|strong|span|a|button|svg|path|rect|g|line|circle|polyline|polygon|ellipse)\b[^>]*>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"');

/** What nobody should ever read, and what no browser should be given. */
function slips(page: string): string[] {
  const text = words(page);
  const wrong = [/undefined|\bnull\b|\bNaN\b|\[object|Infinity|=>/, /[,;:] *[,;.]|\.\.(?!\.)| ,| \.(?=\s|$)/, /\b1 (?:devices|ports|cables|units|things|errors|minutes)\b/, /\b(\w+) \1\b/i].flatMap((re) => text.match(re)?.[0] ?? []);
  const inside: string[] = [];
  for (const [, end, tag] of page.matchAll(/<(\/?)(a|button|p|h2|h3|ul|div)\b[^>]*>/g)) {
    if (end) { inside.splice(inside.lastIndexOf(tag), 1); continue; }
    if (/^(a|button)$/.test(tag) && inside.some((x) => x === 'a' || x === 'button')) wrong.push(`a <${tag}> inside something else that can be pressed`);
    if (/^(p|h2|h3|ul|div)$/.test(tag) && inside.includes('p')) wrong.push(`a <${tag}> inside a <p>`);
    inside.push(tag);
  }
  for (const [button, , name] of page.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) if (!/aria-label=/.test(button) && !words(name ?? '').trim()) wrong.push('a button with no name');
  return wrong;
}

const site = demoSite();
const live = demoLive(new Date(NOW - 240_000).toISOString());
const everything: Target[] = [
  { type: 'site' }, ...site.racks.map((r): Target => ({ type: 'rack', id: r.id })), ...site.cables.map((c): Target => ({ type: 'cable', id: c.id })),
  ...live.hosts.map((h): Target => ({ type: 'host', key: h.key })),
  ...site.devices.flatMap((d): Target[] => [{ type: 'device', id: d.id }, ...[...portsOf(templateOf(site, d)).keys()].map((portId): Target => ({ type: 'port', deviceId: d.id, portId }))]),
];
const read = (o: Parameters<typeof draw>[1]): { for: Target; wrong: string[] }[] => everything.map((t) => ({ for: t, wrong: slips(draw(t, o)) })).filter((x) => x.wrong.length);

describe('the panel, for every single thing in the sample', () => {
  it('reads well for someone who can change things', () => expect(read({})).toEqual([]));
  it('reads well for someone who can only look', () => expect(read({ role: 'viewer' })).toEqual([]));
  it('reads well before the first scan', () => expect(read({ live: emptyLive(site.id) })).toEqual([]));
  it('offers a viewer nothing that would be refused', () => {
    const offers = /Edit|Unplug|Connect a cable|Remove|It’s right|Sorted|Add to the record|Add equipment|Scan/;
    expect(everything.filter((t) => offers.test(draw(t, { role: 'viewer' }).match(/<button[\s\S]*?<\/button>|<a [\s\S]*?<\/a>/g)?.map(words).join('\n') ?? ''))).toEqual([]);
  });
});

describe('things that aren’t like the sample', () => {
  const long = 'Überlanger Gerätename-mit-Bindestrichen_und_Unterstrichen und noch viel mehr Text, damit es eng wird';
  const device = makeDevice({ id: 'odd', name: long, kind: 'other', templateId: 'gen-computer', place: { type: 'room', roomId: null, spot: '' }, status: 'flagged', flag: '', notes: 'One line\nand another' });
  const ops: Op[] = [
    { op: 'device.add', device },
    { op: 'cable.add', cable: makeCable({ id: 'odd-1', a: portEnd('core', 'lan-30'), b: placeEnd('Behind the wall, going nobody knows where'), kind: 'cat6', color: '#123456', status: 'flagged', flag: '', watts: 0, meters: 0 }) },
  ];
  const odd = applyOps(site, ops).site;
  it.each<[string, Target]>([
    ['a device with no place, no address and a very long name', { type: 'device', id: 'odd' }],
    ['a cable that ends in a wall', { type: 'cable', id: 'odd-1' }],
    ['the port it starts from', { type: 'port', deviceId: 'core', portId: 'lan-30' }],
    ['a device that has just been removed', { type: 'device', id: 'gone' }],
    ['a port that isn’t there', { type: 'port', deviceId: 'core', portId: 'lan-999' }],
    ['something the network no longer has', { type: 'host', key: '00-00-5e-00-53-ff' }],
  ])('copes with %s', (_, target) => expect(slips(draw(target, { site: odd }))).toEqual([]));
  it('says what the wall end was called', () => expect(words(draw({ type: 'port', deviceId: 'core', portId: 'lan-30' }, { site: odd }))).toContain('Behind the wall, going nobody knows where'));
  it('invites the first scan and the first rack on an empty site', () => {
    const empty: Site = { ...site, racks: [], devices: [], cables: [], photos: [], rooms: [] };
    const page = draw(null, { site: empty, live: emptyLive(site.id) });
    expect(slips(page)).toEqual([]);
    expect(words(page)).toContain('Scan this network');
  });
});
