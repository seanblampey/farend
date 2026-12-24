import { describe, expect, it } from 'vitest';
import { faceplate } from '../../shared/faceplate.ts';
import { GENERIC } from '../../shared/library/generic.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { RACK_UNIT, RACK_WIDTH, makeTemplate } from '../../shared/make.ts';
import type { DeviceKind, Template } from '../../shared/schema.ts';
import { fitTape, gaps, jackPrint, jackRect, layFace, wantsTape, wordsRoom, wrap, type Measure, type Rect } from './faces.ts';

const measure: Measure = (text) => text.length * 0.52;
const hits = (a: Rect, b: Rect): boolean => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.y0 < b.y1 - 0.01 && a.y1 > b.y0 + 0.01;
const NAMES: Partial<Record<DeviceKind, string>> = { switch: 'Core switch', server: 'Brew server', ups: 'Packaging battery backup' };

describe('laying out a face', () => {
  it('never prints or cuts anything over a jack, or off the edge, on any model there is', () => {
    for (const t of LIBRARY) for (const side of ['front', 'rear'] as const) {
      const plate = faceplate(t);
      const f = layFace({ name: NAMES[t.kind] ?? `The ${t.model}`, kind: t.kind }, t, plate, side, measure);
      const jacks = (side === 'front' ? plate.front : plate.rear).map((j) => jackRect(j, t));
      const parts = [...f.vents.map((v) => v.rect), ...f.bays, ...(f.screen ? [f.screen] : []), ...(f.tape ? [f.tape.rect] : [])];
      parts.forEach((p, i) => {
        expect(p.x0, t.id).toBeGreaterThanOrEqual(-t.width / 2);
        expect(p.x1, t.id).toBeLessThanOrEqual(t.width / 2);
        expect(p.y0, t.id).toBeGreaterThanOrEqual(0);
        expect(p.y1, t.id).toBeLessThanOrEqual(t.height);
        for (const j of jacks) expect(hits(p, j), `${t.id} ${side}`).toBe(false);
        for (const q of parts.slice(i + 1)) expect(hits(p, q), `${t.id} ${side} parts`).toBe(false);
      });
    }
  });
  it('finds room for a readable name on every sort of rack gear', () => {
    for (const t of GENERIC.filter((x) => x.form === 'rack')) {
      const f = layFace({ name: NAMES[t.kind] ?? 'Front counter', kind: t.kind }, t, faceplate(t), 'front', measure);
      expect(f.tape, t.id).not.toBeNull();
      expect(f.tape!.size, t.id).toBeGreaterThanOrEqual(3.2);
    }
  });
  it('gives servers and storage drive bays, and battery backups a screen', () => {
    const face = (id: string) => { const t = GENERIC.find((x) => x.id === id)!; return layFace({ name: t.model, kind: t.kind }, t, faceplate(t), 'front', measure); };
    expect(face('gen-server-1u').bays.length).toBeGreaterThanOrEqual(4);
    expect(face('gen-storage-2u').bays.length).toBe(8);
    expect(face('gen-storage').bays.length).toBeGreaterThanOrEqual(2);
    expect(face('gen-ups-2u').screen).not.toBeNull();
  });
  it('draws as many drives as a type says it has, with its name still on it', () => {
    const known = LIBRARY.filter((t) => t.drives != null);
    expect(known.length).toBeGreaterThan(60);
    for (const t of known) {
      const f = layFace({ name: 'Backup storage', kind: t.kind }, t, faceplate(t), 'front', measure);
      expect(f.bays, t.id).toHaveLength(t.drives!);
      expect(f.tape, t.id).not.toBeNull();
    }
  });
  it('fits up to 24 drives in a rack, inside the edges and clear of each other', () => {
    for (const units of [1, 2, 3, 4]) for (const inches of [19, 10] as const) for (let n = 0; n <= 24; n++) {
      const t = makeTemplate({ id: 'x', maker: '', model: 'X', kind: 'storage', units, width: RACK_WIDTH[inches], height: units * RACK_UNIT - 0.8, drives: n });
      const { bays } = layFace({ name: 'Backup storage', kind: 'storage' }, t, faceplate(t), 'front', measure);
      // A single unit has room for a dozen of the small ones, and a 10-inch one for half that.
      const [least, most] = inches === 19 ? [units === 1 ? 12 : 24, 24] : [units === 1 ? 6 : 12, 24];
      expect(bays.length, `${n} in ${units} units, ${inches}-inch`).toBeGreaterThanOrEqual(Math.min(n, least));
      expect(bays.length, `${n} in ${units} units, ${inches}-inch`).toBeLessThanOrEqual(Math.min(n, most));
      bays.forEach((b, i) => {
        expect(b.x0).toBeGreaterThan(-t.width / 2 + 16 * (inches / 19)); expect(b.x1).toBeLessThan(t.width / 2 - 16 * (inches / 19));
        expect(b.y0).toBeGreaterThanOrEqual(0); expect(b.y1).toBeLessThanOrEqual(t.height);
        for (const c of bays.slice(i + 1)) expect(hits(b, c)).toBe(false);
      });
    }
  });
  it('leaves the tape off a tidy that is only called a tidy', () => {
    const t = GENERIC.find((x) => x.id === 'gen-tidy-1u')!;
    expect(wantsTape({ name: 'Cable tidy', kind: 'cable-manager' }, t)).toBe(false);
    expect(wantsTape({ name: 'Tidy above core', kind: 'cable-manager' }, t)).toBe(true);
  });
});

