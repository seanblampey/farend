// Draws the panel for everything in the sample site, as an editor and as a viewer, and reads it through the way a fussy person would.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Router } from 'wouter';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { portsOf } from '../../../shared/faceplate.ts';
import { suggestions, type Target } from '../../../shared/live.ts';
import { templateOf } from '../../../shared/lookup.ts';
import { cord, device, siteOf } from '../../../shared/live/test-kit.ts';
import { emptyLive, makeCable, makeDevice, placeEnd, portEnd } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Op, Role, Site, SiteLive } from '../../../shared/schema.ts';
import { slips, words } from '../../../test/slips.ts';
import { Inspector } from './Inspector.tsx';
import { PickPort } from './pick-port.ts';

const NOW = Date.parse('2026-12-01T09:30:00.000Z');
const open = vi.hoisted(() => ({ site: null as unknown, live: null as unknown, selected: null as unknown, role: 'editor' as string, mode: 'server' as string }));
vi.mock('../../app/wide.ts', () => ({ useWide: () => true, useBeside: () => true, useNarrow: () => false }));
vi.mock('../../app/time.ts', async (original) => ({ ...(await original<object>()), useNow: () => NOW }));
vi.mock('../../app/session.tsx', () => ({ useSession: () => ({ backend: { photoUrl: () => 'photo.jpg', mode: open.mode }, can: () => open.role !== 'viewer' }), asBackendError: (e: unknown) => e }));
vi.mock('../../app/site.tsx', () => ({
  useSite: (pick: (s: unknown) => unknown) => pick({ ...open, select: () => {}, change: async () => true, patchLive: () => {} }),
  useSiteStore: () => ({ getState: () => open }),
  useCanEdit: () => open.role !== 'viewer',
  useSuggestions: () => suggestions(open.site as Site, open.live as SiteLive),
}));

vi.stubGlobal('history', { state: null }); // where a card looks for the one before it

function draw(selected: Target | null, o: { site?: Site; live?: SiteLive; role?: Role; mode?: string } = {}): string {
  Object.assign(open, { site: o.site ?? site, live: o.live ?? live, role: o.role ?? 'editor', mode: o.mode ?? 'server', selected });
  return renderToStaticMarkup(<Router ssrPath="/sites/x"><Inspector section="rack" size="half" onSize={() => {}} zoomTo={() => {}} /></Router>);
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
  it('never says that something wasn’t seen before anybody has looked', () => {
    const early = (t: Target) => words(draw(t, { live: emptyLive(site.id) }));
    expect(everything.filter((t) => /not seen|gone quiet/i.test(early(t)))).toEqual([]);
    expect(early({ type: 'device', id: 'till-1' })).toContain('Not scanned yet');
    expect(words(draw({ type: 'device', id: 'till-1' }, { live: { ...live, hosts: [] } }))).toContain('Not seen on the network');
  });
  it('offers a viewer nothing that would be refused', () => {
    const offers = /Edit|Unplug|Connect a cable|Remove|Confirm it|Sorted|Add to the record|Add equipment|Scan/;
    expect(everything.filter((t) => offers.test(draw(t, { role: 'viewer' }).match(/<button[\s\S]*?<\/button>|<a [\s\S]*?<\/a>/g)?.map(words).join('\n') ?? ''))).toEqual([]);
  });
});

const at = (deviceId: string, portId: string): Target => ({ type: 'port', deviceId, portId });

describe('cables that nobody has said the type or colour of', () => {
  const bare: Site = { ...site, cables: site.cables.map((c) => ({ ...c, kind: 'unknown', color: null })) };
  const plugs = (page: string): number => (page.match(/class="[^"]*plug/g) ?? []).length;
  it('read as well as any others', () => {
    expect(read({ site: bare })).toEqual([]);
    expect(everything.filter((t) => /null|undefined|Another colour|unknown/i.test(draw(t, { site: bare })))).toEqual([]);
  });
  it('are never drawn as an empty socket', () => {
    expect(everything.filter((t) => plugs(draw(t, { site: bare })) !== plugs(draw(t)))).toEqual([]);
    expect(plugs(draw({ type: 'device', id: 'core' }, { site: bare }))).toBeGreaterThan(20);
  });
  it('say what is missing, and claim nothing', () => {
    const page = words(draw({ type: 'cable', id: 'lead-core-17' }, { site: bare }));
    expect(page).toMatch(/Type\s*Not written down/);
    expect(page).toMatch(/Colour\s*Not written down/);
    expect(page).not.toMatch(/Cat 6|Blue|Yellow/);
  });
});

