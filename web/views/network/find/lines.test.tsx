import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Suggestion } from '../../../../shared/live.ts';
import { words } from '../../../../test/slips.ts';
import type { Tally } from './hosts.ts';
import { Lines } from './Lines.tsx';

const some = (n: number, kind: Suggestion['kind'] = 'details'): Suggestion[] => Array.from({ length: n }, () => ({ kind }) as Suggestion);
const said = (p: Partial<Parameters<typeof Lines>[0]>, counts: Partial<Tally['counts']> = {}): string[] => {
  const tally = { answered: 12, earlier: 0, allRecorded: true, quietUnwatched: 0, counts: { quiet: 0, passing: 0, ...counts } } as Tally;
  return words(renderToStaticMarkup(<Lines tally={tally} faults={[]} fresh={[]} checks={[]} tidy={[]} go={() => {}} {...p} />)).split('\n').map((x) => x.trim()).filter(Boolean);
};

describe('what came of a scan', () => {
  it('is that all is well when it is, with whatever small things are left', () => {
    expect(said({})).toEqual(['Everything that answered is in the record, and nothing looks wrong']);
    expect(said({ tidy: some(6) }, { passing: 1 })).toEqual(['Everything that answered is in the record, and nothing looks wrong', '6 small things to tidy up', '1 phone or laptop is passing through']);
  });
  it('is what needs doing when something does, worst first', () => {
    expect(said({ faults: some(1), fresh: [...some(2, 'new-device'), ...some(1, 'new-cable')], checks: some(3), tidy: some(1) }, { quiet: 2 })).toEqual([
      '1 thing needs fixing', '2 aren’t in the record', '1 cable isn’t in the record', '3 things need checking', '2 have gone quiet', '1 small thing to tidy up',
    ]);
  });
});
