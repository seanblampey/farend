import { expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { startFrom } from './draft.ts';
import { parse, rehome, withOne, without, type Unfinished } from './unfinished.ts';

const one: Unfinished = { at: 'make', id: 'gen-switch-24', t: startFrom(LIBRARY[0]) };

it('keeps half-finished work, even without a name yet', () => {
  expect(parse(JSON.stringify([one]))).toEqual([one]);
  expect(parse(JSON.stringify([{ ...one, t: { ...one.t, source: 'https:/' } }]))[0].t.source).toBe('https:/');
});

it('ignores anything it can’t draw', () => {
  for (const raw of [null, '', 'nonsense', '{}', '[null, 3, {}]', JSON.stringify([{ ...one, at: 'see' }]), JSON.stringify([{ ...one, t: { ...one.t, width: null } }])]) expect(parse(raw)).toEqual([]);
});

it('carries on as something new when what it came from is gone', () => {
  const change: Unfinished = { ...one, at: 'change', id: 't_1' };
  const [stays, gone] = [(id: string) => id !== 't_9', (id: string) => id === 'gen-switch-24' || id === 'empty-case'];
  expect(rehome([one, change], stays, 'empty-case')).toEqual([one, change]);
  expect(rehome([one, change], gone, 'empty-case')).toEqual([one, { ...change, at: 'make', id: 'empty-case' }]);
  // Only one can take that place, and never from something already there.
  const again: Unfinished = { ...change, id: 't_2' };
  expect(rehome([change, again], gone, 'empty-case').map((x) => x.id)).toEqual(['empty-case', 't_2']);
  expect(rehome([{ ...one, id: 'empty-case' }, change], gone, 'empty-case')[1]).toEqual(change);
});

it('holds one for each thing started, newest first', () => {
  const other: Unfinished = { ...one, at: 'change', id: 't_1' };
  const later: Unfinished = { ...one, t: { ...one.t, model: 'Named now' } };
  const list = withOne(withOne(withOne([], one), other), later);
  expect(list).toEqual([later, other]);
  expect(without(list, { at: 'make', id: 'gen-switch-24' })).toEqual([other]);
  expect(without(list, { at: 'make', id: 't_1' })).toEqual(list);
});
