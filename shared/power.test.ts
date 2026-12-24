// What goes off without a power lead or a power strip, and who loses the internet along with it.
import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { dice } from './live/muddle.ts';
import { device, siteOf } from './live/test-kit.ts';
import { lookup, templateOf } from './lookup.ts';
import { makeCable, placeEnd, portEnd } from './make.ts';
import { feedsOf, lossWithout, lossWords, staysWords } from './power.ts';
import type { Cable, Device, Site } from './schema.ts';
import { dependsOn, dependsOnCable } from './trace.ts';
import { takesPower } from './words.ts';

const site = demoSite();
const ON_THE_STRIP = ['core', 'firewall', 'lte', 'nbn', 'office-switch', 'recorder', 'storage'];
const sorted = (ids: string[]): string[] => [...ids].sort();

describe('the sample', () => {
  it('loses everything on the power strip with the strip, and the internet for nearly everyone else', () => {
    const { off, cut, onBattery, later, stays } = lossWithout(site, { deviceId: 'pdu' });
    expect(sorted(off)).toEqual(ON_THE_STRIP);
    expect([onBattery, later, stays]).toEqual([[], [], null]);
    // Nothing is told twice, and the server is still on but has nobody to talk to.
    expect(cut.filter((id) => off.includes(id) || id === 'pdu')).toEqual([]);
    expect(cut).toEqual(expect.arrayContaining(['server', 'till-1', 'ap-packaging']));
  });
  it('keeps the server on when the battery backup stops, because it has a second supply', () => {
    const { off, cut } = lossWithout(site, { deviceId: 'ups' });
    expect(sorted(off)).toEqual(sorted([...ON_THE_STRIP, 'pdu']));
    expect(cut).toContain('server');
  });
  it('says what one plug does', () => {
    const plug = lossWithout(site, { cableId: 'power-core' });
    expect(plug).toEqual({ off: ['core'], onBattery: [], later: [], cut: dependsOn(site, 'core'), stays: null });
    expect(lossWords(plug)).toBe(`one thing loses power and ${plug.cut.length} more lose the internet`);
  });
  it('knows that a battery backup carries on without its wall socket, for a while', () => {
    const { off, onBattery, later, cut } = lossWithout(site, { cableId: 'power-ups' });
    expect([off, onBattery, cut]).toEqual([[], ['ups'], []]);
    expect(sorted(later)).toEqual(sorted([...ON_THE_STRIP, 'pdu']));
  });
  it('knows where the other supply comes from', () => {
    const [one, two] = ['power-server-1', 'power-server-2'].map((cableId) => lossWithout(site, { cableId }));
    expect(one).toMatchObject({ off: [], onBattery: [], later: [], cut: [], stays: { id: 'server', from: { type: 'place' } } });
    expect(staysWords(site, one.stays!)).toBe('Brew server has another supply, from Wall socket 2, behind the rack, so it should stay on without this one.');
    expect(staysWords(site, two.stays!)).toBe('Brew server has another supply, from Battery backup outlet 2, so it should stay on without this one.');
    // The same plug once nobody has written down where the other one goes.
    const half: Site = { ...site, cables: site.cables.filter((c) => c.id !== 'power-server-2') };
    const { stays } = lossWithout(half, { cableId: 'power-server-1' });
    expect(stays).toEqual({ id: 'server', from: null });
    expect(staysWords(half, stays!)).toBe('Pull it out and Brew server may lose power. Nobody has written down where its other power socket goes.');
  });
  it('says the same as ever about cables and gear that have nothing to do with power', () => {
    for (const c of site.cables.filter((x) => x.kind !== 'power')) expect(lossWithout(site, { cableId: c.id }), c.id).toEqual({ off: [], onBattery: [], later: [], cut: dependsOnCable(site, c.id), stays: null });
    for (const d of site.devices.filter((x) => x.kind !== 'pdu' && x.kind !== 'ups')) expect(lossWithout(site, { deviceId: d.id }), d.id).toEqual({ off: [], onBattery: [], later: [], cut: dependsOn(site, d.id), stays: null });
  });
});

