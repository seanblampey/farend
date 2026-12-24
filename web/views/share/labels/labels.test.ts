import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { makeCable, makeDevice, makeSite, placeEnd, portEnd } from '../../../../shared/make.ts';
import type { DeviceKind, Site } from '../../../../shared/schema.ts';
import { PAPER } from '../print/paper.ts';
import { shortNames } from './codes.ts';
import { designLabels, tapeLength, type Look } from './design.ts';
import { clipTo, fitWords, widthOf } from './fit.ts';
import { dealOut, keepOnSheet, nextStart, perSheet, placeOf } from './sheets.ts';
import { STOCK, TAPES, describeGrid, gridProblem, usualStock, type Grid } from './stock.ts';
import { around, labelsFor, marksOf, pickCables } from './text.ts';

const site = demoSite();
const grid = (code: string): Grid => STOCK.find((s) => s.code === code)!.grid;

describe('sheets of labels', () => {
  test('every one we know adds up and stays on its paper', () => {
    for (const { code, grid: g } of STOCK) {
      expect(gridProblem(g), code).toBeNull();
      const last = placeOf(g, perSheet(g) - 1);
      expect(last.x + g.width, code).toBeLessThanOrEqual(PAPER[g.paper].width);
      expect(last.y + g.height, code).toBeLessThanOrEqual(PAPER[g.paper].height);
      // The grid sits in the middle of the sheet, or a number has been copied wrongly.
      expect(Math.abs(PAPER[g.paper].width - (last.x + g.width) - g.left), code).toBeLessThan(1.6);
      expect(Math.abs(PAPER[g.paper].height - (last.y + g.height) - g.top), code).toBeLessThan(2.6);
    }
    expect(new Set(STOCK.map((s) => s.id)).size).toBe(STOCK.length);
  });
  test('hold what it says on the packet', () => {
    const held: Record<string, number> = { L4731: 189, L4732: 80, L7651: 65, L7636: 48, L7654: 40, L6011: 27, L7159: 24, L7160: 21, L7163: 14, 5167: 80, 5366: 30, 5160: 30, 5161: 20 };
    for (const s of STOCK) expect(perSheet(s.grid), s.code).toBe(held[s.code]);
    expect(describeGrid(grid('L7160'))).toBe('21 a sheet, 63.5 by 38.1 mm');
    for (const paper of ['a4', 'letter'] as const) expect(STOCK.find((s) => s.id === usualStock(paper))?.grid.paper).toBe(paper);
  });
  test('someone measured themselves: says what is wrong in millimetres', () => {
    const g = grid('L7160');
    expect(gridProblem({ ...g, across: 4 })).toBe('4 labels across come to 268.8 mm with the left edge, and A4 is 210 mm wide.');
    expect(gridProblem({ ...g, down: 8 })).toMatch(/^8 labels down come to 320 mm with the top edge/);
    expect(gridProblem({ ...g, width: 0 })).toMatch(/at least 5 mm/);
    expect(gridProblem({ ...g, across: 2.5 })).toMatch(/whole numbers/);
    expect(gridProblem({ ...g, gapX: -1 })).toMatch(/less than nothing/);
    expect(gridProblem({ ...g, paper: 'letter' })).toMatch(/Letter is 279\.4 mm tall/);
  });
});

