import { describe, expect, it } from 'vitest';
import { type Clue, clue, clueList } from './clues.ts';

const named = (ip: string, name: string): Clue => clue(ip, 'mdns', { name });

describe('a list of what devices said', () => {
  it('keeps each thing once, and tells about it as it comes in', () => {
    const heard: string[] = [];
    const list = clueList((c) => heard.push(c.name));
    for (const c of [named('10.20.0.5', 'Till 1'), named('10.20.0.5', 'Till 1'), named('10.20.0.6', 'Till 1'), named('10.20.0.5', ''), named('10.20.0.5', 'pos-01')]) list.add(c);
    expect(heard).toEqual(['Till 1', 'Till 1', 'pos-01']);
    expect(list.all().map((c) => [c.ip, c.name])).toEqual([['10.20.0.5', 'Till 1'], ['10.20.0.6', 'Till 1'], ['10.20.0.5', 'pos-01']]);
    expect([list.has('10.20.0.5'), list.has('10.20.0.7'), list.devices()]).toEqual([true, false, 2]);
  });

  it('has room for only so much, from one device or from all of them', () => {
    const list = clueList(() => {});
    for (let i = 0; i < 500; i++) for (const ip of ['10.20.0.5', '10.20.0.6']) list.add(named(ip, `Name ${i}`));
    expect(list.all()).toHaveLength(400);
    const small = clueList(() => {}, 20_000);
    for (let i = 0; i < 500; i++) small.add(clue(`10.20.1.${i % 250}`, 'wsd', { name: `Name ${i}`, said: Array.from({ length: 20 }, (_, n) => `${n} ${'x'.repeat(100)}`) }));
    expect(small.all().length).toBeGreaterThan(5);
    expect(JSON.stringify(small.all()).length).toBeLessThan(21_000);
  });
});