describe('the list of ports while two of them are being connected', () => {
  const list = (from: string | null, id = 'core'): string => {
    draw({ type: 'device', id }); // sets the stage
    const hand = from ? { deviceId: id, portId: from, side: 'front' as const } : null;
    return renderToStaticMarkup(<Router ssrPath="/sites/x"><PickPort.Provider value={{ from: hand, pick: () => {} }}><Inspector section="rack" size="half" onSize={() => {}} zoomTo={() => {}} /></PickPort.Provider></Router>);
  };
  const rows = (page: string): string[] => page.match(/<ul class="[^"]*ports[^"]*">[\s\S]*?<\/ul>/)?.[0].match(/<button[\s\S]*?<\/button>/g) ?? [];
  it('has the free ones in it from the start, because a cable goes into one of those', () => {
    const [usual, joining] = [rows(draw({ type: 'device', id: 'core' })), rows(list(null))];
    expect(usual.length).toBeGreaterThan(10);
    expect(usual.some((r) => /data-free/.test(r))).toBe(false);
    expect(joining.length).toBeGreaterThan(usual.length);
    expect(joining.some((r) => /data-free/.test(r))).toBe(true);
  });
  it('marks the port that the cable in the hand starts from', () => {
    const marked = rows(list('lan-33')).filter((r) => /aria-current="true"/.test(r));
    expect(marked.map(words)).toEqual([expect.stringMatching(/^33Free/)]);
    expect(rows(list(null)).filter((r) => /aria-current="true"/.test(r))).toEqual([]);
  });
});

describe('a port nobody has recorded a cable for', () => {
  it('names what the switch can see there, and never calls it free', () => {
    const page = words(draw(at('office-switch', 'lan-7')));
    expect(page).toContain('Office printer');
    expect(page).toContain('The switch can see it here, but no cable is recorded.');
    expect(page).not.toMatch(/A free port|Nothing plugged in/);
  });
  it('is not called free when it was turned off', () => {
    const page = words(draw(at('core', 'lan-48')));
    expect(page).toContain('Turned off on purpose');
    expect(page).not.toMatch(/A free port|Nothing plugged in/);
  });
  it('says so once when it really is free', () => {
    const page = words(draw(at('pack-switch', 'lan-6')));
    expect(page.match(/Nothing plugged in/g)).toHaveLength(1);
    expect(page).toContain('A free port with PoE+');
  });
  it('doesn’t tell a till that a till is on it', () => expect(words(draw(at('till-1', 'lan-1')))).not.toContain('On this port'));
});

describe('findings', () => {
  const moved = 'Office printer has moved to Office switch port 7';
  const lead = site.cables.find((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === 'office-switch' && e.portId === 'lan-6'));
  it.each<[string, Target]>([
    ['the device itself', { type: 'device', id: 'printer' }], ['the port it is on now', at('office-switch', 'lan-7')], ['the port it was on', at('office-switch', 'lan-6')],
    ['the lead that moved', { type: 'cable', id: lead?.id ?? '' }], ['its own jack', at('printer', 'lan-1')],
  ])('about a moved lead show on %s', (_, t) => expect(draw(t)).toContain(moved));
  it('about something that stopped show on its port at the switch', () => expect(draw(at('core', 'lan-3'))).toContain('Till 3'));
  it('stay off everything they have nothing to do with', () => {
    for (const t of [at('office-switch', 'lan-1'), at('core', 'lan-17'), { type: 'device', id: 'core' }, { type: 'device', id: 'server' }] as Target[]) expect(draw(t), JSON.stringify(t)).not.toContain('How we know');
  });
  it('are never shown to a visitor on a shared page', () => expect(draw({ type: 'device', id: 'printer' }, { mode: 'shared' })).not.toContain(moved));
});

