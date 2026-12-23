import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../../shared/demo/live.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { findModel } from '../../../../shared/library/index.ts';
import { spareOn, spareWords } from '../../../../shared/live.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { emptyLive, internetEnd, placeEnd, portEnd } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import { easyOnes, endFor, hasOther, isFull, isOpen, jacksOf, likely, misfit, nextJack, onlyJack, portLine, roomLine, roomOn, roomWords, sortOut, suits, troubleAt, usualBetween, usualSide, wayTo, type Room } from './ends.ts';

const site = demoSite();
const live = demoLive('2026-12-23T06:00:00.000Z');
const device = (id: string) => lookup(site).device.get(id)!;
const core19 = portEnd('core', 'lan-19');
const till = portEnd('till-1', 'lan-1');

describe('the jacks on a device', () => {
  const jacks = jacksOf(site, device('core'), 'front', portEnd('panel-a', 'p-19'));
  const jack = (id: string) => jacks.find((j) => j.id === id)!;
  it('knows what is in each one', () => {
    expect(jack('lan-17').cable?.id).toBe('lead-core-17');
    expect(isOpen(jack('lan-17'))).toBe(false);
    expect(isOpen(jack('lan-19'))).toBe(true);
  });
  it('treats the jacks of the cable being moved as free', () => expect(isOpen(jacksOf(site, device('core'), 'front', null, 'lead-core-17').find((j) => j.id === 'lan-17')!)).toBe(true));
  it('will not plug a cable into itself', () => expect(jacksOf(site, device('core'), 'front', core19).find((j) => j.id === 'lan-19')).toMatchObject({ other: true }));
  it('says why a plug will not fit', () => {
    const outlet = jacksOf(site, device('pdu'), 'front', core19).find((j) => j.id === 'out-3')!;
    expect(outlet.misfit).toMatch(/power/);
    expect(isOpen(outlet)).toBe(false);
  });
  it('keeps the two sides of a panel apart', () => {
    const open = (side: 'front' | 'back') => jacksOf(site, device('panel-b'), side, null).filter(isOpen).map((j) => j.id);
    expect(open('front')).not.toContain('p-11');
    expect(open('back')).toContain('p-11');
  });
});

describe('the side of a patch panel', () => {
  const panel = device('panel-a');
  it('is the front for a lead from a switch', () => expect(usualSide(site, panel, core19)).toBe('front'));
  it('is the front until the other end is known', () => expect(usualSide(site, panel, null)).toBe('front'));
  it('is the back for anything out in the building', () => {
    expect(usualSide(site, panel, till)).toBe('back');
    expect(usualSide(site, panel, placeEnd('Wall jack behind the bar'))).toBe('back');
    expect(usualSide(site, panel, internetEnd('Fibre to the premises'))).toBe('back');
  });
  it('matches the side of a panel on the other end', () => {
    expect(usualSide(site, panel, portEnd('panel-b', 'p-3', 'back'))).toBe('back');
    expect(usualSide(site, panel, portEnd('panel-b', 'p-3', 'front'))).toBe('front');
  });
  it('goes to whichever side is free for a jack that was named', () => {
    expect(endFor(site, device('panel-b'), 'p-11', core19)).toEqual(portEnd('panel-b', 'p-11', 'back'));
    expect(endFor(site, panel, 'p-19', core19)).toEqual(portEnd('panel-a', 'p-19'));
    expect(endFor(site, panel, 'p-17', core19)).toBeNull();
    expect(endFor(site, device('core'), 'lan-17', till)).toBeNull();
  });
});

