import { describeEnd } from '../../../shared/lookup.ts';
import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { emptyLive } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Site } from '../../../shared/schema.ts';
import { EVERY_CABLE, UNSAID, cableRows, colourCables, confirmCables, matchCables, removeCables, retypeCables, siftCables } from './cables.ts';

const site = demoSite();
const live = emptyLive(site.id);
const rows = cableRows(site, live);
const ids = (list: { id: string }[]): string[] => list.map((r) => r.id);
const search = (q: string): string[] => ids(siftCables(rows, { ...EVERY_CABLE, q }, matchCables(site, live, q)).rows);
const stops = (s: Site): string[] => ids(cableRows(s, live).filter((r) => r.todo.some((t) => t.why === 'stops')));

describe('both ends in words', () => {
  it('leaves out the port when there is only one', () => {
    expect(rows.find((r) => r.id === 'run-a-17')).toMatchObject({ from: 'Patch panel A port 17', to: 'Taproom access point', colour: 'Blue' });
    expect(rows.find((r) => r.id === 'power-1')).toMatchObject({ from: 'Battery backup outlet 1', to: 'Power strip' });
    expect(describeEnd(site, { type: 'internet', text: '4G backup' })).toBe('4G backup');
  });
});

describe('a trail that stops at a panel', () => {
  it('finds the one in the sample', () => expect(stops(site)).toEqual(['lead-office-switch-11']));
  it('counts from either end, and every cable on the run', () => {
    // Pull the lead out and the cable in the wall now goes nowhere.
    expect(stops(applyOps(site, [{ op: 'cable.remove', id: 'lead-core-17' }]).site)).toEqual(['run-a-17', 'lead-office-switch-11']);
    expect(stops(applyOps(site, [{ op: 'cable.remove', id: 'run-a-17' }]).site)).toEqual(['lead-core-17', 'lead-office-switch-11']);
  });
});

describe('finding one', () => {
  it('brings up every cable that carries the label', () => {
    for (const q of ['A-17', 'a17', 'core 17']) expect(search(q).sort()).toEqual(['lead-core-17', 'run-a-17']);
  });
  it('takes the address of what is on the end', () => expect(search('10.20.0.117')).toEqual(['run-a-17']));
  it('knows nothing typed from nothing found', () => {
    expect(matchCables(site, live, ' ')).toBeNull();
    expect(search('zzz')).toEqual([]);
  });
});

describe('filters', () => {
  it('counts what each choice would leave', () => {
    const all = siftCables(rows, EVERY_CABLE, null);
    expect(all.todo.map((o) => [o.value, o.label, o.count])).toEqual([['any', 'Everything to do', 12], ['flagged', 'Flagged', 2], ['stops', 'Stops at a panel', 1], ['confirm', 'To confirm', 8], ['bare', 'No label', 2]]); // one of them has two reasons
    expect(all.colours.map((c) => c.label)).toEqual(['Blue', 'Grey', 'Black', 'Yellow', 'Orange', 'Red', 'Green', 'Purple', 'Aqua']);
    expect(all.kinds.find((k) => k.value === 'power')).toEqual({ value: 'power', label: 'Power', count: 13 });
    const green = siftCables(rows, { ...EVERY_CABLE, colour: '#2e9b57' }, null);
    expect(green.rows).toHaveLength(7);
    expect(green.todo.filter((o) => o.count).map((o) => o.value)).toEqual(expect.arrayContaining(['any', 'flagged']));
    expect(green.todo.find((o) => o.value === 'bare')?.count).toBe(0); // still there to switch to
    expect(ids(siftCables(rows, { ...EVERY_CABLE, todo: 'bare' }, null).rows)).toEqual(['desk-front', 'desk-manager']);
  });
  it('knows from the network which ones are slow, and which have no link but should', () => {
    const now = cableRows(site, demoLive(new Date().toISOString()));
    const why = (id: string) => now.find((r) => r.id === id)!.todo;
    expect(ids(siftCables(now, { ...EVERY_CABLE, todo: 'dead' }, null).rows)).toEqual(expect.arrayContaining(['lead-core-3', 'run-a-03']));
    expect(why('lead-core-3')).toEqual([{ why: 'dead', text: 'No link, and there should be one' }]);
    expect(siftCables(now, { ...EVERY_CABLE, todo: 'slow' }, null).rows.flatMap((r) => r.todo).find((t) => t.why === 'slow')?.text).toBe('Linked at only 100 Mb');
    expect(siftCables(now, { ...EVERY_CABLE, todo: 'slow' }, null).rows).toHaveLength(now.filter((r) => r.now?.light === 'slow').length); // the same number as the line at the top of the page
  });
  it('offers each colour once, whatever shades another system has for it', () => {
    const mixed = cableRows(applyOps(site, [{ op: 'cable.update', id: 'lead-core-17', patch: { color: '#4caf50' } }, { op: 'cable.update', id: 'run-a-17', patch: { color: '#2F6A31' } }]).site, live);
    expect(siftCables(mixed, EVERY_CABLE, null).colours.filter((c) => c.label === 'Green')).toEqual([{ value: '#2e9b57', label: 'Green', count: 9 }]);
    expect(ids(siftCables(mixed, { ...EVERY_CABLE, colour: '#2e9b57' }, null).rows)).toEqual(expect.arrayContaining(['lead-core-17', 'run-a-17']));
  });
});

