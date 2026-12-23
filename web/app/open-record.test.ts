import { beforeEach, describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { makeCable, portEnd } from '../../shared/make.ts';
import { OpError, applyOps } from '../../shared/ops.ts';
import type { Op, Site } from '../../shared/schema.ts';
import { openRecord, type OpenRecord } from './open-record.ts';

const rename = (name: string, id = 'core'): Op[] => [{ op: 'device.update', id, patch: { name } }];
const note = (notes: string, id = 'core'): Op[] => [{ op: 'device.update', id, patch: { notes } }];
const lead = (id: string, a: string, b: string): Op[] => [{ op: 'cable.add', cable: makeCable({ id, a: portEnd('core', a), b: portEnd('storage', b) }) }];
const called = (site: Site, id = 'core') => site.devices.find((d) => d.id === id)?.name;

/** What the server holds after each version, starting with the first copy. */
let server: Site[];
let r: OpenRecord;
const first = () => server[0].version;
/** Someone changes the record on the server. Returns the version and the change, as an event would. */
const happens = (ops: Op[]): [number, Op[]] => {
  const after = applyOps(server.at(-1)!, ops).site;
  server.push(after);
  return [after.version, ops];
};
const inStep = () => { expect({ ...r.site(), updatedAt: '' }).toEqual({ ...server.at(-1), updatedAt: '' }); expect(r.isBehind()).toBe(false); };

beforeEach(() => { server = [demoSite()]; r = openRecord(server[0]); });

describe('my own changes', () => {
  it('show at once, and stay the same thing on the screen when the server has them', () => {
    r.add('m1', rename('Mine'));
    const shown = r.site();
    expect(called(shown)).toBe('Mine');
    const [version] = happens(rename('Mine'));
    r.saved('m1', version);
    expect(r.site()).toBe(shown); // so nothing has to be drawn again
    r.hear(version, rename('Mine'), 'm1');
    expect(r.site()).toBe(shown);
    inStep();
  });
  it('are recognised in live updates even if the answer never comes', () => {
    r.add('m1', lead('new', 'lan-30', 'lan-2'));
    r.hear(...happens(lead('new', 'lan-30', 'lan-2')), 'm1');
    inStep();
    r.saved('m1', server.at(-1)!.version); // a second try gets the same number
    inStep();
  });
  it('come off when the server refuses one, and the ones after it stay', () => {
    r.add('m1', rename('Refused'));
    r.add('m2', note('Kept'));
    r.drop('m1');
    expect(called(r.site())).toBe('Core switch');
    expect(r.site().devices.find((d) => d.id === 'core')?.notes).toBe('Kept');
  });
  it('say why when they can’t be made', () => {
    expect(() => r.add('m1', rename('X', 'nobody'))).toThrow(OpError);
    expect(r.site()).toBe(server[0]);
  });
});

describe('changes by somebody else', () => {
  it('go underneath mine, so mine still show, and undoing mine brings theirs back', () => {
    const mine = r.add('m1', rename('Mine'));
    r.hear(...happens([...rename('Theirs'), ...note('Theirs too')]), 'x1');
    expect(called(r.site())).toBe('Mine');
    expect(r.site().devices.find((d) => d.id === 'core')?.notes).toBe('Theirs too');
    r.saved('m1', happens(rename('Mine'))[0]);
    inStep();
    expect(mine.undo).toEqual(rename('Theirs'));
  });
  it('are taken in the order the server made them, whichever comes first', () => {
    const [one, two, three] = [happens(rename('One')), happens(rename('Two')), happens(note('Three'))];
    r.hear(...three, 'x3');
    r.hear(...two, 'x2');
    expect(called(r.site())).toBe('Core switch');
    expect(r.isBehind()).toBe(true);
    r.hear(...one, 'x1');
    inStep();
    r.hear(...two, 'x2'); // once more changes nothing
    inStep();
  });
  it('can be learnt of from the number my own change was given', () => {
    r.add('m1', note('Mine'));
    const theirs = happens(rename('Theirs'));
    r.saved('m1', happens(note('Mine'))[0]);
    expect(r.isBehind()).toBe(true);
    r.hear(...theirs, 'x1');
    inStep();
  });
  it('hide one of mine that no longer goes with them, until the server has said so', () => {
    r.add('m1', lead('mine', 'lan-30', 'lan-2'));
    r.add('m2', rename('Still fine'));
    r.hear(...happens(lead('theirs', 'lan-30', 'lan-2')), 'x1');
    expect(r.site().cables.map((c) => c.id)).toContain('theirs');
    expect(r.site().cables.map((c) => c.id)).not.toContain('mine');
    expect(called(r.site())).toBe('Still fine');
    r.drop('m1');
    r.saved('m2', happens(rename('Still fine'))[0]);
    inStep();
  });
  it('show that this page is out of step when one doesn’t fit, and a fresh copy puts it right', () => {
    server.push(applyOps(server[0], [{ op: 'cable.remove', id: 'lead-core-17' }]).site);
    const odd = applyOps(server[1], lead('new', 'lan-17', 'lan-2')).site;
    r.hear(first() + 1, lead('new', 'lan-17', 'lan-2'), 'x1'); // says it comes next, but that jack is taken here
    expect(r.isBehind()).toBe(true);
    server.push(odd);
    r.take(odd, r.newest());
    inStep();
  });
});

describe('a whole copy', () => {
  it('is not taken when it was slow and the page has moved on', () => {
    const knew = r.newest();
    const slow = server[0];
    r.add('m1', rename('Mine'));
    r.saved('m1', happens(rename('Mine'))[0]);
    r.take(slow, knew);
    inStep();
  });
  it('changes nothing on the screen when it says the same', () => {
    r.add('m1', rename('Mine'));
    r.saved('m1', happens(rename('Mine'))[0]);
    const shown = r.site();
    r.take(structuredClone({ ...shown, updatedAt: '2027-01-01T00:00:00.000Z' }), r.newest());
    expect(r.site()).toBe(shown);
  });
  it('that has my change in it already doesn’t get it twice', () => {
    r.add('m1', lead('mine', 'lan-30', 'lan-2'));
    r.add('m2', rename('Not sent yet'));
    const [version] = happens(lead('mine', 'lan-30', 'lan-2'));
    r.take(server.at(-1)!, r.newest()); // before the answer
    expect(r.site().cables.filter((c) => c.id === 'mine')).toHaveLength(1);
    expect(called(r.site())).toBe('Not sent yet');
    r.saved('m1', version);
    r.saved('m2', happens(rename('Not sent yet'))[0]);
    inStep();
  });
  it('fills a gap, and what came early goes on top of it', () => {
    happens(rename('Missed'));
    const missed = server.at(-1)!;
    r.hear(...happens(note('Heard')), 'x2');
    r.hear(...happens(rename('Heard too')), 'x3');
    r.take(missed, r.newest() - 2);
    inStep();
  });
  it('that reaches only part of the way is not the end of it', () => {
    const [missed] = [happens(note('Missed')), happens(rename('Missed too'))];
    const heard = happens(rename('Heard'));
    r.take(server[1], r.newest()); // asked for before anything else was known
    expect(r.site().version).toBe(missed[0]);
    r.hear(...heard, 'x');
    r.take(server[1], server[1].version);
    expect(r.isBehind()).toBe(true);
    r.take(server.at(-1)!, r.newest());
    inStep();
  });
  it('from a server that has gone back to an older record is what counts', () => {
    for (const name of ['One', 'Two', 'Three']) r.hear(...happens(rename(name)), 'x');
    r.add('m1', note('Not saved yet'));
    server = [server[1]]; // somebody has put back a backup
    r.take(server[0], r.newest());
    expect(called(r.site())).toBe('One');
    expect(r.site().devices.find((d) => d.id === 'core')?.notes).toBe('Not saved yet');
    expect(r.isBehind()).toBe(true); // what came in meanwhile may have looked old, so it asks once more
    r.saved('m1', happens(note('Not saved yet'))[0]);
    r.take(server.at(-1)!, r.newest());
    inStep();
  });
});
