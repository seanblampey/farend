import { describe, expect, it } from 'vitest';
import { STAGES, type Stage } from '../../shared/schema.ts';
import { skip, trackProgress } from './progress.ts';
import { pause } from './timing.ts';

const watch = (): { heard: Stage[][]; onStages: (s: Stage[]) => void } => { const heard: Stage[][] = []; return { heard, onStages: (s) => heard.push(s) }; };

describe('running the steps of a scan', () => {
  it('starts with eight waiting steps, in order', () => {
    expect(trackProgress().stages()).toEqual(STAGES.map((id) => ({ id, state: 'waiting', progress: 0, note: '' })));
  });
  it('speaks up at once when a step starts or ends, and only now and then in between', async () => {
    const { heard, onStages } = watch();
    const p = trackProgress({ onStages });
    await p.step('sweep', 'Oh dear', async (move) => {
      for (let i = 1; i <= 500; i++) move(i / 1000, `${i} called`);
      expect(heard).toHaveLength(1);
      await pause(150);
      expect(heard).toHaveLength(2); // the latest, not the first
      expect(heard[1][1]).toEqual({ id: 'sweep', state: 'running', progress: 0.5, note: '500 called' });
      move(1, 'last word');
      return { note: '18 answered' };
    });
    await pause(150);
    expect(heard).toHaveLength(3);
    expect(heard[2][1]).toEqual({ id: 'sweep', state: 'done', progress: 1, note: '18 answered' });
    expect(heard[0][1].state).toBe('running'); // what was said earlier has not changed since
  });
  it('never goes backwards, never says too much, and tidies whatever came from the network', async () => {
    const p = trackProgress();
    await p.step('names', 'Oh dear', async (move) => {
      move(0.6, 'x');
      move(0.2, `a\u0007${'b'.repeat(400)}`);
      expect(p.stages()[3]).toMatchObject({ progress: 0.6, note: `a ${'b'.repeat(198)}` });
      move(Number.NaN, 'y');
      expect(p.stages()[3].progress).toBe(0.6);
      return skip('Not needed');
    });
    expect(p.stages()[3]).toEqual({ id: 'names', state: 'skipped', progress: 1, note: 'Not needed' });
  });
  it('carries on after a step that goes wrong, and passes the problem on for the log', async () => {
    const problems: unknown[] = [];
    const p = trackProgress({ onProblem: (step, e) => problems.push([step, String(e)]) });
    await p.step('switches', 'Couldn’t finish asking the switches', async (move) => { move(0.4, 'x'); throw new Error('bang'); });
    await p.step('cables', 'Oh dear', async () => ({ note: 'fine' }));
    expect(problems).toEqual([['switches', 'Error: bang']]);
    expect(p.stages().slice(5, 7)).toEqual([{ id: 'switches', state: 'failed', progress: 0.4, note: 'Couldn’t finish asking the switches' }, { id: 'cables', state: 'done', progress: 1, note: 'fine' }]);
  });
  it('lets being stopped through, whatever else went wrong at the time', async () => {
    const stop = new AbortController();
    const p = trackProgress({ signal: stop.signal, onProblem: () => { throw new Error('being stopped is not a problem'); } });
    await expect(p.step('sweep', 'x', async () => { stop.abort(); throw new Error('socket closed'); })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(p.step('names', 'x', async () => { throw new Error('should never run'); })).rejects.toMatchObject({ name: 'AbortError' });
    expect(p.stages()[3].state).toBe('waiting');
  });
  it('ignores leftovers from a step that has ended, and says nothing once closed', async () => {
    const { heard, onStages } = watch();
    const p = trackProgress({ onStages });
    let late = (_part: number, _note: string): void => {};
    await p.step('names', 'x', async (move) => { late = move; move(0.5, 'half'); return { note: 'done' }; });
    late(0.9, 'too late');
    p.close();
    await pause(150);
    expect(heard).toHaveLength(2);
    expect(p.stages()[3].note).toBe('done');
  });
});
