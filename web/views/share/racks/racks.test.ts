import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { lookup, portsOf, templateOf, unitsHigh } from '../../../../shared/lookup.ts';
import { takesPower } from '../../../../shared/words.ts';
import { RackDrawing } from '../../../draw/RackDrawing.tsx';
import { PAPER, onItsSide, type Size } from '../print/paper.ts';
import { gearLists, portIds, withoutAddresses } from './gear.ts';
import { HEAD, MARGIN, WIDTHS, besideLists, middleOf, planRack, type Box } from './plan.ts';

const site = demoSite();
const l = lookup(site);
const papers: [string, Size][] = [['A4', onItsSide(PAPER.a4)], ['Letter', onItsSide(PAPER.letter)]];

describe('where things go on a rack sheet', () => {
  const inside = (b: Box, p: Size, what: string) => {
    expect(b.x, what).toBeGreaterThanOrEqual(MARGIN - 0.01);
    expect(b.y, what).toBeGreaterThanOrEqual(MARGIN - 0.01);
    expect(b.x + b.width, what).toBeLessThanOrEqual(p.width - MARGIN + 0.01);
    expect(b.y + b.height, what).toBeLessThanOrEqual(p.height - MARGIN + 0.01);
  };
  test('racks of every size stay on the paper, with room for at least one list beside them', () => {
    for (const [name, paper] of papers) for (const inches of [19, 10] as const) for (const units of [4, 9, 12, 24, 42, 48]) for (const widest of WIDTHS) {
      const what = `${units} units of ${inches} inch on ${name}, up to ${widest} mm`;
      const p = planRack({ units, inches }, paper, widest);
      for (const b of [p.drawing, p.names]) inside(b, paper, what);
      if (p.spare) inside(p.spare, paper, what);
      for (const c of [p.first, p.later]) {
        expect(c.x + c.columns * c.width + (c.columns - 1) * c.gap, what).toBeLessThanOrEqual(paper.width - MARGIN + 0.01);
        expect(c.y + c.height, what).toBeLessThanOrEqual(paper.height - MARGIN + 0.01);
        expect(c.columns, what).toBeGreaterThanOrEqual(1);
      }
      expect(p.names.x + p.names.width, what).toBeLessThan(p.first.x);
      expect(p.drawing.y, what).toBeGreaterThan(MARGIN + HEAD);
      if (p.spare) expect(p.spare.y, what).toBeGreaterThan(p.drawing.y + p.drawing.height);
      expect(p.first.width, `${what}: too narrow for a list`).toBeGreaterThan(40);
    }
  });
  test('the drawing keeps its shape', () => { const { drawing: d } = planRack({ units: 24, inches: 19 }, papers[0][1], 150); expect(d.width / d.height).toBeCloseTo((482.6 + 44) / (24 * 44.45 + 28), 3); });
  test('knows what is left beside a short list', () => {
    const { later } = planRack({ units: 9, inches: 19 }, papers[0][1], 150);
    expect(later.columns).toBeGreaterThan(1);
    expect(besideLists(later, later.columns)).toBeNull();
    const b = besideLists(later, 1)!;
    expect(b.x).toBeCloseTo(later.x + later.width + later.gap);
    expect(b.x + b.width).toBeCloseTo(later.x + later.columns * later.width + (later.columns - 1) * later.gap);
  });
});

describe('the names beside a rack line up with the drawing', () => {
  // The drawing belongs to someone else, so this reads the real thing.
  for (const rack of site.racks) {
    test(rack.name, () => {
      const drawn = renderToStaticMarkup(createElement(RackDrawing, { site, rackId: rack.id }));
      const [, , width, height] = /viewBox="([\d. -]+)"/.exec(drawn)![1].split(' ').map(Number);
      const plan = planRack(rack, papers[0][1], 150);
      expect(plan.drawing.width / plan.drawing.scale).toBeCloseTo(width, 1);
      expect(plan.drawing.height / plan.drawing.scale).toBeCloseTo(height, 1);
      const units = [...drawn.matchAll(/<text x="11" y="([\d.]+)"[^>]*>(\d+)<\/text>/g)].map((m) => ({ y: Number(m[1]) - 3.2, u: Number(m[2]) }));
      expect(units).toHaveLength(rack.units);
      for (const { y, u } of units) expect(middleOf(rack, u, 1)).toBeCloseTo(y, 1);
    });
  }
});

