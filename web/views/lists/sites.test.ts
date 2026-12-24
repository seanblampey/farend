import { describe, expect, it } from 'vitest';
import type { SiteCard } from '../../../shared/schema.ts';
import { byNeed, codeFrom, copyName, findSites, needsOf, sameName, sizeOf, summary } from './sites.ts';

const card = (name: string, p: Partial<SiteCard> = {}): SiteCard => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, code: '', address: '', updatedAt: '2026-12-01T01:00:00.000Z', racks: 1, devices: 12, cables: 20, toCheck: 0, quiet: 0, lastScanAt: '2026-12-20T01:00:00.000Z', uses: {}, ...p });

describe('which one needs me today', () => {
  const list = [card('Depot'), card('Cellar 10', { toCheck: 1 }), card('Cellar 9', { toCheck: 1 }), card('Brewery', { quiet: 2, toCheck: 1 }), card('Annexe', { toCheck: 5 })];
  it('puts the ones that need someone first', () => {
    expect(byNeed(list).map((c) => c.name)).toEqual(['Brewery', 'Annexe', 'Cellar 9', 'Cellar 10', 'Depot']);
    expect(list[0].name).toBe('Depot'); // the list it was given is left as it was
  });
  it('says why', () => {
    expect(needsOf(list[3])).toEqual([{ tone: 'bad', words: '2 devices have gone quiet' }, { tone: 'slow', words: '1 other thing worth a look' }]);
    expect(needsOf(card('x', { quiet: 1 }))[0].words).toBe('1 device has gone quiet');
    expect(needsOf(list[0])).toEqual([{ tone: 'plain', words: 'Nothing needs a look' }]);
    expect(needsOf(card('x', { lastScanAt: null }))).toEqual([{ tone: 'plain', words: 'Not scanned yet' }]);
  });
  it('sums it up in a line', () => {
    const [depot, , , brewery, annexe] = list;
    expect(summary(list)).toBe('4 of your 5 sites need a look.');
    expect(summary([depot, card('Shed'), card('Barn')])).toBe('Nothing needs a look at any of your 3 sites.');
    expect(summary([depot, card('Shed')])).toBe('Nothing needs a look at either site.');
    expect(summary([depot, brewery])).toBe('Brewery needs a look. The other one is fine.');
    expect(summary([depot, brewery, card('Shed')])).toBe('Brewery needs a look. The other 2 are fine.');
    expect(summary([brewery])).toBe('Brewery needs a look.');
    expect(summary([depot])).toBe('Nothing needs a look.');
    expect([summary([brewery, annexe]), summary([brewery, annexe, card('x', { quiet: 1 })])]).toEqual(['Both sites need a look.', 'All 3 sites need a look.']);
  });
  it('never calls a site fine when nobody has scanned it', () => {
    const [depot, , , brewery, annexe] = list;
    const [shed, barn] = [card('Shed', { lastScanAt: null }), card('Barn', { lastScanAt: null })];
    expect(summary([shed])).toBe('Once it has been scanned, this page says what needs a look.');
    expect([summary([shed, barn]), summary([shed, barn, shed])]).toEqual(['Neither site has been scanned yet.', 'None of your 3 sites has been scanned yet.']);
    expect(summary([brewery, shed])).toBe('Brewery needs a look. The other one hasn’t been scanned yet.');
    expect(summary([brewery, depot, shed])).toBe('Brewery needs a look. One hasn’t been scanned yet.');
    expect(summary([brewery, annexe, shed, barn])).toBe('2 of your 4 sites need a look. 2 haven’t been scanned yet.');
    expect(summary([depot, shed])).toBe('Nothing needs a look. One hasn’t been scanned yet.');
  });
});

it('says how big a site is', () => {
  expect(sizeOf(card('x', { racks: 1, devices: 47, cables: 66 }))).toBe('1 rack, 47 devices, 66 cables');
  expect(sizeOf(card('x', { racks: 0, devices: 3, cables: 0 }))).toBe('3 devices');
  expect(sizeOf(card('x', { racks: 0, devices: 0, cables: 0 }))).toBe('Nothing written down yet');
});

it('finds a site by any of its words', () => {
  const list = [card('Café Zoë', { address: '12 High Street' }), card('Smith’s Depot', { code: 'SD2' })];
  const find = (q: string) => findSites(list, q).map((c) => c.name);
  expect([find('zoe'), find('high st'), find('smiths'), find('sd2'), find('igh'), find('  ')]).toEqual([['Café Zoë'], ['Café Zoë'], ['Smith’s Depot'], ['Smith’s Depot'], [], ['Café Zoë', 'Smith’s Depot']]);
});

describe('a short code from the name', () => {
  it('uses first letters, or the start of a single word', () => {
    expect(['Saltbush Brewing Co', 'The Depot', 'Café on the Corner', 'Shop 12', '42', ''].map((n) => codeFrom(n, []))).toEqual(['SBC', 'DEP', 'CC', 'S12', '42', '']);
    expect(codeFrom('One Two Three Four Five Six Seven', [])).toBe('OTTFF');
  });
  it('never repeats a code that is taken', () => {
    expect(codeFrom('Depot', ['dep'])).toBe('DEP2');
    expect(codeFrom('Depot', ['DEP', 'DEP2'])).toBe('DEP3');
    expect(codeFrom('Shop 1', ['S1'])).toBe('S1-2'); // S12 would look like shop 12
  });
});

describe('a copy of a site that is still here', () => {
  it('gets a name that nothing else has', () => {
    expect(copyName('Saltbush Brewing', ['Saltbush Brewing', 'Depot'])).toBe('Saltbush Brewing (copy)');
    expect(copyName('Saltbush Brewing', ['Saltbush Brewing', 'saltbush  brewing (Copy)'])).toBe('Saltbush Brewing (copy 2)');
    expect(copyName('Depot', ['Depot', 'Depot (copy)', 'Depot (copy 2)', 'Depot (copy 3)'])).toBe('Depot (copy 4)');
  });
  it('says so once, for a copy of a copy', () => {
    expect(copyName('Depot (copy)', ['Depot', 'Depot (copy)'])).toBe('Depot (copy 2)');
    expect(copyName('Depot (copy 2)', ['Depot (copy)', 'Depot (copy 2)'])).toBe('Depot (copy 3)');
    expect(copyName('(copy)', ['(copy)'])).toBe('(copy) (copy)'); // that is all there is to its name
  });
  it('says so even when the one that is here has another name by now', () => {
    expect(copyName('Saltbush Brewing', ['Saltbush Brewing Co'])).toBe('Saltbush Brewing (copy)');
  });
  it('fits, however long the name is', () => {
    const long = 'Brewery '.repeat(15).trim(); // 119 letters
    const name = copyName(long, [long]);
    const second = copyName(long, [long, name]);
    expect([name.length, name.slice(100), second.slice(100)]).toEqual([120, 'ery Brewery B (copy)', 'ery Brewery (copy 2)']);
  });
});

it('takes two names for the same one when only capitals and spaces differ', () => {
  expect(sameName(' Saltbush  Brewing', 'saltbush brewing')).toBe(true);
  expect(sameName('Saltbush Brewing', 'Saltbush Brewing (copy)')).toBe(false);
});
