import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../../shared/make.ts';
import { DeviceKind, type Template } from '../../../../shared/schema.ts';
import { FAMILIES, aboutBeside, aboutWords, catalogue, firstOf, fullName, shelves } from './catalogue.ts';

const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;
const made = makeTemplate({ id: 't_made', maker: '', model: 'Fermentation box', kind: 'controller', form: 'wall', width: 200, height: 120, custom: true, groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 1 })] });
const site = demoSite();
const all = catalogue(site, [made]);

describe('the catalogue', () => {
  it('holds everything once, and says how many of each the site has', () => {
    expect(new Set(all.map((p) => p.t.id)).size).toBe(all.length);
    expect(all.length).toBe(LIBRARY.length + 1);
    expect(all.find((p) => p.t.id === 'gen-till')?.here).toBe(3);
    expect(all.find((p) => p.t.id === 'gen-router')?.here).toBe(0);
  });
  it('puts gear already used here first, then described gear, everyday gear, and makers from A to Z', () => {
    const groups = shelves(all);
    expect(groups.slice(0, 3).map((g) => g.id)).toEqual(['here', 'made', 'everyday']);
    const makers = groups.slice(3).map((g) => g.title);
    expect(makers).toEqual([...makers].sort((a, b) => a.localeCompare(b)));
    expect(groups.flatMap((g) => g.pieces)).toHaveLength(all.length);
    expect(groups[0].pieces.every((p) => p.here > 0)).toBe(true);
  });
  it('works before a site has anything, and leaves out empty shelves', () => {
    expect(shelves(catalogue(null, []))[0].id).toBe('everyday');
  });
  it('can be cut after the first few, without an empty shelf at the end', () => {
    const groups = shelves(all);
    const here = groups[0].pieces.length;
    expect(firstOf(groups, here).map((g) => g.id)).toEqual(['here']);
    expect(firstOf(groups, here + 2).map((g) => g.pieces.length)).toEqual([here, 1, 1]);
    expect(firstOf(groups, 40).flatMap((g) => g.pieces)).toEqual(groups.flatMap((g) => g.pieces).slice(0, 40));
    expect(firstOf(groups, 5000)).toEqual(groups);
    expect(firstOf(groups, here + 2)[0]).toBe(groups[0]);
    expect(firstOf(groups, 0)).toEqual([]);
  });
  it('has a place in the list for every kind of device', () => {
    expect([...FAMILIES.flat()].sort()).toEqual([...DeviceKind.options].sort());
  });
});

describe('describing equipment in a few words', () => {
  it('counts ports, PoE, slots and outlets', () => {
    expect(aboutWords(type('gen-switch-48-poe'))).toBe('48 ports with PoE, 4 SFP+');
    expect(aboutWords(type('gen-switch-8-poe'))).toBe('9 ports, 8 with PoE');
    expect(aboutWords(type('gen-panel-48'))).toBe('48 ports, 2 units tall');
    expect(aboutWords(type('gen-panel-fiber'))).toBe('12 fibre ports');
    expect(aboutWords(type('gen-pdu-1u'))).toBe('8 outlets');
    expect(aboutWords(type('gen-switch-24'))).toBe('24 ports, 2 SFP');
  });
  it('leaves out a socket that is only for managing it, unless there is nothing else', () => {
    expect(aboutWords(type('meraki-ms120-24'))).toBe('24 ports, 4 SFP');
    expect(aboutWords(type('gen-server-1u'))).toBe('4 ports');
    expect(aboutWords(type('gen-ups-2u'))).toBe('1 port, 6 outlets, 2 units tall');
    expect(aboutWords(LIBRARY.find((t) => t.model === 'M4250-16XF') as Template)).toBe('16 SFP+');
  });
  it('leaves out what the name beside it has already said', () => {
    expect(aboutBeside(type('gen-switch-5'))).toBe('');
    expect(aboutBeside(type('gen-switch-24'))).toBe('2 SFP slots');
    expect(aboutBeside(type('gen-switch-48-poe'))).toBe('4 SFP+ slots');
    expect(aboutBeside({ ...type('gen-switch-48-poe'), model: '48-port switch' })).toBe('48 ports with PoE, 4 SFP+');
    expect(aboutBeside(type('gen-switch-8-poe'))).toBe('9 ports, 8 with PoE');
    expect(aboutBeside({ ...type('gen-switch-5'), model: 'Front bar box' })).toBe('5 ports');
    expect(aboutBeside({ ...type('gen-pdu-1u'), model: '8-outlet power strip' })).toBe('');
    expect(aboutBeside({ ...type('gen-panel-48'), model: '48-port patch panel, 2 units' })).toBe('');
  });
  it('says where gear for the building goes rather than counting its one socket', () => {
    expect(aboutWords(type('gen-ap'))).toBe('Goes on a ceiling, runs on PoE');
    expect(aboutWords(type('gen-phone'))).toBe('Runs on PoE');
    expect(aboutWords(type('gen-till'))).toBe('');
  });
});

it('puts the maker in front of a model, but says it only once', () => {
  expect(fullName(type('gen-router'))).toBe('Router');
  expect(fullName(LIBRARY.find((t) => t.model === 'USW-Flex-Mini') as Template)).toBe('Ubiquiti USW-Flex-Mini');
  expect(fullName(makeTemplate({ id: 't_x', maker: 'Acme', model: 'Acme Box 2', kind: 'other' }))).toBe('Acme Box 2');
});
