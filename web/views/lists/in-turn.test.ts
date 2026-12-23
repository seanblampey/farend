import { expect, it } from 'vitest';
import { turns } from './in-turn.ts';

const tick = () => new Promise((r) => { setTimeout(r, 1); });

it('runs only a few at once, and all of them in the end', async () => {
  const inTurn = turns(3);
  let [now, most] = [0, 0];
  const done = await Promise.all(Array.from({ length: 20 }, (_, i) => inTurn(async () => { most = Math.max(most, ++now); await tick(); now--; return i; })));
  expect(most).toBe(3);
  expect(done).toEqual(Array.from({ length: 20 }, (_, i) => i));
});

it('skips what nobody wants any more, and carries on after a failure', async () => {
  const inTurn = turns(1);
  const ran: string[] = [];
  let wanted = true;
  const jobs = [
    inTurn(async () => { await tick(); wanted = false; ran.push('first'); throw new Error('no'); }).catch(() => 'failed'),
    inTurn(async () => { ran.push('second'); return 'second'; }, () => wanted),
    inTurn(async () => { ran.push('third'); return 'third'; }),
  ];
  expect(await Promise.all(jobs)).toEqual(['failed', null, 'third']);
  expect(ran).toEqual(['first', 'third']);
});