describe('printing beside a jack', () => {
  const number: (text: string) => number = (text) => text.length * 0.5;
  it('keeps every number on bare metal of its own, on any model there is', () => {
    let printed = 0;
    for (const t of LIBRARY) for (const ports of [faceplate(t).front, faceplate(t).rear]) {
      const jacks = ports.map((j) => jackRect(j, t));
      const numbers = ports.flatMap((j) => jackPrint(j, t, number).number?.rect ?? []);
      printed += numbers.length;
      numbers.forEach((n, i) => {
        expect(n.y0, t.id).toBeGreaterThanOrEqual(0);
        expect(n.y1, t.id).toBeLessThanOrEqual(t.height);
        // The widest numbers may reach a hair past their own jack.
        const print = { ...n, x0: n.x0 + 0.3, x1: n.x1 - 0.3 };
        for (const j of jacks) expect(hits(print, j), `${t.id}: a number over a jack`).toBe(false);
        for (const m of numbers.slice(i + 1)) expect(hits(n, m), `${t.id}: two numbers on one another`).toBe(false);
      });
    }
    expect(printed).toBeGreaterThan(11_000);
  });
  it('never puts a light on the edge of its own jack', () => {
    for (const t of LIBRARY) for (const ports of [faceplate(t).front, faceplate(t).rear]) for (const j of ports) {
      const { light } = jackPrint(j, t, number);
      if (!light) continue;
      const r = jackRect(j, t);
      expect(Math.max(r.y0 - light.y, light.y - r.y1), `${t.id} ${j.id}`).toBeGreaterThanOrEqual(0.75 + 0.3);
    }
  });
  it('has no lights on a patch panel or by a power socket', () => {
    const at = (id: string, port: string) => { const t = LIBRARY.find((x) => x.id === id)!; const p = faceplate(t); return jackPrint([...p.front, ...p.rear].find((j) => j.id === port)!, t, number); };
    expect(at('gen-panel-24', 'p-1').light).toBeNull();
    expect(at('gen-server-1u', 'psu-1').light).toBeNull();
    expect(at('gen-server-1u', 'usb-1').light).toBeNull();
    expect(at('gen-switch-24', 'lan-1').light).not.toBeNull();
  });
  it("finds room for somebody's own words clear of the jacks and the numbers, or says there is none", () => {
    const panel = GENERIC.find((x) => x.id === 'gen-panel-48')!;
    const rows = (count: number, inRows: number, height: number): Template => ({ ...panel, id: `rows-${inRows}`, height, groups: [{ ...panel.groups[0], count, rows: inRows }] });
    const fits = (t: Template): number => {
      const ports = faceplate(t).front;
      const found = ports.map((j) => wordsRoom(j, ports, t, number));
      found.forEach((room, i) => {
        if (!room) return;
        const own = `${t.id} ${ports[i].id}`;
        expect(room.y0, own).toBeGreaterThanOrEqual(0);
        expect(room.y1, own).toBeLessThanOrEqual(t.height);
        for (const o of ports) expect(hits(room, jackRect(o, t)), `${own}: over ${o.id}`).toBe(false);
        for (const o of ports) { const n = jackPrint(o, t, number).number; if (n) expect(hits(room, n.rect), `${own}: over the number of ${o.id}`).toBe(false); }
        found.slice(i + 1).forEach((other) => { if (other) expect(hits(room, other), `${own}: over other words`).toBe(false); });
      });
      return found.filter(Boolean).length;
    };
    for (const t of LIBRARY.filter((x) => x.kind === 'patch-panel')) expect(fits(t), t.id).toBe(faceplate(t).front.length);
    // Packed panels have no metal left for tape beside a number.
    expect(fits(rows(48, 2, 43.65))).toBe(0);
    expect(fits(rows(72, 3, 43.65))).toBe(0);
    expect(fits(rows(96, 4, 132))).toBeGreaterThanOrEqual(48);
  });
  it("keeps somebody's own words off the name of the panel", () => {
    const t = GENERIC.find((x) => x.id === 'gen-panel-24')!;
    const ports = faceplate(t).front;
    const name = layFace({ name: 'Patch panel A', kind: 'patch-panel' }, t, faceplate(t), 'front', measure).tape!.rect;
    for (const j of ports) expect(hits(wordsRoom(j, ports, t, number, [name])!, name), j.id).toBe(false);
  });
});

describe('fitting words', () => {
  it('breaks a long name evenly', () => {
    expect(wrap('Packaging battery backup', 2, (l) => l.length)).toEqual(['Packaging', 'battery backup']);
    expect(wrap('Till', 3, (l) => l.length)).toEqual(['Till']);
  });
  it('uses more lines only when that makes the words larger, and gives up when they would be tiny', () => {
    const tall = fitTape('Core switch', { x0: 0, y0: 0, x1: 23, y1: 40 }, measure)!;
    expect(tall.lines).toEqual(['Core', 'switch']);
    const wide = fitTape('Core switch', { x0: 0, y0: 0, x1: 120, y1: 12 }, measure)!;
    expect(wide.lines).toEqual(['Core switch']);
    expect(fitTape('Core switch', { x0: 0, y0: 0, x1: 8, y1: 8 }, measure)).toBeNull();
  });
  it('finds the empty rectangles between things', () => {
    const found = gaps({ x0: 0, y0: 0, x1: 100, y1: 40 }, [{ x0: 20, y0: 10, x1: 60, y1: 30 }]);
    expect(found).toContainEqual({ x0: 60, y0: 0, x1: 100, y1: 40 });
    expect(found).toContainEqual({ x0: 0, y0: 0, x1: 20, y1: 40 });
    expect(found).toContainEqual({ x0: 0, y0: 30, x1: 100, y1: 40 });
    expect(found).toHaveLength(4);
  });
});
