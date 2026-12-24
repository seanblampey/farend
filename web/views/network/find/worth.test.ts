import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GENERIC } from '../../../../shared/library/generic.ts';
import type { Suggestion } from '../../../../shared/live.ts';
import { cord, device, live, siteOf } from '../../../../shared/live/test-kit.ts';
import { movesTo, swapOps } from '../../../../shared/carry.ts';
import { makeSite } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { DeviceKind, Op, Site, SiteLive } from '../../../../shared/schema.ts';
import { addWords, addedWords, byKind, groupWorth, planAll } from './worth.ts';

/** What the engine would say about the record as it stands, so a test can answer differently once a switch is in it. */
const engine = vi.hoisted(() => ({ says: (_site: Site, _live: SiteLive): Suggestion[] => [] }));
vi.mock('../../../../shared/live.ts', () => ({ suggestions: (site: Site, now: SiteLive) => engine.says(site, now) }));
beforeEach(() => { engine.says = () => []; });

const find = (id: string, p: Partial<Suggestion> = {}): Suggestion => ({
  id, kind: 'new-device', title: id, detail: '', because: [], confidence: 'certain', tone: 'look', ops: [], action: 'Add to the record', about: { type: 'site' }, ...p,
});
const drawing = (kind: DeviceKind) => GENERIC.find((t) => t.kind === kind)!;
const adds = (id: string, kind: DeviceKind): Suggestion => find(id, { ops: [{ op: 'template.put', template: drawing(kind) }, { op: 'device.add', device: device(id, kind) }] });
const cable = (a: string, b: string, p: Partial<Suggestion> = {}): Suggestion => find(`${a} to ${b}`, { kind: 'new-cable', tone: 'tidy', ops: [{ op: 'cable.add', cable: cord(a, b) }], ...p });
const empty = makeSite({ id: 'shop', name: 'Corner Books' });
const kindsOf = (ops: Op[]): string[] => ops.map((o) => o.op);

describe('sorting what is worth a look', () => {
  it('puts broken things first, then missing ones, then ones to check, then small stuff', () => {
    const list = [
      find('address', { kind: 'new-address', tone: 'tidy' }), find('moved', { kind: 'moved' }), cable('sw/lan-1', 'till/lan-1'),
      find('printer'), find('quiet', { kind: 'quiet', tone: 'fault', about: { type: 'device', id: 'till' } }), find('slow', { kind: 'slow-link', tone: 'fault' }),
    ];
    expect(groupWorth(list).map((g) => [g.id, g.items.map((s) => s.id)])).toEqual([
      ['fault', ['quiet', 'slow']], ['new', ['sw/lan-1 to till/lan-1', 'printer']], ['look', ['moved']], ['tidy', ['address']],
    ]);
    expect(groupWorth([])).toEqual([]);
  });
  it('does not repeat that nothing answered at all, which is said beside the scan', () => {
    expect(groupWorth([find('everything', { kind: 'quiet', about: { type: 'site' } })])).toEqual([]);
  });
  it('lists new things by kind, what runs the network first and loose cables last', () => {
    const list = [adds('cam-1', 'camera'), cable('sw/lan-1', 'till/lan-1'), adds('sw', 'switch'), adds('cam-2', 'camera')];
    expect(byKind(list).map((g) => [g.name, g.items.length])).toEqual([['Switches', 1], ['Cameras', 2], ['Cables', 1]]);
  });
});