describe('choosing quickly', () => {
  it('does not ask which jack when only one would do', () => {
    const unplugged = applyOps(site, [{ op: 'cable.remove', id: 'run-a-01' }]).site;
    expect(onlyJack(unplugged, lookup(unplugged).device.get('till-1')!, core19)).toEqual(till);
    expect(onlyJack(site, device('till-1'), core19)).toBeNull(); // already plugged in
    expect(onlyJack(site, device('core'), till)).toBeNull();
  });
  it('finds the panel jack that already leads somewhere', () => {
    const unpatched = applyOps(site, [{ op: 'cable.remove', id: 'lead-core-1' }]).site;
    const d = lookup(unpatched).device.get('till-1')!;
    expect(wayTo(unpatched, d, 'lan-1', core19)).toEqual(portEnd('panel-a', 'p-1', 'front'));
    expect(wayTo(site, d, 'lan-1', core19)).toBeNull(); // patched through already
    expect(wayTo(site, device('office-switch'), 'lan-11', till)).toEqual(portEnd('panel-b', 'p-11', 'back'));
    expect(wayTo(site, device('core'), 'lan-19', till)).toBeNull();
  });
  it('moves on to the next free jack, and round to the start', () => {
    const jacks = jacksOf(site, device('core'), 'front', null);
    const after = (id: string, list = jacks) => nextJack(list, id, sortOut(site, live, device('core'), list));
    expect(after('lan-19')).toBe('lan-20');
    expect(after('lan-16')).toBe('lan-19');
    expect(after('sfp-4')).toBe('lan-4');
    expect(after('lan-47')).toBe('sfp-3'); // 48 is turned off, and the first two slots are used
    expect(after('lan-47', jacks.filter((j) => j.id === 'lan-47' || j.id === 'lan-48'))).toBe('lan-48'); // better than nothing
    expect(after('lan-1', [])).toBeNull();
  });
});

describe('how much room there is', () => {
  const line = (id: string, other: Parameters<typeof roomOn>[3] = core19) => roomLine(site, device(id), roomOn(site, live, device(id), other), other);
  const none: Room = { free: [], slots: [], rest: [], power: [], own: [], off: [], shared: [], seen: [] };
  const all = (id: string, on = site, mine = '') => sortOut(on, live, lookup(on).device.get(id)!, jacksOf(on, lookup(on).device.get(id)!, 'front', null, mine));
  const ids = (list: { id: string }[]) => list.map((j) => j.id);
  it('says just what the side panel says', () => {
    const devices = site.devices.filter((d) => d.kind !== 'patch-panel' && spareWords(spareOn(site, live, d)));
    expect(devices.length).toBeGreaterThan(8);
    for (const d of devices) expect(roomWords(site, d, all(d.id)), d.name).toBe(spareWords(spareOn(site, live, d)));
    expect(roomWords(site, device('core'), all('core'))).toBe('25 free ports, all with PoE, and 2 free SFP slots');
  });
  it('is short beside a name', () => {
    expect(line('till-1')).toBe('Already plugged in');
    expect(line('panel-a')).toBe('8 free ports');
    expect(line('core', null)).toBe('25 free ports'); // its slots are mentioned once it is opened
    expect(roomLine(site, device('core'), { ...all('core'), free: [] })).toBe('2 free SFP slots');
    expect(line('pdu', null)).toMatch(/^\d free outlets$/);
    expect(line('core', portEnd('pdu', 'out-3'))).toBe('Free'); // it has one place for power
    expect([line('panel-a', portEnd('pdu', 'out-3')), line('panel-a', portEnd('till-1', 'dc-1')), line('till-1', portEnd('nbn', 'fiber-1'))]).toEqual(['No power socket', 'No power outlets', 'Nothing fits']);
    expect([line('till-1', portEnd('pdu', 'out-3')), line('ups', portEnd('till-1', 'dc-1'))]).toEqual(['Free', '5 free outlets']);
  });
  it('keeps ports that are off, or in use without being in the record, out of the count', () => {
    expect(ids(all('core').off)).toEqual(['lan-48']);
    expect(ids(all('office-switch').seen)).toEqual(['lan-7']);
    const [office, seven] = [device('office-switch'), all('office-switch').seen];
    expect(isFull({ ...none, seen: seven })).toBe(false);
    expect(roomLine(site, office, { ...none, seen: seven })).toBe('In use, not in the record');
    expect(roomLine(site, office, { ...none, off: seven })).toBe('Turned off');
    expect(roomLine(site, office, none)).toBe('Nothing free');
  });
  it('says the same about a port that was found by name', () => {
    const say = (id: string, port: string, mine = '') => portLine(site, live, device(id), port, core19, mine);
    expect([say('office-switch', 'lan-12'), say('office-switch', 'lan-7'), say('core', 'lan-48')]).toEqual(['Free', 'In use, not in the record', 'Turned off']);
    expect([say('panel-b', 'p-11'), say('panel-a', 'p-17'), say('pdu', 'out-3')]).toEqual(['Free', 'Already used', 'Doesn’t fit']);
    expect(say('panel-a', 'p-17', 'lead-core-17')).toBe('Where it was');
  });
  it('knows where the cable being moved is now', () => {
    const r = all('core', site, 'lead-core-17');
    expect(ids(r.own)).toEqual(['lan-17']);
    expect(r.seen).toEqual([]); // the switch sees it, and so does the record
    const lead = site.cables.find((c) => c.id === 'run-a-01')!;
    expect([lead.a, lead.b].map((e) => e.type === 'port' && hasOther(site, live, e, null, lead.id))).toEqual([true, false]); // a panel has other jacks, a till hasn't
  });
  it('doesn’t call a socket free when the other one on the same port is used', () => {
    const t = findModel('D-Link', 'DGS-1210-28')!; // 25 to 28 are also 25F to 28F
    const shared = { ...site, templates: { ...site.templates, [t.id]: t }, devices: site.devices.map((d) => (d.id === 'office-switch' ? { ...d, templateId: t.id } : d)), cables: site.cables.filter((c) => ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === 'office-switch')) };
    const labels = (list: { name: string }[]) => list.map((j) => j.name);
    const room = (on: typeof site) => { const d = lookup(on).device.get('office-switch')!; return sortOut(on, emptyLive(site.id), d, jacksOf(on, d, 'front', null)); };
    expect(labels(room(shared).slots)).toEqual(['25F', '26F', '27F', '28F']);
    const jack = jacksOf(shared, lookup(shared).device.get('office-switch')!, 'front', null).find((j) => j.name === '25')!;
    const used = applyOps(shared, [{ op: 'cable.add', cable: { ...site.cables[0], id: 'to-25', label: '', a: portEnd('office-switch', jack.id), b: placeEnd('Shed') } }]).site;
    expect(labels(room(used).shared)).toEqual(['25F']);
    expect(easyOnes(room(used)).map((j) => j.name)).not.toContain('25F');
    expect(isFull({ ...none, shared: room(used).shared })).toBe(true);
  });
});

