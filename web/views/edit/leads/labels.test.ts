import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { makeCable, makeDevice, makeGroup, makeSite, makeTemplate, placeEnd, portEnd } from '../../../../shared/make.ts';
import type { Cable, Site } from '../../../../shared/schema.ts';
import { nextLabel } from './labels.ts';

const brewery = demoSite();
const sw = makeTemplate({ id: 't-switch', maker: '', model: 'Switch', kind: 'switch', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 24 })] });
const pp = makeTemplate({ id: 't-panel', maker: '', model: 'Panel', kind: 'patch-panel', groups: [makeGroup({ id: 'p', kind: 'rj45', count: 24 })] });
const place = { type: 'room', roomId: null, spot: '' } as const;

/** A switch, panels A and B, and a labelled cable for each row: [switch port, panel, jack, label, side]. */
function site(rows: { port?: number; panel?: 'a' | 'b'; jack?: number; label: string; side?: 'front' | 'back'; kind?: Cable['kind'] }[]): Site {
  return makeSite({
    name: 'Test', templates: { [sw.id]: sw, [pp.id]: pp },
    devices: [
      makeDevice({ id: 'sw', name: 'Switch', templateId: sw.id, kind: 'switch', place }),
      makeDevice({ id: 'a', name: 'Patch panel A', templateId: pp.id, kind: 'patch-panel', place }),
      makeDevice({ id: 'b', name: 'Patch panel B', templateId: pp.id, kind: 'patch-panel', place }),
    ],
    cables: rows.map((r, i) => makeCable({
      id: `c${i}`, label: r.label, kind: r.kind ?? 'cat6',
      a: r.panel ? portEnd(r.panel, `p-${r.jack}`, r.side ?? 'front') : placeEnd(`Desk ${i}`), b: r.port ? portEnd('sw', `lan-${r.port}`) : placeEnd(`Wall ${i}`),
    })),
  });
}
const port = (n: number) => portEnd('sw', `lan-${n}`);
const jack = (panel: 'a' | 'b', n: number, side: 'front' | 'back' = 'front') => portEnd(panel, `p-${n}`, side);

describe('the next label', () => {
  it('counts on from the highest number', () => {
    expect(nextLabel(site([{ port: 1, label: 'A-15' }, { port: 2, label: 'A-17' }, { port: 3, label: 'A-16' }]), [port(4), placeEnd('Bar')])).toBe('A-18');
    expect(nextLabel(site([{ port: 1, label: 'A-17' }]), [port(4), placeEnd('Bar')])).toBe('A-18');
  });

  it('keeps zeros in front only when the site uses them', () => {
    const next = (...labels: string[]) => nextLabel(site(labels.map((label, i) => ({ port: i + 1, label }))), [port(20), placeEnd('Bar')]);
    expect(next('C-007', 'C-008')).toBe('C-009');
    expect(next('C-098', 'C-099')).toBe('C-100');
    expect(next('9', '10', '11')).toBe('12');
    expect(next('Cable 8', 'Cable 9')).toBe('Cable 10');
    expect(next('1A', '2A')).toBe('3A');
  });

  it('follows the jack number on a patch panel, whatever number came last', () => {
    const s = site([{ port: 1, panel: 'a', jack: 1, label: 'A-01' }, { port: 9, panel: 'a', jack: 17, label: 'A-17' }]);
    expect(nextLabel(s, [port(2), jack('a', 18)])).toBe('A-18');
    expect(nextLabel(s, [jack('a', 5), port(2)])).toBe('A-05');
  });

  it('gives the other side of a jack the same label', () => {
    const s = site([{ port: 1, panel: 'a', jack: 1, label: 'A-01' }, { port: 2, panel: 'a', jack: 2, label: 'BAR TV' }]);
    expect(nextLabel(s, [jack('a', 1, 'back'), placeEnd('Bar')])).toBe('A-01');
    expect(nextLabel(s, [placeEnd('Bar'), jack('a', 2, 'back')])).toBe('BAR TV');
  });

  it('does not copy a label where the two sides of a jack are labelled differently', () => {
    const s = site([
      { port: 1, panel: 'a', jack: 1, label: 'P001' }, { panel: 'a', jack: 1, side: 'back', label: 'R-1' },
      { port: 2, panel: 'a', jack: 2, label: 'P002' }, { panel: 'a', jack: 2, side: 'back', label: 'R-2' }, { port: 7, panel: 'a', jack: 7, label: 'P003' },
    ]);
    expect(nextLabel(s, [jack('a', 7, 'back'), placeEnd('Bar')])).not.toBe('P003');
  });

  it('works out a new panel from the letter in its name', () => {
    expect(nextLabel(site([{ port: 1, panel: 'a', jack: 1, label: 'A-01' }, { port: 2, panel: 'a', jack: 2, label: 'A-02' }]), [port(3), jack('b', 4)])).toBe('B-04');
  });

  it('never hands out a label that another cable has', () => {
    const s = site([{ port: 1, panel: 'a', jack: 1, label: 'A-01' }, { port: 2, panel: 'a', jack: 2, label: 'A-02' }, { port: 3, label: 'A-05' }]);
    expect(nextLabel(s, [port(5), jack('a', 5)])).not.toBe('A-05');
  });

  it('says nothing when there is no pattern to follow', () => {
    expect(nextLabel(site([]), [port(1), placeEnd('Bar')])).toBe('');
    expect(nextLabel(site([{ port: 1, label: 'UPS' }, { port: 2, label: 'BAR TV' }]), [port(3), placeEnd('Bar')])).toBe('');
    expect(nextLabel(site([{ port: 1, label: 'WAN 1' }, ...['UPS', 'NAS', 'TILL', 'TV'].map((label, i) => ({ port: i + 2, label }))]), [port(9), placeEnd('Bar')])).toBe('');
  });

  it('keeps power leads and network leads apart', () => {
    const s = site([{ port: 1, label: 'N-01' }, { port: 2, label: 'N-02' }, { port: 3, label: 'PWR 3', kind: 'power' }]);
    expect(nextLabel(s, [port(4), placeEnd('Bar')], true)).toBe('PWR 4');
    expect(nextLabel(s, [port(4), placeEnd('Bar')])).toBe('N-03');
  });
});

describe('on the sample brewery', () => {
  const end = (d: string, p: string, side: 'front' | 'back' = 'front') => portEnd(d, p, side);
  it('names a lead after the panel jack it goes to', () => {
    expect(nextLabel(brewery, [end('core', 'lan-19'), end('panel-a', 'p-19')])).toBe('A-19');
    expect(nextLabel(brewery, [end('office-switch', 'lan-12'), end('panel-b', 'p-4')])).toBe('B-04');
    expect(nextLabel(brewery, [end('panel-c', 'p-12', 'back'), placeEnd('Forklift charger')])).toBe('C-12');
  });
  it('finishes a run that only has its lead', () => expect(nextLabel(brewery, [end('panel-b', 'p-11', 'back'), placeEnd('Desk by the window')])).toBe('B-11'));
  it('does not make up a number for a lead that misses the panels', () => expect(nextLabel(brewery, [end('core', 'lan-48'), end('firewall', 'lan-2')])).toBe(''));
});
