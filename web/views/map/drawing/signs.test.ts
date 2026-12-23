import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import type { Site } from '../../../../shared/schema.ts';
import { MID, NEAR } from '../move/view.ts';
import { campus, chain, loops, star, twoWays } from '../plan/made-up.ts';
import type { Box, PlacedThing, Plan } from '../plan/flat.ts';
import { planMap, type Ask } from '../plan/plan.ts';
import { wiringOf } from '../plan/wiring.ts';
import { farOf, smallBox } from './panels.ts';
import { boxOf, furtherOut, showsLamp, signsOf, uncovered, type Sign } from './signs.ts';

const SITES: [string, Site][] = [['the sample', demoSite()], ['a campus', campus(40, 24)], ['one big switch', star(300, 14)], ['a chain', chain(12, 5)], ['loops', loops()], ['two ways in', twoWays()]];
const WAYS: Omit<Ask, 'keep'>[] = [{ by: 'cable', shape: 'wide' }, { by: 'room', shape: 'wide' }, { by: 'cable', shape: 'tall' }, { by: 'room', shape: 'tall' }];
const OUT = [['mid', NEAR - 0.01], ['mid', 0.55], ['mid', MID], ['far', MID - 0.01], ['far', 0.25], ['far', 0.16], ['far', 0.1]] as const;
const cover = (a: Box, b: Box, slack: number): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > slack && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > slack;
const said = (s: Sign): string => `“${s.text || s.detail}” (${s.kind}/${s.id})`;
const off = () => 'off' as const;

describe('words from further out', () => {
  for (const [name, site] of SITES) it(`never cover each other on ${name}, and “Internet” is never cut short`, () => {
    const w = wiringOf(site);
    for (const way of WAYS) {
      const plan = planMap(site, way);
      for (const [level, k] of OUT) {
        const signs = signsOf(plan, w, level, k);
        const boxes = signs.map((s) => ({ s, box: boxOf(s, k) }));
        // Two screen pixels may touch: letters do not fill the whole height of a line.
        for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) if (cover(a.box, b.box, 2.5 / k)) expect.fail(`${way.by} ${way.shape} at ${k}: ${said(a.s)} covers ${said(b.s)}`);
        for (const s of signs) if (s.kind === 'internet') expect(s.text || s.detail).toMatch(/^(Internet|Where the internet comes in)$/);
      }
    }
  });

  const site = demoSite();
  const w = wiringOf(site);
  const strip = planMap(site, { by: 'cable', shape: 'tall' });
  const rooms = planMap(site, { by: 'room', shape: 'tall' });
  const named = (signs: Sign[], text: string): Sign => signs.find((s) => s.text === text) as Sign;

  it('read like an index far out on a phone: each to the right of what it names, on one line', () => {
    const signs = signsOf(strip, w, 'far', 0.19);
    for (const text of ['Fibre box', 'Firewall', 'Core switch', 'Taproom', 'Packaging switch', 'Office switch']) expect(named(signs, text), text).toBeDefined();
    const { hubs } = farOf(strip);
    for (const s of signs) {
      if (s.detail) expect(s.detailY).toBe(s.y);
      const at = s.kind === 'plate' ? strip.things.get(s.id) : s.kind === 'hub' ? hubs.find((h) => h.id === s.id) : undefined;
      if (at) expect(s.x).toBeGreaterThan(at.x + at.w);
    }
  });
  it('go inside the panels once those are wide enough', () => {
    const inside = (k: number): boolean => { const { hubs } = farOf(rooms); return signsOf(rooms, w, 'far', k).filter((s) => s.kind === 'hub').every((s) => { const h = hubs.find((x) => x.id === s.id) as Box; return s.x > h.x && s.x < h.x + h.w; }); };
    expect(inside(0.34)).toBe(true);
    expect(inside(0.2)).toBe(false);
  });
  it('stand at the top of a panel several screens long, and in the middle of a short one', () => {
    const big = campus(40, 24);
    const plan = planMap(big, { by: 'room', shape: 'tall' });
    const comms = farOf(plan).hubs.find((h) => h.id === 'comms') as Box;
    expect((named(signsOf(plan, wiringOf(big), 'far', 0.1), 'Comms room').y - comms.y) * 0.1).toBeCloseTo(16);
    const taproom = farOf(rooms).hubs.find((h) => h.id === 'room-taproom') as Box;
    expect(named(signsOf(rooms, w, 'far', 0.19), 'Taproom').y).toBeCloseTo(taproom.y + taproom.h / 2);
  });
  it('say where the internet comes in', () => {
    const wide = signsOf(planMap(site, { by: 'room', shape: 'wide' }), w, 'far', 0.3);
    expect(named(wide, 'Comms cupboard').detail).toContain('where the internet comes in');
    expect(signsOf(rooms, w, 'far', 0.19).some((s) => s.kind === 'internet' && s.detail === 'Where the internet comes in')).toBe(true);
  });
  it('put a name before a light, unless the light has something to say', () => {
    const at = { x: 0, y: 0, w: 200, h: 50 };
    const [short, long] = ['Core switch', 'The switch behind the bar'];
    expect(showsLamp(at, short, 'good', 0.6)).toBe(true);
    expect(showsLamp(at, long, 'good', 0.6)).toBe(false);
    expect(showsLamp(at, long, 'bad', 0.6)).toBe(true);
    expect(showsLamp(at, short, 'bad', 0.4)).toBe(false);
    const cut = (light: () => 'off' | 'bad'): string => signsOf(strip, w, 'mid', 0.5, light).find((s) => s.id === 'lte')?.text ?? '';
    expect(cut(() => 'bad').length).toBeLessThanOrEqual(cut(off).length);
  });
});

