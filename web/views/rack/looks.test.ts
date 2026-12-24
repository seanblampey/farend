import { describe, expect, it } from 'vitest';
import type { Target } from '../../../shared/live.ts';
import { keepLooks, type Look } from './looks.ts';

const [core, server]: Target[] = [{ type: 'device', id: 'core' }, { type: 'device', id: 'server' }];
const whole: Look = { view: { type: 'home' }, rackId: null };
const close: Look = { view: { type: 'device', deviceId: 'server' }, rackId: 'rack-main' };

/** Somebody looked at the switch from where everything can be seen, and then went right up to the server. */
function begin() {
  let time = 0;
  let address = '/sites/pub?at=device.server';
  const looks = keepLooks({ now: () => time, here: () => address });
  looks.left('pub', null, whole);
  looks.left('pub', core, whole);
  looks.left('pub', server, close);
  return { looks, wait: (ms: number) => { time += ms; }, goOn: (to: string) => { address = to; } };
}

describe('how the racks were being looked at', () => {
  it('comes back with the card when somebody goes back to it', () => {
    const { looks } = begin();
    looks.returning('device.core');
    expect(looks.again('pub', core)).toBe(whole);
    looks.returning('device.server');
    expect(looks.again('pub', server)).toBe(close);
    looks.returning('');
    expect(looks.again('pub', null)).toBe(whole);
  });
  it('is of no use to somebody who gets there in another way, and wants to be shown it', () => {
    const { looks, wait } = begin();
    expect(looks.again('pub', core)).toBeNull();
    looks.returning('device.server');
    expect(looks.again('pub', core)).toBeNull();
    looks.returning('device.core'); wait(60_000);
    expect(looks.again('pub', core)).toBeNull();
  });
  it('is not for the next page either, such as the racks when somebody went back to a list and presses ‘Show in the rack’ there', () => {
    const { looks, goOn } = begin();
    goOn('/sites/pub/devices?at=device.core');
    looks.returning('device.core');
    goOn('/sites/pub?at=device.core');
    expect([looks.first('pub'), looks.again('pub', core)]).toEqual([null, null]);
  });
  it('is kept for each site apart, and the last time counts', () => {
    const { looks } = begin();
    looks.left('pub', core, close);
    looks.returning('device.core');
    expect([looks.again('home', core), looks.again('pub', core)]).toEqual([null, close]);
  });
  it('is there for a page that is only just opening, before it knows what is selected', () => {
    const { looks, wait } = begin();
    expect(looks.first('pub')).toBeNull();
    looks.returning('device.server'); wait(500);
    expect(looks.first('pub')).toBe(close);
    expect(looks.first('home')).toBeNull();
  });
});
