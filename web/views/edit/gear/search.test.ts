import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { catalogue } from './catalogue.ts';
import { inQuotes, nearly, search, slipped } from './search.ts';

const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;
const made = makeTemplate({ id: 't_made', maker: '', model: 'Fermentation box', kind: 'controller', form: 'wall', width: 200, height: 120, custom: true, groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 1 })] });
const all = catalogue(demoSite(), [made]);
const ids = (typed: string): string[] => search(all, typed).map((p) => p.t.id);

describe('searching', () => {
  it('finds things by what people call them', () => {
    expect(ids('ap')[0]).toBe('gen-ap');
    expect(ids('nas')[0]).toMatch(/^gen-storage/);
    expect(ids('ups')[0]).toBe('gen-ups-2u');
    expect(ids('nbn')[0]).toMatch(/^gen-modem/);
    expect(ids('powerboard')[0]).toBe('gen-pdu-1u');
    expect(ids('1500va').length).toBeGreaterThan(1);
    expect(ids('dome camera')[0]).toBe('gen-camera');
    expect(ids('keystone panel')[0]).toMatch(/^gen-panel/);
  });
  it('takes the name of a kind as asking for that kind, not for models with it in their name', () => {
    for (const [typed, kind] of [['ap', 'access-point'], ['UPS', 'ups'], ['pdu', 'pdu'], ['switches', 'switch'], ['Wi-Fi', 'access-point'], ['nvr', 'recorder']]) {
      const kinds = search(all, typed).map((p) => p.t.kind);
      const many = all.filter((p) => p.t.kind === kind).length;
      expect(kinds.slice(0, many).every((k) => k === kind), typed).toBe(true);
    }
    // Whatever this site already uses comes first.
    expect(search(all, 'ups')[0].here).toBeGreaterThan(0);
  });
  it('puts a kind of thing before others that only mention it', () => {
    const kinds = search(all, 'camera').map((p) => p.t.kind);
    expect(kinds).toContain('recorder');
    expect(kinds.lastIndexOf('camera')).toBeLessThan(kinds.indexOf('recorder'));
  });
  it('finds a size, with or without a dash', () => {
    expect(ids('48 port poe')[0]).toBe('gen-switch-48-poe');
    expect(ids('48-port')[0]).toBe('gen-switch-48-poe');
    expect(ids('24-port patch')[0]).toBe('gen-panel-24');
    expect(ids('8 port').slice(0, 2).sort()).toEqual(['gen-switch-8', 'gen-switch-8-poe']);
    expect(ids('8 port')).not.toContain('gen-switch-48-poe');
    expect(ids('4')).toContain('gen-switch-48-poe'); // someone on the way to typing 48
    // Nothing whose name only happens to have that number in it.
    const holds24 = (t: Template) => [...new Set(t.groups.map((g) => g.kind))].some((kind) => t.groups.filter((g) => g.kind === kind && g.role !== 'management').reduce((n, g) => n + g.count, 0) === 24);
    for (const typed of ['24-port', '24 port', '24 ports', '24port']) expect(search(all, typed).filter((p) => !holds24(p.t)).map((p) => p.t.id), typed).toEqual([]);
    expect(ids('24-port')).toContain('meraki-ms120-24');
    expect(ids('5 port')).toContain('gen-switch-5');
    expect(ids('5 port')).not.toContain('gen-switch-48');
  });
  it('counts a port and the slot that shares it as one', () => {
    const shared = makeTemplate({ id: 't_shared', maker: 'Sample', model: 'Two ways in', kind: 'switch', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 20 }), makeGroup({ id: 'sfp', kind: 'sfp', count: 4, labels: ['17F', '18F', '19F', '20F'] })] });
    const found = (typed: string) => search(catalogue(null, [shared]), typed).some((p) => p.t.id === 't_shared');
    expect([found('20-port'), found('24-port')]).toEqual([true, false]);
  });
  it('finds a model however it is typed, best match first', () => {
    const flex = type('ubnt-usw-flex-mini') ?? LIBRARY.find((t) => t.model === 'USW-Flex-Mini');
    for (const typed of ['USW-Flex-Mini', 'usw flex mini', 'uswflexmini', 'flex mini', 'Ubiquiti flex mini']) expect(ids(typed)[0], typed).toBe(flex?.id);
  });
  it('needs every word to match', () => {
    expect(ids('ubiquiti till')).toEqual([]);
    expect(ids('zzz')).toEqual([]);
  });
  it('knows what comes close when nothing answers every word', () => {
    expect(ids('thermal camera')).toEqual([]);
    const close = nearly(all, 'thermal camera').map((p) => p.t);
    expect(close[0].kind).toBe('camera');
    expect(nearly(all, 'netgear zzz99').every((p) => p.t.maker === 'Netgear')).toBe(true);
    expect(nearly(all, 'zzz')).toEqual([]);
    expect(nearly(all, 'zzz 9')).toEqual([]);
    expect(nearly(all, 'synology 4 bay').every((p) => p.t.maker === 'Synology')).toBe(true);
    expect(nearly(all, 'zzz qqq')).toEqual([]);
    expect(nearly(all, 'hp printer')[0].t.kind).toBe('printer');
  });
  it('forgives a slip of the finger', () => {
    for (const [typed, maker] of [['ubiqiti', 'Ubiquiti'], ['synolgy', 'Synology'], ['netgaer', 'Netgear']]) {
      expect(ids(typed), typed).toEqual([]);
      expect(nearly(all, typed).length, typed).toBeGreaterThan(0);
      expect(nearly(all, typed).every((p) => p.t.maker === maker), typed).toBe(true);
    }
    expect(slipped('swicth', 'switch')).toBe(true);
    expect(slipped('dell', 'bell')).toBe(true);
    expect(slipped('dell', 'cell phone')).toBe(false);
    expect(slipped('ap', 'up')).toBe(false);
  });
  it('knows what people call the makers', () => {
    expect(search(all, 'unifi switch 24').every((p) => p.t.maker === 'Ubiquiti' && p.t.kind === 'switch')).toBe(true);
    expect(ids('unifi switch 24').length).toBeGreaterThan(3);
    expect(ids('tplink 8 port').length).toBeGreaterThan(0);
    expect(ids('hp').length).toBeGreaterThan(0);
    expect(search(all, 'hp').every((p) => p.t.maker.startsWith('HP'))).toBe(true);
    expect(search(all, 'catalyst').every((p) => p.t.maker === 'Cisco')).toBe(true);
    expect(ids('catalyst 9200').length).toBeGreaterThan(0);
  });
  it('finds gear people described', () => expect(ids('fermentation')).toEqual(['t_made']));
  it('repeats what was typed, but not a whole page of it', () => {
    expect(inQuotes('dome camera')).toBe('“dome camera”');
    expect(inQuotes('an extraordinarily long search for something that is certainly not in here')).toBe('“an extraordinarily long search for…”');
    expect(inQuotes('x'.repeat(60))).toBe(`“${'x'.repeat(40)}…”`);
  });
  it('leaves the list alone when nothing is typed', () => expect(search(all, '  ')).toBe(all));
  it('is quick enough to run on every key press', () => {
    const many = Array.from({ length: 6 }, (_, n) => all.map((p) => ({ ...p, t: { ...p.t, id: `${p.t.id}-${n}` } }))).flat();
    search(many, 'a');
    const from = performance.now();
    search(many, '24 port poe switch');
    // It takes about ten milliseconds. The limit is loose because the machine running the tests may be busy.
    expect(performance.now() - from).toBeLessThan(400);
  });
});
