import { expect, test } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { matching } from './find.ts';
import { wiringOf } from './plan/wiring.ts';

const w = wiringOf(demoSite());
const names = (text: string): string[] => matching(w, text).map((t) => t.name);

test('names that start with it come first', () => {
  expect(names('pack').slice(0, 2)).toEqual(['Packaging access point', 'Packaging battery backup']);
  expect(names('till')).toEqual(['Till 1', 'Till 2', 'Till 3']);
});
test('every word has to match, in any order', () => {
  expect(names('camera dock')).toEqual(['Dock camera']);
  expect(names('switch office')).toEqual(['Office switch']);
});
test('finds things by what they are and by their room', () => {
  expect(names('access point')).toHaveLength(4);
  expect(names('taproom')).toContain('Till 2');
});
test('does not mind capitals, accents or apostrophes', () => {
  expect(names('MANAGERS')).toEqual(['Manager’s computer', 'Manager’s phone']);
});
test('finds nothing for nothing', () => {
  expect(names('  ')).toEqual([]);
  expect(names('zeppelin')).toEqual([]);
});