describe('what to offer first', () => {
  const names = (list: { id: string }[]) => list.map((d) => d.id);
  it('starts with the same rack for a patch lead', () => expect(names(likely(site, live, portEnd('pack-switch', 'lan-9'))).slice(0, 2)).toContain('panel-c'));
  it('starts out in the building for the back of a panel', () => {
    const unplugged = applyOps(site, [{ op: 'cable.remove', id: 'run-a-01' }]).site;
    expect(likely(unplugged, live, portEnd('panel-a', 'p-1', 'back'))[0].id).toBe('till-1');
  });
  it('leaves out things with nowhere to plug in', () => expect(names(likely(site, live, null))).not.toContain('tidy-1'));
  it('puts full things last', () => expect(likely(site, live, core19).at(-1)?.id).not.toBe('panel-a'));
});

describe('an end that has changed since', () => {
  it('is taken or gone', () => {
    expect(troubleAt(site, core19)).toBeNull();
    expect(troubleAt(site, portEnd('core', 'lan-17'))).toBe('taken');
    expect(troubleAt(site, portEnd('core', 'lan-17'), 'lead-core-17')).toBeNull();
    expect(troubleAt(site, portEnd('old-switch', 'lan-1'))).toBe('gone');
    expect(troubleAt(site, placeEnd('Bar'))).toBeNull();
  });
});

describe('the type of cable', () => {
  it('goes by the ports', () => {
    expect(usualBetween(site, core19, till)).toBe('cat6');
    expect(usualBetween(site, portEnd('core', 'sfp-3'), portEnd('office-switch', 'sfp-2'))).toBe('dac');
    expect(usualBetween(site, portEnd('ups', 'out-2'), portEnd('server', 'psu-1'))).toBe('power');
    expect(usualBetween(site, portEnd('core', 'sfp-3'), placeEnd('Brewhouse wall'))).toBe('fiber-multi');
    expect(usualBetween(site, placeEnd('Roof'), portEnd('lte', 'ant-1'))).toBe('coax');
    expect(usualBetween(site, null, null)).toBe('cat6');
  });
  it('is questioned only when it makes no sense', () => {
    expect(suits('cat5e', 'cat6')).toBe(true);
    expect(suits('fiber-single', 'fiber-multi')).toBe(true);
    expect(suits('power', 'cat6')).toBe(false);
    expect(suits('cat6', 'dac')).toBe(false);
  });
  it('explains two ends that can’t be joined', () => {
    expect(misfit(site, core19, portEnd('pdu', 'out-3'))).toMatch(/power/);
    expect(misfit(site, placeEnd('Bar'), placeEnd('Stage'))).toMatch(/in the record/);
    expect(misfit(site, core19, till)).toBeNull();
    expect(misfit(site, core19, null)).toBeNull();
  });
});
