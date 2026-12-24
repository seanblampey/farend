import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../shared/make.ts';
import type { PortGroup, Template } from '../../shared/schema.ts';
import { across, boxesOf, layFlat, sideToShow, socketSide } from './flat.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;
const box = (...groups: Partial<PortGroup>[]): Template =>
  makeTemplate({ id: 'mine', maker: '', model: 'Mine', kind: 'other', form: 'desktop', width: 200, height: 40, groups: groups.map((g, i) => makeGroup({ id: `g${i}`, kind: 'rj45', count: 1, ...g })) });

describe('which side has the sockets', () => {
  it('is the back for gear that keeps them there', () => {
    expect(socketSide(lib('ubnt-ucg-ultra'))).toBe('rear');
    expect(socketSide(lib('ubnt-u6-pro'))).toBe('rear');
    expect(socketSide(lib('gen-switch-8'))).toBe('front');
    expect(socketSide(lib('gen-switch-24'))).toBe('front');
    expect(socketSide(lib('gen-ups-2u'))).toBe('rear');
    expect(socketSide(lib('gen-pdu-1u'))).toBe('front'); // its outlets
    expect(socketSide(lib('gen-blank-1u'))).toBe('front');
  });
  it('goes by what people plug a network into, not by USB, a console port or one set aside for managing it', () => {
    expect(socketSide(lib('gen-server-1u'))).toBe('rear'); // two USB ports on the front
    expect(socketSide(lib('ubnt-unas-2'))).toBe('rear'); // one of each
    expect(socketSide(box({ kind: 'usb', count: 4, face: 'front' }, { face: 'rear' }))).toBe('rear');
    expect(socketSide(box({ role: 'management', face: 'front' }, { count: 4, face: 'rear' }))).toBe('rear');
    expect(socketSide(box({ role: 'management', face: 'rear' }, { kind: 'console', face: 'front' }))).toBe('rear');
  });
  it('is the side with the power when that is all it has', () => {
    expect(socketSide(box({ kind: 'dc', face: 'rear' }))).toBe('rear');
    expect(socketSide(box({ kind: 'outlet', count: 6, face: 'rear' }, { kind: 'inlet', face: 'front' }))).toBe('rear');
  });
});

describe('which side to know it by', () => {
  it('is the one with the drives, or else the sockets', () => {
    for (const id of ['gen-server-1u', 'dell-r740', 'synology-ds220-plus', 'ubnt-unas-pro']) expect(sideToShow(lib(id)), id).toBe('front');
    for (const id of ['watchguard-t45', 'ubnt-u6-lite', 'ubnt-ucg-ultra', 'gen-ups-2u']) expect(sideToShow(lib(id)), id).toBe('rear');
    for (const id of ['ubnt-usw-24-poe', 'ubnt-u6-iw', 'gen-pdu-1u']) expect(sideToShow(lib(id)), id).toBe('front');
  });
  it('is never a blank front when there is something on the back', () => {
    const blank = LIBRARY.filter((t) => sideToShow(t) === 'front' && !boxesOf(t, 'front').length && boxesOf(t, 'rear').length && !layFlat(t, 'front')?.bays.length);
    expect(blank.map((t) => t.id)).toEqual([]);
  });
});

describe('what is on a side', () => {
  it('leaves cable tidies, shelves and the back of a patch panel as they are', () => {
    expect(layFlat(lib('gen-tidy-1u'), 'front')).toBeNull();
    expect(layFlat(lib('gen-panel-24'), 'rear')).toBeNull();
    expect(layFlat(lib('gen-panel-24'), 'front', { name: 'Panel A', kind: 'patch-panel' })?.tape?.lines).toEqual(['Panel A']);
  });
  it('is worked out once for each type, and again for each name', () => {
    const t = lib('gen-switch-24');
    expect(layFlat(t, 'front')).toBe(layFlat(t, 'front'));
    expect(layFlat(t, 'front', { name: 'Core switch', kind: 'switch' })).not.toBe(layFlat(t, 'front', { name: 'Core switch', kind: 'switch' }));
    expect(layFlat(t, 'front')?.tape).toBeNull();
  });
  it('is listed from left to right in the millimetres of the face', () => {
    for (const t of LIBRARY) for (const side of ['front', 'rear'] as const) {
      const { ports, words, parts } = across(t, side);
      for (const { x, w } of [...ports, ...words, ...parts]) { expect(w, t.id).toBeGreaterThan(0); expect(x, t.id).toBeGreaterThan(-2.1); expect(x + w, t.id).toBeLessThan(t.width + 2.1); }
    }
  });
});