describe('dealing labels out', () => {
  const g = grid('L7160');
  const n = (count: number) => Array.from({ length: count }, (_, i) => i);
  test('goes across, then down', () => {
    expect(placeOf(g, 0)).toEqual({ x: 7.21, y: 15.15 });
    expect(placeOf(g, 1).x).toBeCloseTo(7.21 + 63.5 + 2.54);
    expect(placeOf(g, 3)).toEqual({ x: 7.21, y: 15.15 + 38.1 });
  });
  test('fills whole sheets, with the rest left blank', () => {
    const sheets = dealOut(n(25), g);
    expect(sheets.map((s) => s.length)).toEqual([21, 21]);
    expect(sheets[1].filter((x) => x !== null)).toEqual([21, 22, 23, 24]);
  });
  test('starts part way down a used sheet, and only on the first one', () => {
    const sheets = dealOut(n(20), g, 5);
    expect(sheets[0].slice(0, 5)).toEqual([null, null, null, null, 0]);
    expect(sheets[1].slice(0, 4)).toEqual([17, 18, 19, null]);
  });
  test('knows where the next lot starts', () => {
    expect(nextStart(20, g, 5)).toBe(4);
    expect(nextStart(21, g)).toBe(1);
    expect(nextStart(132, g)).toBe(7);
    expect(dealOut(n(20), g, 5).flat().lastIndexOf(19) % perSheet(g) + 2).toBe(nextStart(20, g, 5));
  });
  test('never starts on a label that is not there', () => {
    expect([keepOnSheet(g, 0), keepOnSheet(g, 999), keepOnSheet(g, NaN), keepOnSheet(g, 3.9)]).toEqual([1, 21, 1, 3]);
    expect(dealOut(n(1), g, 999)).toHaveLength(1);
    expect(dealOut([], g, 5)).toEqual([]);
  });
});

describe('fitting words', () => {
  test('uses the biggest type that fits', () => {
    const { size, lines } = fitWords('A-17', { width: 40, height: 10 }, { most: 11, least: 2 });
    expect(lines).toEqual(['A-17']);
    expect(size).toBe(10);
    const tight = fitWords('CORE 17', { width: 12, height: 30 }, { most: 11, least: 2 });
    expect(widthOf('CORE 17') * tight.size).toBeCloseTo(12);
  });
  test('breaks before to, and never leaves it hanging', () => {
    expect(fitWords('CORE 17 to PP-A 17', { width: 14, height: 12 }, { most: 3, least: 1.7, rows: 2, leading: 1.2 }).lines).toEqual(['CORE 17', 'to PP-A 17']);
    for (let width = 6; width < 40; width += 1.5) for (const line of fitWords('CORE 10 to PACKAGING 10 for LABEL PRINTER', { width, height: 14 }, { most: 3, least: 1.7, rows: 3, leading: 1.2 }).lines) expect(line).not.toMatch(/ (to|for)$/);
  });
  test('cuts what will never fit, and says so with a …', () => {
    const { size, lines } = fitWords('EXTRAORDINARILY LONG CABLE NAME', { width: 12, height: 3 }, { most: 5, least: 2, rows: 1 });
    expect(size).toBe(2);
    expect(lines[0]).toMatch(/…$/);
    expect(widthOf(lines[0]) * size).toBeLessThanOrEqual(12);
    expect(clipTo('SHORT', 2, 100)).toBe('SHORT');
    for (let width = 1; width < 30; width += 0.25) {
      const cut = clipTo('Bar, back 🍺, left', 2, width);
      expect(cut).not.toMatch(/[,\s]…$/);
      expect(cut.isWellFormed()).toBe(true);
    }
  });
});

describe('short names', () => {
  const named = (...devices: [string, DeviceKind][]) => [...shortNames(makeSite({ name: 'x', devices: devices.map(([name, kind], i) => makeDevice({ id: `d${i}`, name, kind, templateId: 't', place: { type: 'room', roomId: null, spot: '' } })) })).values()];
  test('are what people write', () => {
    expect(named(['Core switch', 'switch'], ['Patch panel A', 'patch-panel'], ['Firewall', 'firewall'], ['Till 2', 'till'], ['Taproom access point 2', 'access-point'], ['Accounts computer', 'computer'])).toEqual(['CORE', 'PP-A', 'FIREWALL', 'TILL 2', 'TAPROOM AP 2', 'ACCOUNTS PC']);
  });
  test('are never the same twice, and earlier equipment keeps its name', () => {
    expect(named(['Office switch', 'switch'], ['Office switch', 'switch'], ['Office switch', 'switch'])[0]).toBe('OFFICE');
    const all = named(...Array.from({ length: 40 }, (): [string, DeviceKind] => ['A very long name for some equipment', 'other']));
    expect(new Set(all).size).toBe(40);
    for (const x of all) expect(x.length).toBeLessThanOrEqual(16);
  });
  test('are all different in the sample', () => { const all = [...shortNames(site).values()]; expect(new Set(all).size).toBe(site.devices.length); });
});

