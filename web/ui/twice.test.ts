import { beforeEach, describe, expect, it } from 'vitest';
import { ignoreStrays, isSecond } from './twice.ts';

/** Just enough of an element: what `closest` finds for it, the words on it, and what a selector can tell it by. */
type Thing = { name: string; by?: string; inside?: Thing; says?: string; label?: string };
const element = (thing: Thing): unknown => {
  const it = { name: thing.name, localName: 'button', matches: (selector: string) => !!thing.by && selector.includes(thing.by), closest: () => thing.inside ? made(thing.inside) : it, getAttribute: () => thing.label ?? null, get textContent() { return thing.says ?? thing.name; } };
  return it;
};
const all = new Map<Thing, unknown>();
const made = (thing: Thing): unknown => { if (!all.has(thing)) all.set(thing, element(thing)); return all.get(thing); };

let page: EventTarget;
let heard: string[];
let clock: number;
beforeEach(() => {
  page = new EventTarget(); heard = []; clock = 1000; all.clear();
  ignoreStrays(page);
  for (const type of ['pointerdown', 'mousedown', 'click']) page.addEventListener(type, (e) => heard.push(`${type} ${(e.target as unknown as Thing).name}`));
});
const send = (type: string, on: Thing, o: object): Event => {
  const e = new Event(type, { cancelable: true });
  Object.defineProperties(e, Object.fromEntries(Object.entries({ target: made(on), timeStamp: clock, clientX: 100, clientY: 100, pointerType: 'mouse', detail: 1, ...o }).map(([k, value]) => [k, { value }])));
  page.dispatchEvent(e);
  return e;
};
/** A whole press, from the pointer going down to the click. Gives back what became of the click. */
const press = (on: Thing, after = 200, o: object = {}): Event => {
  clock += after;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) send(type, on, o);
  return send('click', on, o);
};
const clicks = (): string[] => heard.filter((h) => h.startsWith('click')).map((h) => h.slice(6));

const [open, beside, remove, plus]: Thing[] = [{ name: 'Find anything' }, { name: 'beside the window' }, { name: 'Remove it' }, { name: '+' }];
const menu: Thing = { name: 'More', by: '[aria-haspopup]' };

describe('a double press', () => {
  it('doesn’t reach whatever has come under the pointer since the first', () => {
    press(open);
    const second = press(beside);
    expect(heard).toEqual(['pointerdown Find anything', 'mousedown Find anything', 'click Find anything']);
    expect(second.defaultPrevented).toBe(true); // a link there isn't followed either
    // The third press of a triple one is no different.
    press(beside); press(remove);
    expect(clicks()).toEqual(['Find anything']);
  });
  it('counts in another spot, or after a while', () => {
    press(open); press(beside, 200, { clientX: 140 }); press(remove, 700, { clientX: 140 });
    expect(clicks()).toEqual(['Find anything', 'beside the window', 'Remove it']);
  });
  it('counts on the same thing, whichever part of that is hit', () => {
    press({ name: 'picture', inside: plus }); press({ name: 'words', inside: plus }); press(plus, 60);
    expect(clicks()).toEqual(['picture', 'words', '+']);
  });
  it('leaves a menu open that the first press has opened, and shuts it with a press of its own', () => {
    press(menu); press(menu);
    expect(clicks()).toEqual(['More']);
    press(menu, 900);
    expect(clicks()).toEqual(['More', 'More']);
  });
  it('follows a link once, and leaves the keyboard where that has put it', () => {
    const map: Thing = { name: 'Map', by: 'a, ' };
    press(map); press(map);
    expect(heard).toEqual(['pointerdown Map', 'mousedown Map', 'click Map']);
  });
  it('sends a form once', () => {
    const add: Thing = { name: 'Add it', by: '[type="submit"]' };
    press(add); press(add); press(add, 300);
    expect(clicks()).toEqual(['Add it']);
    press(add, 600);
    expect(clicks()).toEqual(['Add it', 'Add it']);
  });
  it('doesn’t reach a button that stands for something else by now', () => {
    const hide: Thing = { name: 'the button', says: 'Hide it' };
    press(hide); hide.says = 'Stop hiding it'; press(hide); press(hide);
    expect(clicks()).toEqual(['the button']);
    press(hide, 700);
    expect(clicks()).toEqual(['the button', 'the button']);
    // Only what is read aloud says so when there is just a picture on it.
    const look: Thing = { name: 'the picture', says: '', label: 'Show as a list' };
    press(look, 900); look.label = 'Show the drawings'; press(look);
    expect(clicks()).toEqual(['the button', 'the button', 'the picture']);
  });
  it('gives a finger more room than a mouse', () => {
    press(open, 0, { pointerType: 'touch' }); press(beside, 200, { pointerType: 'touch', clientX: 115, clientY: 110 });
    expect(clicks()).toEqual(['Find anything']);
    press(open, 900); press(remove, 200, { clientX: 115 });
    expect(clicks()).toEqual(['Find anything', 'Find anything', 'Remove it']);
  });
  it('never gets in the way of the keyboard, or of a program that presses a button', () => {
    press(open); press(beside);
    clock += 50; send('click', remove, { detail: 0 });
    expect(clicks()).toEqual(['Find anything', 'Remove it']);
  });
  it('is told by when and where it lands', () => {
    const first = { x: 10, y: 10, t: 0, touch: false };
    expect([isSecond(null, first), isSecond(first, { ...first, t: 499 }), isSecond(first, { ...first, t: 500 }), isSecond(first, { ...first, t: 90, x: 17 }), isSecond(first, { ...first, t: 90, x: 17, touch: true })]).toEqual([false, true, false, false, true]);
  });
});
