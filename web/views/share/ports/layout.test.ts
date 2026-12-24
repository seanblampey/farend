import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { lookup, templateOf } from '../../../../shared/lookup.ts';
import type { Site } from '../../../../shared/schema.ts';
import { AFTER_PATCH, GUTTER, LEADING, PATCH, lineWidth } from '../print/lines.ts';
import { PAPER, type Size } from '../print/paper.ts';
import { areas, cellsOf, layList, layOut, shareOut, typeFor, type Laid } from './layout.ts';
import { portList, type ListRow } from './lists.ts';
import { withPorts } from './which.ts';

const site = demoSite();
const papers: [string, Size][] = Object.values(PAPER).map((p) => [p.name, p]);
const heads = (laid: Laid): string[] => laid.columns.map((c) => c.head);
const lay = (id: string, s: Site = site, type = 2.7, width = 190): { laid: Laid; rows: ListRow[] } => {
  const list = portList(s, lookup(s).device.get(id)!);
  return { laid: layList(cellsOf(list, list.rows), type, width), rows: list.rows };
};
const said = (laid: Laid, i: number): string[] => laid.rows[i].cells.map((c) => c.lines.map((l) => [l.words, l.small].filter(Boolean).join(' ')).join(' / '));

describe('the columns of a port list', () => {
  test('of a switch say the colour of each lead in words, beside its patch', () => {
    const { laid } = lay('core');
    expect(heads(laid)).toEqual(['Port', 'Label', 'Cable', 'Goes to', 'Through', 'Notes']);
    expect(said(laid, 16).slice(0, 5)).toEqual(['17', 'A-17', 'Yellow Cat 6, 0.5 m', 'Taproom access point', 'Patch panel A 17']);
    expect(laid.rows[16].cells[2].color).toBe('#f5b80c');
    expect(laid.rows[3].cells.slice(1).every((c) => !c.lines.length && !c.color)).toBe(true); // nothing plugged in
  });
  test('of a panel have the lead in front and the cable behind, each with its colour under the same heading', () => {
    const { laid } = lay('panel-a');
    expect(heads(laid)).toEqual(['Port', 'Front lead', '', 'Goes to', 'Cable behind', '', 'Goes to', 'Notes']);
    expect(said(laid, 16).slice(0, 7)).toEqual(['17', 'A-17', 'Yellow', 'Core switch 17', 'A-17', 'Blue', 'Taproom access point']);
  });
  test('make room for VLANs when there are any', () => {
    const { laid } = lay('core', { ...site, devices: site.devices.map((d) => (d.id === 'core' ? { ...d, ports: { ...d.ports, 'lan-1': { label: '', vlan: 'Tills', note: '', off: false } } } : d)) });
    expect(heads(laid)).toEqual(['Port', 'Label', 'Cable', 'Goes to', 'Through', 'VLAN', 'Notes']);
    expect(said(laid, 0)[5]).toBe('Tills');
  });
  test('leave out what nobody has written anything in, except where people write by hand', () => {
    const bare: Site = { ...site, cables: site.cables.filter((c) => c.kind === 'power').map((c) => ({ ...c, color: null, label: '' })), devices: site.devices.map((d) => ({ ...d, ports: {} })) };
    expect(heads(lay('core', bare).laid)).toEqual(['Port', 'Label', 'Cable', 'Goes to', 'Notes']);
    expect(heads(lay('panel-a', bare).laid)).toEqual(['Port', 'Front lead', 'Goes to', 'Cable behind', 'Goes to', 'Notes']);
    const widths = lay('panel-a', bare).laid.columns.map((c) => c.width);
    for (const w of widths.slice(1)) expect(w).toBeGreaterThan(13);
  });
});