describe('the lists', () => {
  const main = gearLists(site, 'rack-main');
  const row = (gear: string, port: string) => main.find((x) => x.id === gear)?.rows.find((r) => r.key === port);
  test('go top to bottom, and leave out what has no ports', () => {
    expect(main.map((x) => x.name).slice(0, 4)).toEqual(['Patch panel A', 'Core switch', 'Patch panel B', 'Office switch']);
    expect(main.map((x) => x.unit)).toEqual([...main.map((x) => x.unit)].sort((a, b) => b - a));
  });
  test('say where each port really goes, and through what', () => {
    expect(row('core', 'lan-17')).toMatchObject({ port: '17', label: 'A-17', far: 'Taproom access point', via: 'via Patch panel A', viaPort: '17' });
    expect(row('core', 'lan-47')).toMatchObject({ far: 'Firewall LAN 1', via: '', viaPort: '' });
  });
  test('say what a panel jack is joined to on both sides', () => {
    expect(row('panel-a', 'p-17')).toMatchObject({ far: 'Taproom access point', via: 'from Core switch', viaPort: '17' });
    expect(row('panel-b', 'p-11')).toMatchObject({ far: 'Office switch 11', via: 'nothing behind it', viaPort: '' });
    expect(row('office-switch', 'lan-11')).toMatchObject({ far: 'Patch panel B 11', via: 'and no further' });
  });
  const many = (runs: string): number => (runs ? runs.split(', ').reduce((n, part) => { const m = /^(.*?)(\d+) to (?:.*?)(\d+)$/.exec(part); return n + (m ? Number(m[3]) - Number(m[2]) + 1 : 1); }, 0) : 0);
  test('account for every port, in use, free or not written down', () => {
    for (const x of main) {
      const d = l.device.get(x.id)!;
      const fedFromSomewhere = [...portsOf(templateOf(site, d)).values()].filter((p) => takesPower(p.kind) && !x.rows.some((r) => r.key === p.id));
      expect(x.rows.length + many(x.free) + many(x.unsaid) + fedFromSomewhere.length, x.name).toBe(portIds(site, d).length);
    }
  });
  test('never call something free that is plainly in use: the gear is running, so its power comes from somewhere', () => {
    const list = (id: string, from = main) => from.find((x) => x.id === id);
    expect(list('core')?.free).toMatch(/SFP\+ 4$/);
    expect(list('ups')).toMatchObject({ free: '3 to 6', unsaid: '' });
    expect(list('pdu')).toMatchObject({ free: '8', unsaid: '' });
    // The sample when one power lead was written down and the others weren't.
    const early = { ...site, cables: site.cables.filter((c) => c.kind !== 'power' || c.id === 'power-1') };
    expect(list('ups', gearLists(early, 'rack-main'))).toMatchObject({ free: '2 to 6', unsaid: '' }); // one outlet is in the record, so the rest are likely right too
    expect(list('pdu', gearLists(early, 'rack-main'))).toMatchObject({ free: '', unsaid: '1 to 8' }); // not one of them is
    expect(list('pack-ups', gearLists(early, 'rack-pack'))).toMatchObject({ rows: [], free: 'Network', unsaid: '1 to 6' });
  });
  test('say which outlet something is fed from', () => {
    expect(row('pdu', 'in-1')).toMatchObject({ port: 'In', far: 'Battery backup outlet 1' });
    expect(row('ups', 'out-1')).toMatchObject({ port: '1', far: 'Power strip' });
    expect(row('server', 'psu-2')).toMatchObject({ port: 'Power 2', far: 'Wall socket 2, behind the rack' });
  });
  test('put power last', () => {
    const ups = l.device.get('ups')!;
    expect(portIds(site, ups).at(-1)).toMatch(/^(in|out)/);
    expect(unitsHigh(templateOf(site, ups))).toBeGreaterThanOrEqual(1);
  });
  test('can leave every address out', () => {
    expect(JSON.stringify(gearLists(site, 'rack-main'))).toMatch(/10\.20\.0\.\d/);
    const bare = withoutAddresses(site);
    expect(JSON.stringify(gearLists(bare, 'rack-main'))).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    expect(site.devices.some((d) => d.ip)).toBe(true); // the record itself is untouched
  });
});