describe('what a label says', () => {
  const lead = site.cables.filter((c) => c.id === 'lead-core-17');
  test('its own label, then its own end first', () => {
    const [near, far] = labelsFor(site, lead, 'own', false);
    expect([near.big, near.small]).toEqual(['A-17', ['CORE 17 to PP-A 17']]);
    expect([far.big, far.small]).toEqual(['A-17', ['PP-A 17 to CORE 17']]);
  });
  test('or the two ends, and what the cable is for', () => {
    const [near] = labelsFor(site, lead, 'ends', true);
    expect([near.big, near.small]).toEqual(['CORE 17', ['to PP-A 17', 'for TAPROOM AP']]);
  });
  test('names a socket only when there is another of its sort', () => {
    const ends = (label: string) => labelsFor(site, site.cables.filter((c) => c.label === label), 'ends', false).map((x) => x.big);
    expect(ends('RECORDER')).toEqual(['CORE 45', 'CAMERA RECORDER']); // it has one network port, and a USB one nobody would mix it up with
    expect(ends('UPS TO STRIP')).toEqual(['POWER STRIP', 'UPS P1']);
  });
  test('falls back to the ends when a cable has no label of its own', () => expect(labelsFor(site, site.cables.filter((c) => c.id === 'desk-front'), 'own', false)[0].big).toMatch(/^FRONT DESK/));
  test('leaves out the end that is in the street', () => expect(labelsFor(site, site.cables.filter((c) => c.label === 'STREET FIBRE'), 'own', false)).toHaveLength(1));
  test('goes port by port, so the pile matches the rack', () => {
    const ports = pickCables(site, { type: 'device', id: 'core' }).slice(0, 5).map((c) => c.label);
    expect(ports).toEqual(['A-01', 'A-02', 'A-03', 'A-05', 'A-06']);
  });
  test('leaves enough bare to go round the cable', () => { expect(around('cat6')).toBeGreaterThan(Math.PI * 6); expect(around('cat6a')).toBeGreaterThan(around('fiber-single')); });
  test('goes round any network cable when nobody has written down the type', () => { for (const kind of ['cat5e', 'cat6', 'cat6a', 'cat7'] as const) expect(around('unknown')).toBeGreaterThanOrEqual(around(kind)); });
});

describe('which cables', () => {
  test('all, one rack, one switch', () => {
    expect(pickCables(site, { type: 'all' })).toHaveLength(site.cables.length);
    const [rack, one] = [pickCables(site, { type: 'rack', id: 'rack-pack' }), pickCables(site, { type: 'device', id: 'pack-switch' })];
    expect(rack.length).toBeGreaterThan(one.length);
    for (const c of one) expect([c.a, c.b].some((e) => e.type === 'port' && e.deviceId === 'pack-switch')).toBe(true);
  });
  test('only new ones: never printed, or different since', () => {
    const printed = Object.fromEntries(marksOf(site));
    expect(pickCables(site, { type: 'new' }, {})).toHaveLength(site.cables.length);
    expect(pickCables(site, { type: 'new' }, printed)).toEqual([]);
    const renamed: Site = { ...site, cables: site.cables.map((c) => (c.id === 'lead-core-17' ? { ...c, label: 'A-99' } : c)) };
    expect(pickCables(renamed, { type: 'new' }, printed).map((c) => c.id)).toEqual(['lead-core-17']);
    // A new length or colour changes nothing that is printed on the label.
    const longer: Site = { ...site, cables: site.cables.map((c) => ({ ...c, meters: 99, color: '#ffffff' })) };
    expect(pickCables(longer, { type: 'new' }, printed)).toEqual([]);
  });
});