it('puts it in words, one or many', () => {
  const words = (off: number, cut: number, thing?: string): string => lossWords({ off: Array(off).fill('x'), cut: Array(cut).fill('y') }, thing);
  expect([words(0, 0), words(1, 0), words(3, 0), words(0, 1), words(0, 30), words(1, 1), words(7, 33)]).toEqual([
    '', 'one thing loses power', '3 things lose power', 'one thing loses the internet', '30 things lose the internet', 'one thing loses power and one more loses the internet', '7 things lose power and 33 more lose the internet']);
  expect(words(2, 5, 'other thing')).toBe('2 other things lose power and 5 more lose the internet');
});

describe('on made-up sites', () => {
  const KINDS = [['ups', 'gen-ups-2u'], ['pdu', 'gen-pdu-1u'], ['switch', 'gen-switch-24'], ['server', 'gen-server-1u']] as const;
  /** Gear fed from whatever came before it, from a wall, or from nobody knows where. */
  function madeUp(seed: number): Site {
    const d = dice(seed);
    const cables: Cable[] = [];
    const gear: Device[] = [];
    const everyday = siteOf([]).templates;
    const used = new Map<string, number>();
    for (let i = 0; i < 14; i++) {
      const [kind, templateId] = i < 2 ? KINDS[i] : d.pick(KINDS);
      const it = device(`d${i}`, kind, { templateId });
      for (const p of [...portsOf(everyday[templateId]).values()].filter((x) => takesPower(x.kind))) {
        const from = gear.filter((g) => (g.kind === 'ups' && (used.get(g.id) ?? 0) < 6) || (g.kind === 'pdu' && (used.get(g.id) ?? 0) < 8));
        if (d.chance(0.1)) continue; // nobody has written it down
        const giver = from.length && d.chance(0.8) ? d.pick(from) : null;
        const n = giver ? (used.get(giver.id) ?? 0) + 1 : 0;
        if (giver) used.set(giver.id, n);
        const ends = [giver ? portEnd(giver.id, `out-${n}`) : placeEnd(`Wall ${i}`), portEnd(it.id, p.id)];
        if (d.chance(0.5)) ends.reverse();
        cables.push(makeCable({ id: `c${cables.length}`, kind: 'power', a: ends[0], b: ends[1] }));
      }
      gear.push(it);
    }
    return siteOf(gear, { cables });
  }
  /** Worked out the long way round: what has power when it is followed from the walls in. */
  function powered(s: Site, without: { deviceId?: string; cableId?: string }, areFlat: boolean): Set<string> {
    const on = new Set<string>();
    for (let before = -1; before !== on.size;) {
      before = on.size;
      for (const d of s.devices) {
        if (d.id === without.deviceId) continue;
        const feeds = feedsOf(s, d);
        const isFed = !feeds.length || feeds.some((f) => !f.from || (f.cableId !== without.cableId && (f.from.type !== 'port' || on.has(f.from.deviceId))));
        if (isFed || (d.kind === 'ups' && !areFlat)) on.add(d.id);
      }
    }
    return on;
  }
  it('agrees with following the power in from the walls', () => {
    let [lost, held] = [0, 0];
    for (let seed = 1; seed <= 120; seed++) {
      const s = madeUp(seed);
      for (const without of [...s.devices.map((d) => ({ deviceId: d.id })), ...s.cables.map((c) => ({ cableId: c.id }))]) {
        const loss = lossWithout(s, without);
        const others = s.devices.map((d) => d.id).filter((id) => id !== (without as { deviceId?: string }).deviceId);
        const [now, later] = [powered(s, without, false), powered(s, without, true)];
        const words = `${seed} ${JSON.stringify(without)}`;
        expect(sorted(loss.off), words).toEqual(sorted(others.filter((id) => !now.has(id))));
        expect(sorted([...loss.off, ...loss.onBattery, ...loss.later]), words).toEqual(sorted(others.filter((id) => !later.has(id))));
        for (const id of loss.onBattery) expect(lookup(s).device.get(id)?.kind).toBe('ups');
        if (loss.stays) {
          held++;
          expect(later.has(loss.stays.id), words).toBe(true);
          expect(feedsOf(s, lookup(s).device.get(loss.stays.id)!).length).toBeGreaterThan(1);
        }
        lost += loss.off.length + loss.later.length;
      }
    }
    // Enough of both to mean something.
    expect(lost).toBeGreaterThan(2000);
    expect(held).toBeGreaterThan(100);
    expect(templateOf(madeUp(1), madeUp(1).devices[0]).kind).toBe('ups');
  });
});