describe('what is drawn around them', () => {
  const site = campus(12, 20);
  const w = wiringOf(site);
  const drawnAt = (way: Omit<Ask, 'keep'>, k: number): { plan: Plan; signs: Sign[]; left: PlacedThing[] } => { const plan = planMap(site, way); const signs = signsOf(plan, w, 'far', k); const drawn = uncovered(plan, signs, k); return { plan, signs, left: [...plan.things.values()].filter((t) => drawn.has(t.id)) }; };
  it('is every light no words are written over', () => {
    const { plan, signs, left } = drawnAt(WAYS[1], 0.25);
    for (const t of left) for (const s of signs.filter((x) => x.kind === 'hub')) expect(cover(smallBox(t, 0.25), boxOf(s, 0.25), 0)).toBe(false);
    expect(left.length).toBeGreaterThan(plan.things.size * 0.7);
    expect(left.every((t) => t.look === 'row')).toBe(true);
  });
  it('is the gear above the panels too, by cable', () => {
    const { left } = drawnAt(WAYS[0], 0.25);
    expect(left.filter((t) => t.look === 'plate').map((t) => t.id).sort()).toEqual(['box', 'core', 'router']);
  });
  it('is the gear in each room on a phone, as far as it is clear of the name', () => {
    const far = drawnAt(WAYS[3], 0.1).left.map((t) => t.id);
    expect(far).toEqual(expect.arrayContaining(['box', 'router', 'core', 'sw-4']));
    const closer = drawnAt(WAYS[3], 0.3);
    for (const t of closer.left) for (const s of closer.signs) expect(cover(smallBox(t, 0.3), boxOf(s, 0.3), 0), `${t.id} under ${s.text}`).toBe(false);
  });
  it('is only worked out once for the drawing and the mouse', () => {
    const plan = planMap(site, WAYS[0]);
    const first = furtherOut(plan, w, 'far', 0.25, off);
    expect(furtherOut(plan, w, 'far', 0.25, off)).toBe(first);
    expect(furtherOut(plan, w, 'mid', 0.5, off)).not.toBe(first);
    expect(furtherOut(plan, w, 'mid', 0.5, off).drawn.size).toBe(plan.things.size);
  });
});
