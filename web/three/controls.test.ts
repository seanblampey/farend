import { beforeEach, describe, expect, it } from 'vitest';
import { listen, type Hands } from './controls.ts';

/** Just enough of a canvas to send real pointer events to. */
class Board extends EventTarget {
  style = { touchAction: '' };
  getBoundingClientRect(): { left: number; top: number } { return { left: 10, top: 20 }; }
  setPointerCapture(): void {}
}
type Say = Record<string, unknown>;
let board: Board;
let heard: string[];
let took: boolean;
let clock: number;

const send = (type: string, o: Say = {}): void => {
  const e = new Event(type, { cancelable: true });
  clock += 16;
  Object.defineProperties(e, Object.fromEntries(Object.entries({ pointerId: 1, pointerType: 'mouse', button: 0, shiftKey: false, ctrlKey: false, deltaMode: 0, deltaY: 0, clientX: 0, clientY: 0, timeStamp: clock, ...o }).map(([k, value]) => [k, { value }])));
  board.dispatchEvent(e);
};
const at = (x: number, y: number, o: Say = {}): Say => ({ clientX: x + 10, clientY: y + 20, ...o });

beforeEach(() => {
  board = new Board(); heard = []; took = false; clock = 0;
  const say = (name: string) => (...a: unknown[]): void => { heard.push([name, ...a.map((v) => (v && typeof v === 'object' ? `${(v as { x: number }).x},${(v as { y: number }).y}` : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v)))].join(' ')); };
  const hands: Hands = {
    grab: (s) => { say('grab')(s); return took; }, drag: say('drag'), drop: say('drop'), turn: say('turn'), slide: say('slide'), zoom: say('zoom'), flick: say('flick'), hover: say('hover'), click: say('click'),
  };
  listen(board as unknown as HTMLElement, hands);
});

describe('hands on the picture', () => {
  it('clicks when the pointer has barely moved', () => {
    send('pointerdown', at(100, 100)); send('pointermove', at(102, 101)); send('pointerup', at(102, 101));
    expect(heard).toEqual(['click 102,101', 'hover 102,101']);
  });
  it('counts a double press once, because the picture may have moved under the pointer by then', () => {
    const press = (x: number, y: number, o: Say = {}): void => { send('pointerdown', at(x, y, o)); send('pointerup', at(x, y, o)); };
    const clicks = (): string[] => heard.filter((h) => h.startsWith('click'));
    press(100, 100); clock += 150; press(102, 101); clock += 150; press(102, 101);
    expect(clicks()).toEqual(['click 100,100']);
    // Somewhere else, or after a while, it is a press of its own.
    clock += 100; press(140, 100); clock += 700; press(140, 100);
    expect(clicks().slice(1)).toEqual(['click 140,100', 'click 140,100']);
    // A finger never comes down on quite the same spot.
    clock += 700;
    const f = { pointerType: 'touch' };
    press(200, 200, f); clock += 200; press(214, 208, f); clock += 200; press(260, 200, f);
    expect(clicks().slice(3)).toEqual(['click 200,200', 'click 260,200']);
  });
  it('still turns when the second press of two becomes a drag', () => {
    send('pointerdown', at(100, 100)); send('pointerup', at(100, 100));
    send('pointerdown', at(100, 100)); send('pointermove', at(120, 100)); send('pointermove', at(130, 100)); send('pointerup', at(130, 100));
    expect(heard).toContain('turn 10 0');
  });
  it('turns when it has moved, and does not click or hover as well', () => {
    send('pointerdown', at(100, 100)); send('pointermove', at(110, 100)); send('pointermove', at(130, 105)); send('pointerup', at(130, 105));
    expect(heard).toEqual(['hover null', 'grab 100,100', 'turn 0 0', 'turn 20 5', 'flick 1250 312.5', 'hover 130,105']);
  });
  it('hands the drag over when something is grabbed', () => {
    took = true;
    send('pointerdown', at(100, 100)); send('pointermove', at(120, 100)); send('pointermove', at(140, 100)); send('pointerup', at(140, 100));
    expect(heard).toEqual(['hover null', 'grab 100,100', 'drag 120,100', 'drag 140,100', 'drop 140,100', 'hover 140,100']);
  });
  it('calls the drag off when the system takes the pointer away', () => {
    took = true;
    send('pointerdown', at(100, 100)); send('pointermove', at(120, 100)); send('pointercancel', at(120, 100));
    expect(heard.slice(-1)).toEqual(['drop null']);
  });
  it('slides with the right button or shift', () => {
    send('pointerdown', at(0, 0, { button: 2 })); send('pointermove', at(10, 0)); send('pointermove', at(16, 3)); send('pointerup', at(16, 3));
    expect(heard).toContain('slide 6 3');
    expect(heard.some((h) => h.startsWith('grab') || h.startsWith('click'))).toBe(false);
  });
  it('pinches with two fingers, zooming towards the middle of them', () => {
    const a = { pointerType: 'touch', pointerId: 1 };
    const b = { pointerType: 'touch', pointerId: 2 };
    send('pointerdown', at(100, 100, a)); send('pointerdown', at(200, 100, b));
    send('pointermove', at(300, 100, b));
    expect(heard).toEqual(['hover null', 'zoom 0.5 200,100', 'slide 50 0']);
    send('pointerup', at(300, 100, b)); send('pointermove', at(110, 100, a)); send('pointerup', at(110, 100, a));
    expect(heard.slice(3)).toEqual(['turn 10 0']);
  });
  it('gives a finger more slack than a mouse, and never hovers', () => {
    const f = { pointerType: 'touch' };
    send('pointermove', at(5, 5, f));
    send('pointerdown', at(100, 100, f)); send('pointermove', at(107, 100, f)); send('pointerup', at(107, 100, f));
    expect(heard).toEqual(['click 107,100']);
  });
  it('zooms with the wheel, closer when it rolls forwards', () => {
    send('wheel', at(50, 60, { deltaY: -100 }));
    send('wheel', at(50, 60, { deltaY: 3, deltaMode: 1 }));
    expect(heard).toEqual(['zoom 0.85 50,60', 'zoom 1.17 50,60']);
  });
});
