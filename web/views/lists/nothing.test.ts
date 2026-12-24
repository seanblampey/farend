import { describe, expect, it } from 'vitest';
import { EVERY_CABLE } from './cables.ts';
import { EVERY_DEVICE } from './devices.ts';
import { noCables, noDevices } from './nothing.ts';

describe('an empty list', () => {
  it('says when the filters are what is in the way', () => {
    expect(noDevices({ ...EVERY_DEVICE, q: ' printer ', room: 'dock' }, 2, false)).toEqual({ title: 'No device matches “printer” with this filter on', text: '2 devices do without it.', loosen: true });
    expect(noCables({ ...EVERY_CABLE, q: 'till', colour: '#fff', todo: 'flagged' }, 1)).toEqual({ title: 'No cable matches “till” with these filters on', text: '1 cable does without them.', loosen: true });
  });
  it('gives a hint when nothing matches at all, filters or not', () => {
    expect(noDevices({ ...EVERY_DEVICE, q: 'zebra' }, 0, false)).toMatchObject({ title: 'No device matches “zebra”', loosen: false });
    expect(noDevices({ ...EVERY_DEVICE, q: 'zebra', todo: 'any' }, 0, true).text).toMatch(/something on the network fits/);
  });
  it('calls good news good news', () => {
    expect(noDevices({ ...EVERY_DEVICE, todo: 'any' }, 0, false).title).toBe('Nothing to do');
    expect(noDevices({ ...EVERY_DEVICE, todo: 'confirm' }, 0, false).title).toBe('Every device has been confirmed');
    expect(noCables({ ...EVERY_CABLE, todo: 'any' }, 0).title).toBe('Nothing to do');
    expect(noCables({ ...EVERY_CABLE, todo: 'flagged' }, 0).title).toBe('No cable is flagged');
    expect(noCables({ ...EVERY_CABLE, todo: 'stops' }, 0).title).toBe('No cable stops at a panel');
    expect(noCables({ ...EVERY_CABLE, todo: 'bare' }, 0).title).toBe('Every cable has a label');
  });
  it('talks about one filter as one filter', () => {
    expect(noCables({ ...EVERY_CABLE, colour: '#2563c9' }, 0)).toMatchObject({ title: 'None left', text: 'Take the filter off to see the rest.' });
    expect(noDevices({ ...EVERY_DEVICE, kind: 'till', todo: 'any' }, 0, false).title).toBe('No device is all of those things');
  });
});
