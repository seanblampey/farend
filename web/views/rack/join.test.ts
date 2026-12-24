import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { joinPick, joinWords, type End } from './useJoin.ts';

const site = demoSite();
const jack = (deviceId: string, portId: string): End => ({ deviceId, portId, side: 'front' });

describe('what it says while ports are being connected', () => {
  it('says how to start, and then what has been picked', () => {
    expect(joinWords(site, null, null)).toEqual({ words: 'Drag from one port to another, or pick both. Pick equipment to come closer.', bad: false });
    expect(joinWords(site, jack('core', 'lan-33'), null)).toEqual({ words: 'From Core switch port 33. Now pick the other end.', bad: false });
  });
  it('follows the cable in the hand, and says why it can’t go somewhere', () => {
    const from = jack('core', 'lan-33');
    const pulled = (to: End | null, start = from) => joinWords(site, null, { from: start, to, done: false });
    expect(pulled(null)).toEqual({ words: 'From Core switch port 33. Take it to the other end.', bad: false });
    expect(pulled(jack('panel-a', 'p-20'))).toEqual({ words: 'Core switch port 33 to Patch panel A port 20', bad: false });
    expect(pulled(jack('panel-a', 'p-21'))).toEqual({ words: 'Patch panel A port 21 already has a cable in it.', bad: true });
    expect(pulled(jack('ups', 'out-6')).bad).toBe(true);
    // Starting from a port that is taken can't end well, wherever it goes.
    expect(pulled(null, jack('core', 'lan-17'))).toEqual({ words: 'Core switch port 17 already has a cable in it.', bad: true });
  });
});

describe('what picking something means while ports are being connected', () => {
  it('takes hold of a port, and comes closer to equipment whose ports are too small to pick', () => {
    expect(joinPick(site, { type: 'port', ...jack('core', 'lan-33') })).toEqual({ do: 'pick', end: jack('core', 'lan-33') });
    const near = { portId: 'lan-33', side: 'front' } as const;
    expect(joinPick(site, { type: 'device', deviceId: 'core', near })).toEqual({ do: 'look', view: { type: 'jacks', deviceId: 'core', near } });
  });
  it('says what to pick when the ports are easy to pick already, instead of doing nothing', () => {
    const near = { portId: 'lan-33', side: 'front' } as const;
    expect(joinPick(site, { type: 'device', deviceId: 'core', near, close: true })).toEqual({ do: 'say', words: 'Pick a port on Core switch.' });
  });
  it('says so when equipment has nothing to plug into, and lets go when nothing was picked', () => {
    expect(joinPick(site, { type: 'device', deviceId: 'tidy-1' })).toEqual({ do: 'say', words: 'Cable tidy has no ports.' });
    expect(joinPick(site, null)).toEqual({ do: 'drop' });
  });
});
