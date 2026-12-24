import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { MOST_BYTES, openSiteFile, wrongFromOutside } from './site-file.ts';

const good = () => ({ farend: 1, exportedAt: '2026-12-01T01:00:00.000Z', site: demoSite(), photos: {} });
const problem = (x: unknown): string => { const r = openSiteFile(typeof x === 'string' ? x : JSON.stringify(x)); return r.ok ? '' : r.problem; };

it('opens a saved site', () => {
  const r = openSiteFile(JSON.stringify(good()));
  expect(r.ok && r.file.site.name).toBe('Saltbush Brewing');
  expect(openSiteFile(`\ufeff${JSON.stringify(good())}`).ok).toBe(true);
});

describe('explains a wrong one', () => {
  it('before reading it', () => {
    expect(wrongFromOutside('site.farend.json', 1000)).toBeNull();
    expect(wrongFromOutside('Devices.CSV', 1000)).toMatch(/spreadsheet.*Bring in a spreadsheet/);
    expect(wrongFromOutside('rack.jpg', 1000)).toMatch(/not a saved site/);
    expect(wrongFromOutside('site.farend.json', 0)).toMatch(/empty/);
    expect(wrongFromOutside('site.farend.json', MOST_BYTES + 1)).toMatch(/200 MB/);
  });
  it('that is something else', () => {
    for (const x of ['hello', '[]', 'null', '7', '{"name":"package"}']) expect(problem(x)).toMatch(/^That is not a saved site\. Look for one whose name ends in \.farend\.json\.$/);
  });
  it('that was cut short', () => expect(problem(JSON.stringify(good()).slice(0, 5000))).toMatch(/end of this file is missing/));
  it('that comes from a newer Farend', () => {
    expect(problem({ ...good(), farend: 2 })).toMatch(/newer Farend/);
    expect(problem({ ...good(), site: { ...demoSite(), schema: 2 } })).toMatch(/newer Farend/);
  });
  it('that is damaged, and says where', () => {
    const site = demoSite();
    site.devices[12] = { ...site.devices[12], ip: 'nonsense' };
    expect(problem({ ...good(), site })).toBe('Part of this file is damaged (devices, number 13, ip), so nothing was brought in. Try another copy of it.');
    expect(problem({ ...good(), site: { ...demoSite(), name: '' } })).toBe('Part of this file is damaged (the site, name), so nothing was brought in. Try another copy of it.');
    expect(problem({ farend: 1 })).toMatch(/^Part of this file is damaged/);
  });
});
