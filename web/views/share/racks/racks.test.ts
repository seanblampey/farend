import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { lookup, portsOf, templateOf, unitsHigh } from '../../../../shared/lookup.ts';
import { takesPower } from '../../../../shared/words.ts';
import { RackDrawing } from '../../../draw/RackDrawing.tsx';
import { widthOf, wrap } from '../labels/fit.ts';
import { lineWidth } from '../print/lines.ts';
import { PAPER, onItsSide, type Size } from '../print/paper.ts';
import { gearLists, portIds, withoutAddresses, type PortRow } from './gear.ts';
import { blocksOf, layOut, layRows, titleOf, typeFor } from './layout.ts';
import { HEAD, MARGIN, WIDTHS, besideLists, middleOf, namesFor, planRack, type Box } from './plan.ts';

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
      const units = [...drawn.matchAll(/<text x="11" y="([\d.]+)"[^>]*>(\d+)<\/text>/g)].map((m) => ({ y: Number(m[1]) - 4.7, u: Number(m[2]) })); // a number stands that far under the middle of its unit
      expect(units).toHaveLength(rack.units);
      for (const { y, u } of units) expect(middleOf(rack, u, 1)).toBeCloseTo(y, 1);
    });
  }
});

describe('the lists', () => {
  const main = gearLists(site, 'rack-main');
  const row = (gear: string, port: string) => main.find((x) => x.id === gear)?.rows.find((r) => r.key === port);
  test('say the colour of a lead in words as well, because not everybody sees it and not every printer shows it', () => {
    expect(row('core', 'lan-17')).toMatchObject({ color: '#f5b80c', colour: 'Yellow' });
    expect(row('panel-a', 'p-17')).toMatchObject({ colour: 'Yellow' }); // the lead in the front, not the cable in the wall
    const say = (color: string | null) => gearLists({ ...site, cables: site.cables.map((c) => ({ ...c, color })) }, 'rack-main').find((x) => x.id === 'core')?.rows.find((r) => r.key === 'lan-17');
    expect(say(null)).toMatchObject({ color: null, colour: '' });
    expect(say('#4caf50')).toMatchObject({ color: '#4caf50', colour: 'Green' }); // a shade from another system, printed as it is
  });
  test('go top to bottom, and leave out what has no ports', () => {
    expect(main.map((x) => x.name).slice(0, 4)).toEqual(['Patch panel A', 'Core switch', 'Patch panel B', 'Office switch']);
    expect(main.map((x) => x.unit)).toEqual([...main.map((x) => x.unit)].sort((a, b) => b - a));
  });
  test('say where each port really goes, and through what', () => {
    expect(row('core', 'lan-17')).toMatchObject({ port: '17', label: 'A-17', far: 'Taproom access point', via: 'via Patch panel A', viaPort: '17' });
    expect(row('core', 'lan-47')).toMatchObject({ far: 'Firewall LAN 1', via: '', viaPort: '' });
  });
  test('put the word port between a name that ends in a number and the number of its port', () => {
    const numbered = { ...site, devices: site.devices.map((d) => (d.id === 'firewall' ? { ...d, name: 'Firewall 2' } : d.id === 'panel-a' ? { ...d, name: 'Patch panel 1' } : d.id === 'office-switch' ? { ...d, name: 'Switch 2' } : d)) };
    const list = (id: string) => gearLists(numbered, 'rack-main').find((x) => x.id === id)!.rows;
    expect(list('core').find((r) => r.key === 'lan-17')).toMatchObject({ via: 'via Patch panel 1', viaPort: 'port 17' });
    expect(list('core').find((r) => r.key === 'lan-47')).toMatchObject({ far: 'Firewall 2 LAN 1' }); // that can't be misread
    expect(list('panel-b').find((r) => r.key === 'p-11')).toMatchObject({ far: 'Switch 2 port 11' });
    expect(list('panel-b').find((r) => r.key === 'p-1')).toMatchObject({ via: 'from Switch 2', viaPort: 'port 1' });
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

describe('no word on a rack sheet is cut short', () => {
  const row = (r: Partial<PortRow>): PortRow => ({ key: 'x', port: '18', label: 'A-18', color: '#f5b80c', colour: 'Yellow', far: 'Brewhouse access point', via: 'via Patch panel A', viaPort: '18', ...r });
  const said = (r: Partial<PortRow>, width: number, type = 2.9) => layRows([row(r)], type, width).rows[0].far.map((x) => [x.words, x.small].filter(Boolean).join(' | '));
  test('what fits on one line stays on one line', () => { expect(said({}, 90)).toEqual(['Brewhouse access point | via Patch panel A 18']); });
  test('what a cable passes through moves to a line of its own, all of it together', () => { expect(said({}, 66)).toEqual(['Brewhouse access point', 'via Patch panel A 18']); });
  test('a long name goes on to the next line, and the rest carries on from there', () => {
    expect(said({ far: 'Loading dock camera, north-east corner' }, 70)).toEqual(['Loading dock camera, north-east', 'corner | via Patch panel A 18']);
  });
  test('a long label does the same, where it has a dash or a space', () => { expect(layRows([row({ label: 'SBC-OFFICE UPLINK-2026-SPARE' })], 2.9, 74).rows[0].label).toEqual(['SBC-OFFICE', 'UPLINK-2026-SPARE']); });
  test('words are only broken where there is no other way', () => {
    expect(wrap('one two three', 100)).toEqual(['one two three']);
    expect(wrap('', 10)).toEqual([]);
    expect(wrap('Donaudampfschifffahrtsgesellschaft', 6).join('')).toBe('Donaudampfschifffahrtsgesellschaft');
    expect(wrap('wsus-prod-02.brewery.example', 6)).toEqual(['wsus-prod-02.', 'brewery.', 'example']);
  });
  test('one long label goes on two lines rather than push every other row onto two', () => {
    const many = Array.from({ length: 10 }, (_, i) => row({ key: `${i}`, label: `A-${10 + i}`, viaPort: `${10 + i}` }));
    const alone = layRows(many, 2.9, 78);
    expect(alone.rows.every((r) => r.lines === 1)).toBe(true);
    const joined = layRows([...many, row({ key: 'x', label: 'OFFICE UPLINK', far: 'Office switch SFP+ 1', via: '', viaPort: '' })], 2.9, 78);
    expect(joined.rows.map((r) => r.lines)).toEqual([...many.map(() => 1), 2]);
    expect(joined.rows[10].label).toEqual(['OFFICE', 'UPLINK']);
    // With room for all of it, nothing is broken.
    expect(layRows([...many, row({ key: 'x', label: 'OFFICE UPLINK' })], 2.9, 120).rows.every((r) => r.lines === 1)).toBe(true);
  });
  test('a list where nobody wrote labels or colours gives their room to where the ports go', () => {
    const bare = layRows([row({ label: '', color: null, colour: '' })], 2.9, 66);
    expect(bare.columns).toMatchObject({ label: 0, colour: 0 });
    expect(bare.rows[0].far).toHaveLength(1);
  });

  // The sample with every name longer than anybody would like.
  const wordy = { ...site,
    devices: site.devices.map((d, i) => ({ ...d, name: `${d.name}${['', ' beside the loading dock', ', second floor of the old malt house', ' (spare)', '/north-east_corner-7'][i % 5]}` })),
    cables: site.cables.map((c, i) => ({ ...c, label: c.label && `${c.label}${['', '-2026', ' (TO THE STREET CABINET)'][i % 3]}`, color: i % 7 ? c.color : null })) };
  for (const [name, paper] of papers) for (const [which, s] of [['the sample', site], ['long names', wordy]] as const) for (const rack of site.racks) {
    test(`${rack.name} of ${which} on ${name}`, () => {
      const gear = gearLists(s, rack.id);
      const { plan, row: height, pages } = layOut(rack, gear, paper, namesFor(s, rack));
      const type = typeFor(height);
      let shown = 0;
      pages.forEach((columns, page) => {
        const area = page ? plan.later : plan.first;
        expect(columns.length).toBeLessThanOrEqual(area.columns);
        for (const pieces of columns) {
          let used = 0;
          for (const p of pieces) {
            const g = gear.find((x) => x.id === p.key)!;
            const laid = layRows(g.rows, type, area.width);
            const { port, label, colour, far } = laid.columns;
            expect(port + label + colour + far, g.name).toBeCloseTo(area.width);
            used += (used ? 0.7 : 0) + titleOf(g, height, Math.min(plan.first.width, plan.later.width)).tall;
            for (let i = p.from; i < p.to; i++) {
              const [r, l] = [g.rows[i], laid.rows[i]];
              // Every letter is there, in order, and every line fits in its column.
              const squash = (x: string) => x.replace(/\s+/g, '');
              expect(squash(l.port.join(''))).toBe(squash(r.port));
              expect(squash(l.label.join(''))).toBe(squash(r.label));
              expect(squash(l.far.map((x) => x.words + x.small).join(''))).toBe(squash(`${r.far}${r.via}${r.viaPort}`));
              for (const x of l.port) expect(widthOf(x) * type, x).toBeLessThanOrEqual(port);
              for (const x of l.label) expect(widthOf(x) * type, x).toBeLessThanOrEqual(label);
              for (const x of l.far) expect(lineWidth(x.words, x.small) * type, `${x.words} ${x.small}`).toBeLessThanOrEqual(far + 0.001);
              expect(l.lines).toBe(Math.max(l.port.length, l.label.length, l.far.length));
              used += blocksOf(gear, plan)(height).find((b) => b.key === g.id)!.tall!(i, page ? plan.first.columns : 0);
              shown++;
            }
          }
          expect(used * height, `page ${page + 1}`).toBeLessThanOrEqual(area.height + 0.1);
        }
      });
      expect(shown).toBe(gear.reduce((n, g) => n + g.rows.length, 0));
    });
  }
  test('names beside the rack get as much room as they need, and the lists get the rest', () => {
    const rack = site.racks[0];
    expect(namesFor(site, rack)).toBeLessThan(namesFor(wordy, rack));
    for (const s of [site, wordy]) { const n = namesFor(s, rack); expect(n).toBeGreaterThanOrEqual(24); expect(n).toBeLessThanOrEqual(48); }
    const [thin, thick] = [namesFor(site, rack), 48].map((n) => planRack(rack, papers[0][1], 150, n));
    expect(thin.first.x).toBeLessThan(thick.first.x);
  });
});
