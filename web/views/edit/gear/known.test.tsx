import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { GENERIC } from '../../../../shared/library/generic.ts';
import { lookup, whereIs } from '../../../../shared/lookup.ts';
import { makeDevice } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Device, Place, Site } from '../../../../shared/schema.ts';
import { words } from '../../../../test/slips.ts';
import { DeviceFields } from './DeviceFields.tsx';
import { newDraft } from './draft.ts';
import { Known } from './Known.tsx';
import { goesHere, goingBy, putHere, waitingFor } from './known.ts';
import { sayEdit } from './record.ts';

const typeOf = (id: string) => GENERIC.find((t) => t.id === id)!;
const inRoom = (roomId: string | null, spot = ''): Place => ({ type: 'room', roomId, spot });
const add = (site: Site, ...gear: [name: string, type: string, place: Place][]): Site => applyOps(site, [
  ...[...new Set(gear.map((g) => g[1]))].filter((id) => !site.templates[id]).map((id) => ({ op: 'template.put' as const, template: typeOf(id) })),
  ...gear.map(([name, type, place]) => ({ op: 'device.add' as const, device: makeDevice({ id: name.toLowerCase().replaceAll(' ', '-'), name, kind: typeOf(type).kind, templateId: type, place }) })),
]).site;
const names = (gear: Device[]): string[] => gear.map((d) => d.name);
const unit = (u: number, rackId = 'rack-main'): Place => ({ type: 'rack', rackId, u, offset: 0, side: 'front' });

const site = add(demoSite(),
  ...Array.from({ length: 12 }, (_, i): [string, string, Place] => [`Switch ${String(i + 1).padStart(2, '0')}`, 'gen-switch-24', inRoom('room-comms')]),
  ['Big server', 'gen-server-2u', inRoom(null)], ['Bar switch', 'gen-switch-24', inRoom('room-taproom')]);

describe('what is in the record under the words somebody typed', () => {
  it('is whatever goes by just that name', () => {
    expect(names(goingBy(site, 'Switch 02', false))).toEqual(['Switch 02']);
    expect(names(goingBy(site, ' switch 2 ', false))).toEqual(['Switch 02']);
    expect(names(goingBy(site, 'core SWITCH', false))).toEqual(['Core switch']);
    expect(names(goingBy(site, 'switch', false))).toEqual([]);
    expect(names(goingBy(site, '', true))).toEqual([]);
  });
  it('is more than that when no equipment goes by those words, three at most', () => {
    expect(names(goingBy(site, 'switch 1', true))).toEqual(['Switch 01', 'Switch 10', 'Switch 11']);
    expect(names(goingBy(site, 'brew ser', true))).toEqual(['Brew server']);
    // Every word has to be in the name, or anything with a 9 in it would come up for a model nobody has heard of.
    expect(names(goingBy(site, 'Eaton 9PX', true))).toEqual([]);
    expect(names(goingBy(site, 'brew 9PX', true))).toEqual([]);
  });
  it('is never a shelf or a cable tidy', () => {
    expect(names(goingBy(site, 'Cable tidy', true))).toEqual([]);
  });
});

describe('what is waiting for a place in a rack', () => {
  it('is offered for the empty unit somebody picked, if it goes in there', () => {
    expect(names(waitingFor(site, unit(8)))).toEqual([...Array.from({ length: 12 }, (_, i) => `Switch ${String(i + 1).padStart(2, '0')}`), 'Big server']);
    // Something in another room is not on its way to this rack, and nothing two units high goes between two things.
    expect(names(waitingFor(site, unit(8)))).not.toContain('Bar switch');
    expect(names(waitingFor(site, unit(18)))).not.toContain('Big server');
    expect(waitingFor(site, unit(22))).toEqual([]);
  });
  it('is not brought up anywhere else', () => {
    expect(waitingFor(site, undefined)).toEqual([]);
    expect(waitingFor(site, inRoom('room-comms'))).toEqual([]);
  });
});

describe('how it is shown', () => {
  const show = (typed: string, place?: Place, isBusy = false) => renderToStaticMarkup(<Known site={site} title="In the record already" found={goingBy(site, typed, true)} place={place} {...(isBusy ? {} : { onShow: () => {}, onPut: () => {} })} />);
  it('offers to put it in the unit, or to show it when it is in a rack already', () => {
    expect(show('Switch 02', unit(8))).toContain('aria-label="Put it here: Switch 02"');
    expect(words(show('Switch 02', unit(8)))).toContain('24-port switch, Comms cupboard');
    expect(show('Core switch', unit(8))).toContain('aria-label="Show it: Core switch"');
    expect(show('Switch 02')).toContain('aria-label="Show it: Switch 02"');
    // Both would close the window, and whatever is half filled in along with it.
    expect(show('Switch 02', unit(8), true)).not.toContain('<button');
  });
});

describe('a name that something else has', () => {
  const says = (name: string, self?: string): string => words(renderToStaticMarkup(
    <DeviceFields site={site} template={typeOf('gen-switch-24')} draft={{ ...newDraft(typeOf('gen-switch-24')), name }} onChange={() => {}} slips={{}} onSlips={() => {}} self={self} show="few" />));
  it('is pointed out while something is being added', () => {
    expect(says('switch 2')).toContain('There is already a device called that, in Comms cupboard.');
    expect(says('Core switch')).toContain('There is already a device called that, in Main rack, unit 22.');
    expect(says('Big server')).toContain('There is already a device called that.');
    expect(says('Switch 13')).not.toContain('already');
  });
  it('is no news about something that has had that name all along', () => {
    expect(says('Switch 02', 'switch-02')).not.toContain('already');
    expect(says('Switch 02', 'core')).not.toContain('already');
  });
});

describe('putting something from the record in the empty unit', () => {
  const put = (id: string, place: Place): { said: string; where: string; ops: string[] } => {
    const ops = putHere(site, lookup(site).device.get(id)!, place);
    const after = applyOps(site, ops).site;
    return { said: sayEdit(site, ops), where: whereIs(after, lookup(after).device.get(id)!), ops: ops.map((o) => o.op) };
  };
  it('moves it there and changes nothing else about it', () => {
    expect(put('switch-02', unit(18))).toEqual({ said: 'Moved Switch 02 to unit 18 of Main rack', where: 'Main rack, unit 18', ops: ['device.update'] });
  });
  it('gives something small a shelf to stand on', () => {
    expect(put('music', unit(8))).toEqual({ said: 'Moved Music player to unit 8 of Main rack, on a new shelf', where: 'Main rack, unit 8', ops: ['device.add', 'device.update'] });
  });
  it('is only for what is not in a rack yet and fits there', () => {
    const can = (id: string, place?: Place): boolean => goesHere(site, lookup(site).device.get(id)!, place);
    expect([can('switch-02', unit(18)), can('music', unit(8)), can('music', unit(18)), can('switch-02', unit(22)), can('core', unit(18)), can('switch-02'), can('switch-02', inRoom('room-comms'))]).toEqual([true, true, false, false, false, false, false]);
  });
});
