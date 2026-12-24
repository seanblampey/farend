import { describe, expect, it } from 'vitest';
import type { Role } from '../../shared/schema.ts';
import { SECTIONS } from './sections.ts';
import { findWays, waysFrom } from './ways.ts';

const RANK: Role[] = ['viewer', 'editor', 'admin'];
const as = (mine: Role) => (needed: Role): boolean => RANK.indexOf(mine) >= RANK.indexOf(needed);
const onSite = waysFrom('pub', as('editor'));
/** What somebody gets for what they typed, what is sure to be meant first. */
const finds = (text: string, ways = onSite): string[] => { const { sure, maybe } = findWays(ways, text); return [...sure, ...maybe].map((w) => w.title); };
const sure = (text: string): string[] => findWays(onSite, text).sure.map((w) => w.title);

describe('finding a page, or something to do', () => {
  it('goes by the words people use', () => {
    const asked: Record<string, string> = {
      scan: 'Network', 'scan network': 'Network', equipment: 'Equipment', qr: 'Print a door sign', settings: 'Settings', help: 'Keyboard shortcuts', add: 'Add equipment', 'add device': 'Add equipment', 'add a cable': 'Connect a cable',
      unifi: 'Switches and consoles', password: 'Settings', 'dark theme': 'Settings', people: 'Settings', csv: 'Bring in a spreadsheet', undo: 'History', 'print labels': 'Print cable labels', room: 'Rooms', rename: 'Edit site details', sites: 'All sites',
      diagram: 'Map', export: 'Save as files',
    };
    for (const [text, title] of Object.entries(asked)) expect(finds(text), text).toContain(title);
  });
  it('wants every word, whatever order they come in and however they are typed', () => {
    expect(finds('  LABELS, print ')).toEqual(['Print cable labels', 'Share and print']);
    expect(finds('print bananas')).toEqual([]);
    expect(finds('...')).toEqual([]);
  });
  it('is sure of a page when a word on its tab was typed, and puts nothing before it', () => {
    for (const x of SECTIONS) expect(sure(x.name)[0], x.name).toBe(x.name);
    expect(sure('share')).toEqual(['Share and print']);
    expect([sure('settings'), sure('equipment'), sure('add equipment')]).toEqual([['Settings'], ['Equipment'], ['Add equipment']]);
  });
  it('is not sure of anything when the word is as likely to be about a thing', () => {
    for (const text of ['cable', 'rack', 'net', 'door', 'switch', 'panel', 'a', 'label']) expect(sure(text), text).toEqual([]);
  });
  it('starts with the pages of the site and the two things done most', () => {
    expect(findWays(onSite, '').sure.map((w) => w.title)).toEqual([...SECTIONS.map((x) => x.name), 'Add equipment', 'Connect a cable']);
    expect(findWays(waysFrom(undefined, as('editor')), '').sure.map((w) => w.title)).toEqual(['All sites', 'Equipment', 'Settings', 'Add a site']);
  });
});

describe('what is on offer', () => {
  it('is only what they may do', () => {
    const titles = (role: Role) => waysFrom('pub', as(role)).map((w) => w.title);
    expect(titles('viewer').filter((t) => /^(Add|Connect|Edit|Bring|Rooms|Switches)/.test(t))).toEqual([]);
    expect(titles('viewer')).toEqual(expect.arrayContaining([...SECTIONS.map((x) => x.name), 'Print cable labels', 'All sites', 'Settings']));
  });
  it('needs a site for what is about one', () => {
    const away = waysFrom(undefined, as('admin'));
    expect(away.filter((w) => w.edit || w.to?.includes('undefined'))).toEqual([]);
    expect(finds('scan', away)).toEqual([]);
  });
  it('has one name for each, and says in a few words what it is', () => {
    const all = waysFrom('pub', as('admin'));
    expect(new Set(all.map((w) => w.id)).size).toBe(all.length);
    expect(new Set(all.map((w) => w.title)).size).toBe(all.length);
    for (const w of all) { expect(w.detail, w.title).not.toBe(''); expect(w.detail.length, w.detail).toBeLessThanOrEqual(47); /* what fits beside its picture on the smallest phone */ expect(w.detail, w.title).not.toMatch(/\.$/); }
  });
});