describe('saying yes to many at once', () => {
  it('makes one change that the record accepts, with each drawing in it once', () => {
    const plan = planAll(empty, live({}), [adds('cam-1', 'camera'), adds('cam-2', 'camera'), adds('printer', 'printer')]);
    expect(kindsOf(plan.ops)).toEqual(['template.put', 'device.add', 'device.add', 'template.put', 'device.add']);
    expect(plan).toMatchObject({ devices: 3, cables: 0, left: 0 });
    expect(applyOps(empty, plan.ops).site.devices.map((d) => d.id)).toEqual(['cam-1', 'cam-2', 'printer']);
  });
  it('keeps the drawing that is only there for a moment while cables cross over to another one, and the one that comes after it', () => {
    const [small, big] = ['gen-switch-8', 'gen-switch-24'].map((id) => GENERIC.find((t) => t.id === id)!);
    const site = siteOf([device('sw', 'other'), device('till', 'till')], { cables: [cord('sw/lan-2', 'till/lan-1')] });
    const renumbered = { ...big, id: 'shop-switch', groups: big.groups.map((g) => ({ ...g, id: g.id === 'lan' ? 'port' : g.id })) };
    for (const t of [small, renumbered]) {
      const d = site.devices[0];
      const becomes = find('sw', { kind: 'details', ops: swapOps(site, d, t, movesTo(site, d, t), { op: 'device.update', id: 'sw', patch: { kind: 'switch', templateId: t.id } }) });
      const more = find('shed', { ops: [{ op: 'template.put', template: structuredClone(t) }, { op: 'device.add', device: device('shed', 'switch', { templateId: t.id }) }] });
      for (const list of [[becomes, more], [more, becomes]]) {
        const plan = planAll({ ...site, templates: { ...site.templates, ...(t === small && { [t.id]: t }) } }, live({}), list);
        const after = applyOps(site, plan.ops).site;
        expect(plan.left).toBe(0);
        expect(after.templates[t.id]).toEqual(t);
        expect(after.devices.map((x) => x.templateId)).toEqual([t.id, 'gen-till', t.id]);
        expect(after.cables[0].a).toMatchObject({ deviceId: 'sw', portId: t === small ? 'lan-2' : 'port-2' });
      }
    }
  });
  it('leaves out one that no longer fits instead of spoiling the rest', () => {
    const site = siteOf([device('sw', 'switch', { templateId: 'gen-switch-48-poe' }), device('a', 'camera'), device('b', 'camera'), device('c', 'camera')]);
    const plan = planAll(site, live({}), [cable('sw/lan-1', 'a/lan-1'), cable('sw/lan-1', 'b/lan-1'), cable('sw/lan-3', 'c/lan-1')]);
    expect(plan).toMatchObject({ cables: 2, left: 1 });
    expect(applyOps(site, plan.ops).site.cables).toHaveLength(2);
  });
  it('ignores findings with nothing to change, and copes with none at all', () => {
    expect(planAll(empty, live({}), [find('look at this')])).toEqual({ ops: [], devices: 0, cables: 0, left: 0 });
    expect(planAll(empty, live({}), [])).toEqual({ ops: [], devices: 0, cables: 0, left: 0 });
  });
  it('brings the cables that only show once the switch is in the record', () => {
    engine.says = (site) => (site.devices.some((d) => d.id === 'sw') ? [cable('sw/lan-1', 'cam/lan-1'), cable('sw/lan-2', 'printer/lan-1', { confidence: 'guess' })] : []);
    const plan = planAll(empty, live({}), [adds('cam', 'camera'), adds('sw', 'switch'), adds('printer', 'printer')]);
    expect(plan).toMatchObject({ devices: 3, cables: 1 });
    expect(applyOps(empty, plan.ops).site.cables.map((c) => c.id)).toEqual(['sw-lan-1--cam-lan-1']);
  });
  it('does not add a cable that was on the list and left unticked', () => {
    const site = siteOf([device('sw', 'switch', { templateId: 'gen-switch-48-poe' }), device('till', 'till')]);
    const unticked = cable('sw/lan-1', 'till/lan-1');
    const cam = adds('cam', 'camera');
    engine.says = () => [unticked, cable('sw/lan-2', 'cam/lan-1')];
    expect(planAll(site, live({}), [cam], [cam, unticked]).ops.flatMap((o) => (o.op === 'cable.add' ? [o.cable.id] : []))).toEqual(['sw-lan-2--cam-lan-1']);
  });
  it('stops at what one change can hold and says how many are left', () => {
    const many = Array.from({ length: 5200 }, (_, i) => find(`d${i}`, { ops: [{ op: 'device.add', device: device(`d${i}`, 'camera') }] }));
    const plan = planAll(siteOf([]), live({}), many);
    expect(plan).toMatchObject({ devices: 5000, left: 200 });
    expect(plan.ops).toHaveLength(5000);
  });
});

describe('words for it', () => {
  it('says what was added', () => {
    expect(addedWords({ devices: 41, cables: 28 })).toBe('Added 41 devices and 28 cables to the record');
    expect(addedWords({ devices: 1, cables: 0 })).toBe('Added 1 device to the record');
    expect(addedWords({ devices: 0, cables: 2 })).toBe('Added 2 cables to the record');
    expect(addedWords({ devices: 0, cables: 0 })).toBe('Record updated');
  });
  it('says how many a button would add', () => {
    expect([addWords(1200, 1200), addWords(9, 12), addWords(2, 2), addWords(1, 2), addWords(1, 1), addWords(0, 12)]).toEqual([
      'Add all 1,200 to the record', 'Add 9 to the record', 'Add both to the record', 'Add 1 to the record', 'Add it to the record', 'Add to the record',
    ]);
  });
});
