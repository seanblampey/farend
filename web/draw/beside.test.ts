// The names beside a flat rack, on every size of screen. What somebody can read is counted in pixels, and the drawing in millimetres.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { GENERIC } from '../../shared/library/generic.ts';
import { makeDevice, makeRack, makeSite } from '../../shared/make.ts';
import { applyOps } from '../../shared/ops.ts';
import type { Op, Rack, Site } from '../../shared/schema.ts';
import { measure } from './print.ts';
import { RackDrawing } from './RackDrawing.tsx';

/** The names beside a rack as they come out on the page: every size and place in pixels. */
function read(site: Site, rackId: string, px: number, rem = 16) {
  const drawn = renderToStaticMarkup(createElement(RackDrawing, { site, rackId, names: { px, rem } }));
  const [, wide, tall] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(drawn)!.map(Number);
  const k = px / wide;
  const texts = (which: string) => [...drawn.matchAll(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)" font-size="([\\d.]+)" class="[^"]*${which}[^"]*">([^<]*)</text>`, 'g'))]
    .map(([, x, y, size, words]) => ({ words, size: Number(size) * k, y: Number(y) * k, right: (Number(x) + measure(words, 'tape') * Number(size)) * k }));
  return { names: texts('names_'), more: texts('namesMore_'), k, tall: tall * k };
}
const LAPTOP = 620;
const PHONES = [288, 328, 358, 398];

function rackOf(n: number, rack: Partial<Rack>, templateId: string, across = 1): Site {
  const t = GENERIC.find((x) => x.id === templateId)!;
  return applyOps(makeSite({ id: 's', name: 'S' }), [
    { op: 'template.put', template: t }, { op: 'template.put', template: GENERIC.find((x) => x.id === 'gen-shelf-1u')! }, { op: 'rack.add', rack: makeRack({ id: 'r', name: 'Rack', ...rack }) },
    ...Array.from({ length: n }, (_, i): Op => ({ op: 'device.add', device: makeDevice({ id: `d${i}`, name: `Switch number ${i + 1}`, kind: 'switch', templateId, place: { type: 'rack', rackId: 'r', u: 1 + Math.floor(i / across), offset: (i % across) * 100, side: 'front' } }) })),
  ]).site;
}

describe('the names beside a flat rack', () => {
  it('are easy to read on a laptop, with where each thing is under them', () => {
    const { names, more } = read(demoSite(), 'rack-main', LAPTOP);
    expect(names.map((x) => x.words)).toContain('Core switch');
    expect(more.map((x) => x.words)).toContain('Unit 22, 10.20.0.2');
    for (const x of names) expect(x.size).toBeCloseTo(13, 1);
    for (const x of more) expect(x.size).toBeCloseTo(12, 1);
  });
  it('are just as large on a phone, where there is no room for the rest', () => {
    for (const px of PHONES) {
      const { names, more } = read(demoSite(), 'rack-main', px);
      expect(names.length).toBeGreaterThan(8);
      for (const x of names) expect(x.size).toBeCloseTo(13, 1);
      expect(more).toEqual([]);
    }
  });
  it('grow with the letters somebody has set in their browser', () => {
    const { names } = read(demoSite(), 'rack-main', LAPTOP, 24);
    expect(names.length).toBeGreaterThan(8);
    for (const x of names) expect(x.size).toBeCloseTo(19.5, 1);
  });
  it('leave most of the room to the rack', () => {
    for (const px of [...PHONES, LAPTOP]) for (const rem of [16, 20, 24, 32]) expect(read(demoSite(), 'rack-main', px, rem).k * 526).toBeGreaterThanOrEqual(px * 0.55 - 0.5);
  });
  it('never touch each other, or go over the edge, whatever is in the rack', () => {
    const sites: [Site, string][] = [
      [demoSite(), 'rack-main'], [demoSite(), 'rack-pack'], [rackOf(42, { units: 42 }, 'gen-switch-24'), 'r'], [rackOf(36, { units: 12 }, 'gen-switch-5', 4), 'r'], [rackOf(1, { units: 1 }, 'gen-switch-24'), 'r'], [rackOf(6, { units: 6, inches: 10 }, 'gen-switch-5'), 'r'],
    ];
    for (const [site, rackId] of sites) for (const px of [...PHONES, LAPTOP, 640]) for (const rem of [16, 24]) {
      const { names, more, tall } = read(site, rackId, px, rem);
      const lines = [...names, ...more].sort((a, b) => a.y - b.y);
      expect(names.length).toBeGreaterThan(0);
      for (const [i, x] of lines.entries()) {
        expect(x.right).toBeLessThanOrEqual(px);
        expect(x.y - x.size * 0.75).toBeGreaterThanOrEqual(0);
        expect(x.y + x.size * 0.25).toBeLessThanOrEqual(tall);
        if (i) expect(x.y - x.size * 0.75).toBeGreaterThanOrEqual(lines[i - 1].y + lines[i - 1].size * 0.2 - 0.01);
      }
    }
  });
  it('don’t make a small rack look like a large one', () => {
    expect(read(rackOf(2, { units: 6, inches: 10 }, 'gen-switch-5'), 'r', LAPTOP).k).toBeLessThanOrEqual(1.15);
  });
});