describe('arranging a label', () => {
  const labels = labelsFor(site, pickCables(site, { type: 'all' }), 'own', true);
  const inside = (look: Look, g: Grid) => {
    for (const [i, d] of designLabels(labels, g, look).entries()) {
      for (const side of d.sides) for (const w of side.words) {
        const [across, down] = side.turned ? [side.height, side.width] : [side.width, side.height];
        const what = `${look} ${g.width}x${g.height} ${labels[i].key} ${w.text}`;
        expect(w.x, what).toBeGreaterThanOrEqual(-0.01);
        expect(w.x + widthOf(w.text) * w.size, what).toBeLessThanOrEqual(across + 0.05);
        expect(w.y, what).toBeLessThanOrEqual(down + 0.05);
        expect(w.y - w.size * 0.73, what).toBeGreaterThanOrEqual(-0.05);
      }
    }
  };
  test('no word runs off any label we know, flag or flat', () => { for (const { grid: g } of STOCK) { inside('flag', g); inside('flat', g); } });
  test('a flag says the same on both halves, with room for the cable between', () => {
    const g = grid('L7160');
    for (const [i, d] of designLabels(labels, g, 'flag').entries()) {
      const [left, right] = d.sides;
      expect(right.words).toEqual(left.words);
      expect(d.bare!.width).toBe(labels[i].around);
      expect(left.x + left.width).toBeLessThanOrEqual(d.bare!.x);
      expect(right.x).toBeGreaterThanOrEqual(d.bare!.x + d.bare!.width);
      expect(left.x).toBeCloseTo(g.width - right.x - right.width);
    }
  });
  test('all of them read the same way round', () => expect(new Set(designLabels(labels, grid('L7651'), 'flag').flatMap((d) => d.sides.map((x) => x.turned))).size).toBe(1));
  test('owns up when a label is too small to read', () => {
    expect(designLabels(labels, grid('L7160'), 'flag').every((d) => d.readable)).toBe(true);
    expect(designLabels(labels, { width: 12, height: 8 }, 'flag').every((d) => d.readable)).toBe(false);
  });
  test('tape is only as long as the words need', () => {
    const one = labels.find((x) => x.key === 'lead-core-17/a')!;
    for (const tape of TAPES) {
      const length = tapeLength(one, tape, 'flat');
      expect(length, `${tape} mm`).toBeGreaterThan(7);
      expect(length, `${tape} mm`).toBeLessThan(90);
      const [d] = designLabels([one], { width: length, height: tape }, 'flat');
      expect(d.readable, `${tape} mm`).toBe(true);
    }
    expect(tapeLength(one, 12, 'flag')).toBeGreaterThan(2 * tapeLength(one, 12, 'flat') - 6 + one.around - 6);
    // Wide tape is for more words, not for shouting: a flag on it stays about as long as one on 12 mm.
    expect(tapeLength(one, 24, 'flag')).toBeLessThan(tapeLength(one, 12, 'flag') * 1.3);
  });
});

test('a cable to a place in words is labelled with the place', () => {
  const [d] = [makeDevice({ id: 'sw', name: 'Core switch', kind: 'switch', templateId: site.devices.find((x) => x.id === 'core')!.templateId, place: { type: 'room', roomId: null, spot: '' } })];
  const small = makeSite({ name: 'x', devices: [d], templates: site.templates, cables: [makeCable({ id: 'c', a: portEnd('sw', 'lan-1'), b: placeEnd('Wall by the window') })] });
  expect(labelsFor(small, small.cables, 'ends', false).map((x) => [x.big, x.small[0]])).toEqual([['CORE 1', 'to WALL BY THE WINDOW'], ['WALL BY THE WINDOW', 'to CORE 1']]);
});
