import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../../shared/demo/site.ts';
import { askReader, type Answer, type Helper, type Question } from './ask.ts';
import { createReader } from './reader.ts';
import type { Site } from '../../../../../shared/schema.ts';

const site = demoSite();
const text = 'From device,From port,To device\nCore switch,20,Bar TV';

/** A worker that only answers when it is told to. */
function pretend(): Helper & { asked: Question[]; ended: boolean; answer: (n: number) => Promise<void>; fail: () => void } {
  const reader = createReader();
  let had: Site;
  return {
    asked: [], ended: false, onmessage: null, onerror: null,
    postMessage(q) { this.asked.push(q); if ('site' in q && q.site) had = q.site; },
    terminate() { this.ended = true; },
    async answer(i) {
      const q = this.asked[i];
      const is = 'given' in q ? await reader.open(q.given) : await reader.read(had, q.sheet, q.options);
      this.onmessage?.({ data: { n: q.n, is } } as MessageEvent<Answer>);
    },
    fail() { this.onerror?.({} as ErrorEvent); },
  };
}
/** Whether something has been answered yet. */
const settled = async (p: Promise<unknown>): Promise<boolean> => { let done = false; void p.then(() => { done = true; }); await new Promise((go) => { setTimeout(go, 5); }); return done; };

describe('with a worker', () => {
  it('opens a sheet and reads it', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    const opened = ask.open({ text });
    await helper.answer(0);
    expect(await opened).toEqual({ sheets: [{ name: '', hidden: false }], first: 0 });
    const read = ask.read(site, 0, {});
    await helper.answer(1);
    expect(await read).toMatchObject({ about: 'cables', leads: [{ b: { name: 'Bar TV' } }] });
  });
  it('sends the site along only when it is another one', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    void ask.open({ text });
    void ask.read(site, 0, {});
    void ask.read(site, 0, { headings: false });
    void ask.read({ ...site }, 0, {});
    expect(helper.asked.map((q) => 'site' in q)).toEqual([false, true, false, true]);
  });
  it('gives no answer to a question once there is a newer one', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    void ask.open({ text });
    await helper.answer(0);
    const [first, second] = [ask.read(site, 0, {}), ask.read(site, 0, { about: 'devices' })];
    await helper.answer(1);
    await helper.answer(2);
    expect(await second).toMatchObject({ about: 'devices' });
    expect(await settled(first)).toBe(false);
  });
  it('says nothing more once it has been stopped', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    const opened = ask.open({ text });
    ask.stop();
    expect(helper.ended).toBe(true);
    await helper.answer(0);
    expect(await settled(opened)).toBe(false);
  });
});

describe('without one', () => {
  it('does the same on the page when a worker won’t start', async () => {
    const ask = askReader(() => { throw new Error('not allowed'); });
    expect(await ask.open({ text })).toMatchObject({ first: 0 });
    expect(await ask.read(site, 0, {})).toMatchObject({ leads: [{ b: { name: 'Bar TV' } }] });
    const [first, second] = [ask.read(site, 0, {}), ask.read(site, 0, { about: 'devices' })];
    expect(await second).toMatchObject({ about: 'devices' });
    expect(await settled(first)).toBe(false);
  });
  it('takes over when the worker gives up before the file is open', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    const opened = ask.open({ text });
    helper.fail();
    expect(helper.ended).toBe(true);
    expect(await opened).toMatchObject({ first: 0 });
    expect(await ask.read(site, 0, {})).toMatchObject({ leads: [{ b: { name: 'Bar TV' } }] });
  });
  it('opens the file again when the worker gives up halfway', async () => {
    const helper = pretend();
    const ask = askReader(() => helper);
    void ask.open({ text });
    await helper.answer(0);
    const read = ask.read(site, 0, {});
    helper.fail();
    expect(await read).toMatchObject({ leads: [{ b: { name: 'Bar TV' } }] });
  });
  it('stops as well', async () => {
    const ask = askReader(() => { throw new Error('not allowed'); });
    const opened = ask.open({ text });
    ask.stop();
    expect(await settled(opened)).toBe(false);
  });
});