describe('what loses the internet', () => {
  const page = (id: string, of = site): string => words(draw({ type: 'device', id }, { site: of }));
  it('is said about gear that stops, and about a patch panel that is taken out', () => {
    expect(page('core')).toMatch(/\nIf this stops, \d+ other things lose the internet\n/);
    for (const [id, n] of [['panel-a', 16], ['panel-b', 7], ['panel-c', 4]]) {
      expect(page(`${id}`)).toContain(`\nTake it out and ${n} things lose the internet\n`);
      expect(page(`${id}`)).not.toContain('If this stops');
    }
    const one = { ...site, cables: site.cables.filter((c) => ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === 'panel-c' && e.portId !== 'p-1')) };
    expect(page('panel-c', one)).toContain('\nTake it out and one thing loses the internet\n');
  });
  it('is not mentioned for a panel with nothing patched through it', () => expect(page('panel-a', { ...site, cables: [] })).not.toContain('the internet'));
});

it('draws the way back to the internet in the colours of the leads it goes by', () => {
  const two = siteOf([device('fw', 'firewall'), device('box', 'modem'), device('pc', 'computer')], { cables: [
    cord('fw/wan-2', 'Internet: 4G', { color: '#d9481c' }), cord('Internet: fibre', 'box/fiber-1', { color: '#f2c230' }), cord('box/data-1', 'fw/wan-1', { color: '#2f6fb7' }), cord('fw/lan-1', 'pc/lan-1', { color: '#3f8f4f' }),
  ] });
  const path = /<ol[^>]*data-path[\s\S]*?<\/ol>/.exec(draw({ type: 'device', id: 'pc' }, { site: two, live: emptyLive(two.id) }))?.[0] ?? '';
  expect([...path.matchAll(/--c:(#\w+)/g)].map((m) => m[1])).toEqual(['#3f8f4f', '#2f6fb7', '#f2c230']);
});

describe('the button that shows something in the rack', () => {
  const canShow = (t: Target, of = site): boolean => words(draw(t, { site: of })).includes('Zoom to it');
  it('is there for gear in one, and for whatever has a lead that goes through one', () => {
    expect([{ type: 'device', id: 'core' }, { type: 'device', id: 'ap-taproom' }, { type: 'cable', id: 'lead-core-17' }, at('core', 'lan-4'), at('ap-taproom', 'lan-1'), { type: 'rack', id: 'rack-main' }].map((t) => canShow(t as Target))).toEqual(Array(6).fill(true));
  });
  it('is not there for things that no lead in a rack goes to', () => {
    const lounge = siteOf([device('tv', 'tv'), device('sw', 'switch')], { cables: [cord('tv/lan-1', 'sw/lan-2')] });
    expect([{ type: 'device', id: 'tv' }, at('sw', 'lan-2'), { type: 'cable', id: lounge.cables[0].id }].map((t) => canShow(t as Target, lounge))).toEqual([false, false, false]);
  });
});

describe('how old the lights are', () => {
  const later = (switches: SiteLive['switches']): SiteLive => ({ ...live, switches });
  it('is only said when a scan has finished since the switch was last asked', () => {
    const said = 'Farend last asked it about its ports';
    expect(words(draw({ type: 'device', id: 'core' }))).not.toContain(said);
    expect(words(draw({ type: 'device', id: 'core' }, { live: later(live.switches.map((v) => ({ ...v, readAt: '2026-11-27T01:00:00.000Z' }))) }))).toMatch(/Farend last asked it about its ports on \w+day at [\d:]+ [ap]m, so the lights can be out of date\./);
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
  it.each<[string, Partial<Site>]>([
    ['on an empty site', { racks: [], devices: [], cables: [], photos: [], rooms: [] }],
    ['where there is a rack with nothing in it', { racks: site.racks.slice(0, 1), devices: [], cables: [], photos: [] }],
    ['where everything has been written down by hand', {}],
  ])('invites the first scan right under the words about it, %s', (_, p) => {
    const o = { site: { ...site, ...p }, live: emptyLive(site.id) };
    const page = draw(null, o);
    expect(slips(page)).toEqual([]);
    const parts = page.split('<section').filter((x) => x.includes('Scan this network'));
    expect(parts.map((x) => /hasn(?:’|&#x27;)t been scanned/.test(x))).toEqual([true]);
    expect(words(draw(null, { ...o, role: 'viewer' }))).not.toContain('Scan this network');
  });
  it('offers another scan at the end once there has been one', () => {
    const parts = draw(null).split('<section').filter((x) => x.includes('Scan again'));
    expect(parts.map((x) => /Last scanned/.test(x))).toEqual([true]);
  });
});
