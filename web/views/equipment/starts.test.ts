import { expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { Template } from '../../../shared/schema.ts';
import { problems, stillEmpty } from './checks.ts';
import { startFrom } from './draft.ts';
import { EMPTY_CASE, startAt, startsIn } from './starts.ts';

it('offers a plain switch in three sizes, a patch panel, a server, a small box and an empty case', () => {
  const starts = startsIn(LIBRARY);
  expect(starts.map((s) => s.t.id)).toEqual(['gen-switch-8', 'gen-other', 'gen-switch-24', 'gen-switch-48', 'gen-panel-24', 'gen-server-1u', 'empty-case']);
  for (const { t } of starts) {
    expect(Template.safeParse(t).success, t.id).toBe(true);
    // All that is missing is a name, and that isn't mentioned until someone tries to save.
    const mine = startFrom(t);
    expect(problems(mine).map((p) => p.words), t.id).toEqual(['Give it a name']);
    expect(problems(mine).every((p) => stillEmpty(mine, p))).toBe(true);
  }
});

it('can start from anything there is, and from nothing that isn’t there', () => {
  expect(startAt(LIBRARY, 'ubnt-usw-24-poe')?.model).toBe('USW-24-PoE');
  expect(startAt([], EMPTY_CASE.id)).toBe(EMPTY_CASE);
  expect(startAt(LIBRARY, 'nothing-like-it')).toBeUndefined();
});
