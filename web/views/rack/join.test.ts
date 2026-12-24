import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { joinWords, type End } from './useJoin.ts';

const site = demoSite();
const jack = (deviceId: string, portId: string): End => ({ deviceId, portId, side: 'front' });

describe('what it says while ports are being connected', () => {
  it('says how to start, and then what has been picked', () => {
    expect(joinWords(site, null, null)).toEqual({ words: 'Drag from one port to another, or pick both.', bad: false });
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