describe('cables that nobody has said the type or colour of', () => {
  const two = ['run-a-17', 'lead-core-17'];
  const bare = cableRows(applyOps(site, two.map((id) => ({ op: 'cable.update', id, patch: { kind: 'unknown', color: null } }))).site, live);
  it('can be found, and come last', () => {
    const all = siftCables(bare, EVERY_CABLE, null);
    expect(all.colours.at(-1)).toEqual({ value: UNSAID, label: 'Not written down', count: 2 });
    expect(all.kinds.at(-1)).toEqual({ value: 'unknown', label: 'Not written down', count: 2 });
    expect(ids(siftCables(bare, { ...EVERY_CABLE, colour: UNSAID }, null).rows).sort()).toEqual([...two].sort());
    expect(ids(siftCables(bare, { ...EVERY_CABLE, kind: 'unknown' }, null).rows).sort()).toEqual([...two].sort());
    // Still on offer once the last of them has been filled in.
    expect(siftCables(rows, { ...EVERY_CABLE, colour: UNSAID }, null).colours.at(-1)).toEqual({ value: UNSAID, label: 'Not written down', count: 0 });
  });
  it('are filled in together, and can be cleared again', () => {
    const some = bare.filter((r) => two.includes(r.id));
    expect(colourCables(some, '#2563c9')).toMatchObject({ said: '2 cables changed to blue', ops: [{ patch: { color: '#2563c9' } }, { patch: { color: '#2563c9' } }] });
    expect(colourCables(bare, null)).toMatchObject({ said: `Cleared the colour of ${bare.length - 2} cables` });
    expect(retypeCables(bare, 'unknown')).toMatchObject({ said: `Cleared the type of ${bare.length - 2} cables` });
  });
});

describe('changing several at once', () => {
  const some = (...want: string[]) => rows.filter((r) => want.includes(r.id));
  it('leaves alone what is already right, and says what it did', () => {
    expect(confirmCables(some('lead-core-13', 'lead-core-17'))).toMatchObject({ said: '1 cable confirmed', ops: [{ id: 'lead-core-13' }] });
    expect(colourCables(some('run-a-17', 'lead-core-17'), '#2563c9')).toMatchObject({ said: '1 cable changed to blue', ops: [{ id: 'lead-core-17', patch: { color: '#2563c9' } }] });
    expect(retypeCables(some('run-a-17', 'lead-core-17'), 'cat6a').said).toBe('2 cables changed to Cat 6A');
    expect(retypeCables(some('run-a-17'), 'fiber-single').said).toBe('1 cable changed to fibre, single-mode');
    expect(retypeCables(some('run-a-17'), 'other').said).toBe('1 cable changed to another type');
  });
  it('can be undone in one go', () => {
    const done = applyOps(site, removeCables(some('run-a-17', 'lead-core-17', 'desk-front')).ops);
    expect(done.site.cables).toHaveLength(site.cables.length - 3);
    expect(applyOps(done.site, done.undo).site.cables).toHaveLength(site.cables.length);
  });
});
