import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import { fileName, readFile, settle, writeFile } from './file.ts';

const mine = makeTemplate({ id: 't_abc', maker: 'Boerderij', model: 'Tapkast 12+', kind: 'other', custom: true, source: 'https://example.com/tap', groups: [makeGroup({ id: 'a', kind: 'rj45', count: 12 })] });
const wrap = (equipment: unknown, more = {}) => JSON.stringify({ farend: 1, equipment, ...more });

describe('an equipment file', () => {
  it('comes back exactly as it was saved', () => {
    expect(readFile(writeFile(mine))).toEqual(mine);
    for (const t of LIBRARY.slice(0, 60)) expect(readFile(writeFile(t))).toEqual({ ...t, custom: true });
  });

  it('has a name a person can recognise', () => {
    expect(fileName(LIBRARY.find((t) => t.id === 'ubnt-usw-24-poe')!)).toBe('ubiquiti-usw-24-poe.json');
    expect(fileName({ ...mine, maker: '', model: 'Café №3 / «rack»' })).toBe('cafe-no3-rack.json');
    expect(fileName({ ...mine, maker: '', model: '机柜' })).toBe('equipment.json');
  });

  it('says what is wrong with a file it can’t use', () => {
    expect(() => readFile('hello')).toThrow(/isn’t an equipment file/);
    expect(() => readFile('[1]')).toThrow(/isn’t an equipment file/);
    expect(() => readFile('{"name":"x"}')).toThrow(/isn’t an equipment file/);
    expect(() => readFile(JSON.stringify({ farend: 1, site: {} }))).toThrow(/whole site/);
    expect(() => readFile(JSON.stringify({ farend: 2, equipment: mine }))).toThrow(/newer Farend/);
    expect(() => readFile(wrap({ ...mine, width: -4 }))).toThrow(/damaged/);
    expect(() => readFile(wrap({ ...mine, groups: [mine.groups[0], mine.groups[0]] }))).toThrow(/damaged/);
    expect(() => readFile('x'.repeat(500_000))).toThrow(/too big/);
  });

  it('drops anything that could do harm or does not belong', () => {
    expect(readFile(wrap({ ...mine, source: 'javascript:alert(1)' })).source).toBe('');
    expect(readFile(wrap({ ...mine, source: 7 })).source).toBe('');
    expect(readFile(wrap({ ...mine, custom: false, extra: '<script>' }))).toEqual(mine);
  });
});

describe('bringing one in', () => {
  it('knows when it is already here', () => {
    expect(settle({ ...mine, id: 'other' }, [mine])).toEqual({ already: mine });
    const [first] = LIBRARY;
    expect(settle({ ...first, custom: true }, [])).toEqual({ already: first });
  });

  it('never replaces what is here, even when the id is the same', () => {
    expect(settle(mine, [])).toEqual({ add: mine });
    const changed = settle({ ...mine, model: 'Tapkast 14' }, [mine]);
    if (!('add' in changed)) throw new Error('should have been new');
    expect(changed.add.id).not.toBe(mine.id);
    expect(changed.add.model).toBe('Tapkast 14');
  });
});