describe('sharing out the width', () => {
  test('everyone gets what they need, and the last one the rest', () => { expect(shareOut([{ least: 5, wants: [10, 8] }, { least: 20, wants: [3] }, { least: 30, wants: [] }], 100)).toEqual([10, 20, 70]); });
  test('one long name is broken before twenty shorter ones', () => {
    const [names, places] = shareOut([{ least: 10, wants: [70, ...Array(19).fill(40)] }, { least: 10, wants: Array(20).fill(45) }, { least: 30, wants: [] }], 125);
    expect([names, places]).toEqual([50, 45]);
  });
  test('nobody goes below the least they can do with, and the page is never overrun', () => {
    const widths = shareOut([{ least: 10, wants: [90] }, { least: 30, wants: [90, 80] }, { least: 32, wants: [120] }], 100);
    expect(widths.reduce((a, b) => a + b)).toBeCloseTo(100);
    [10, 30, 32].forEach((least, i) => expect(widths[i]).toBeGreaterThanOrEqual(least));
  });
});

describe('no word on a port list is cut short', () => {
  const wordy: Site = { ...site,
    devices: site.devices.map((d, i) => ({ ...d, name: `${d.name}${['', ' beside the loading dock', ', second floor of the old malt house', ' (spare)', '/north-east_corner-7'][i % 5]}`, ports: Object.fromEntries(Object.entries(d.ports).map(([id, p]) => [id, { ...p, vlan: p.vlan && `${p.vlan} (guests and tills)`, note: p.note && `${p.note} Ask in the office before anything here is moved.` }])) })),
    cables: site.cables.map((c, i) => ({ ...c, label: c.label && `${c.label}${['', '-2026', ' (TO THE STREET CABINET)'][i % 3]}`, color: i % 7 ? c.color : null })) };
  const squash = (x: string): string => x.replace(/\s+/g, '');
  for (const [name, paper] of papers) for (const [which, s] of [['the sample', site], ['long names', wordy]] as const) {
    const { main, other } = withPorts(s);
    for (const d of [...main, ...other]) test(`${d.name} on ${name}, ${which}`, () => {
      const list = portList(s, d);
      const { first, later } = areas(templateOf(s, d), paper);
      const { row, pages, laid } = layOut(d.id, cellsOf(list, list.rows), paper, first, later);
      const type = typeFor(row);
      expect(laid.columns.reduce((n, c) => n + c.width, 0)).toBeCloseTo(paper.width - 20);
      expect(laid.columns.at(-1)).toMatchObject({ head: 'Notes' });
      expect(laid.columns.at(-1)!.width).toBeGreaterThanOrEqual(32);
      list.rows.forEach((r, i) => {
        const letters = squash(said(laid, i).join('').replaceAll(' / ', ''));
        for (const x of [r.port, r.front?.label, r.front?.far, r.back?.label, r.back?.far, r.back?.through, r.vlan, r.note, !list.panel && r.front?.cable, !list.panel && r.front?.through, r.front?.colour]) expect(letters).toContain(squash(x || ''));
        laid.rows[i].cells.forEach((c, k) => {
          const patch = laid.columns[k].patch ? PATCH * type + AFTER_PATCH : 0;
          for (const l of c.lines) expect(lineWidth(l.words, l.small) * type + patch + GUTTER, `${l.words} ${l.small}`).toBeLessThanOrEqual(laid.columns[k].width + 0.001);
        });
        expect(laid.rows[i].lines).toBe(Math.max(1, ...laid.rows[i].cells.map((c) => c.lines.length)));
      });
      // Every row is on a page, each is tall enough for its lines, and no page is overrun.
      expect(pages.flatMap(([[p]]) => Array.from({ length: p.to - p.from }, (_, i) => p.from + i))).toEqual(list.rows.map((_, i) => i));
      for (const x of laid.rows) expect(x.tall * row).toBeGreaterThanOrEqual(x.lines * LEADING * type);
      pages.forEach(([[p]], page) => expect(row * (1 + laid.rows.slice(p.from, p.to).reduce((n, x) => n + x.tall, 0))).toBeLessThanOrEqual((page ? later : first).height + 0.1));
      if (s === site) expect(pages).toHaveLength(1);
    });
  }
});
