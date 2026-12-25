import { describe, expect, it } from 'vitest';
import { createBack } from './back.ts';

/** A browser's history, which goes back in its own time as real ones do. */
function browser(first = '/a') {
  const entries: { url: string; state: unknown }[] = [{ url: first, state: null }];
  let at = 0;
  const tasks: (() => void)[] = [];
  /** Where somebody was found to have gone back or forward to. */
  const cameTo: string[] = [];
  const past = {
    get state() { return entries[at].state; },
    pushState(state: unknown, _: string, url?: string | null) { entries.splice(at + 1); entries.push({ url: url ?? entries[at].url, state }); at++; },
    replaceState(state: unknown, _: string, url?: string | null) { entries[at] = { url: url ?? entries[at].url, state }; },
    go(by = 0) { tasks.push(() => { const to = at + by; if (to >= 0 && to < entries.length && by) { at = to; if (back.popped()) cameTo.push(entries[at].url); } }); },
  };
  const back = createBack({ past, address: () => entries[at].url, later: (fn, ms) => { if (!ms) tasks.push(fn); } });
  const flush = () => { while (tasks.length) tasks.shift()?.(); };
  const go = (to: string, replace = false) => back.go((url, o) => past[o?.replace ? 'replaceState' : 'pushState'](o?.state ?? null, '', url), to, { replace });
  /** Opens a window, and gives back the way to close it from inside. */
  const shut: (() => void)[] = [];
  const openWindow = (refuses = false) => {
    const close = back.opens(() => { if (!refuses) { close(); shut.splice(shut.indexOf(close), 1); } });
    shut.push(close);
  };
  const closeWindow = () => shut.pop()?.();
  return { back, past, go, openWindow, closeWindow, flush, press: (by = -1) => { past.go(by); flush(); }, /** Before the page has caught up with what was pressed just before. */ quick: (by = -1) => { past.go(by); tasks.unshift(tasks.pop()!); flush(); }, open: () => shut.length, address: () => entries[at].url, entries: () => entries.map((e) => e.url), at: () => at, cameTo };
}

describe('going back while a window is open', () => {
  it('closes the window and stays on the page', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush();
    b.press();
    expect([b.open(), b.address()]).toEqual([0, '/b']);
    b.press();
    expect(b.address()).toBe('/a');
  });
  it('closes only the top one of two', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush(); b.openWindow(); b.flush();
    b.press();
    expect([b.open(), b.address()]).toEqual([1, '/b']);
    b.press();
    expect([b.open(), b.address()]).toEqual([0, '/b']);
  });
  it('tells of another page, and not of a window that closes on the way', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush();
    b.press();
    expect(b.cameTo).toEqual([]);
    b.press(); b.press(1);
    expect(b.cameTo).toEqual(['/a', '/b']);
    b.press(1); // where the window was, which Farend goes back from by itself
    expect([b.cameTo, b.address(), b.at()]).toEqual([['/a', '/b', '/b'], '/b', 1]);
    b.openWindow(); b.flush(); b.closeWindow(); b.flush();
    expect(b.cameTo).toHaveLength(3);
  });
  it('asks again the next time when the window would rather stay', () => {
    const b = browser();
    b.go('/b'); b.openWindow(true); b.flush();
    b.press(); b.press(); b.press();
    expect([b.open(), b.address()]).toEqual([1, '/b']);
  });
  it('closes a window before the card under it, even one that came after', () => {
    const b = browser();
    const closed: string[] = [];
    const window = b.back.opens(() => { closed.push('window'); window(); }); b.flush();
    const card = b.back.opens(() => { closed.push('card'); card(); }, true); b.flush();
    b.press(); b.press();
    expect([closed, b.address(), b.at()]).toEqual([['window', 'card'], '/a', 0]);
  });
  it('closes only the last one when that opened a moment ago', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush(); b.openWindow(); b.flush(); b.openWindow();
    b.quick();
    expect([b.open(), b.address()]).toEqual([2, '/b']);
    b.press();
    expect([b.open(), b.address()]).toEqual([1, '/b']);
    b.openWindow(); b.quick();
    expect([b.open(), b.address()]).toEqual([1, '/b']);
    b.press(); b.press();
    expect([b.open(), b.address()]).toEqual([0, '/a']);
  });
  it('closes one that opened a moment ago along with the page under it', () => {
    const b = browser();
    b.openWindow(); b.flush(); b.press(); b.go('/b'); b.openWindow();
    b.quick();
    expect([b.open(), b.address(), b.at()]).toEqual([0, '/a', 0]);
  });
  it('closes nothing more when the top one was closed a moment ago', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.openWindow(); b.flush(); b.closeWindow();
    b.quick();
    expect([b.open(), b.address()]).toEqual([1, '/b']);
  });
  it('closes them all when somebody goes back several pages at once', () => {
    const b = browser();
    b.go('/b'); b.go('/c'); b.openWindow(); b.flush();
    b.press(-3);
    expect([b.open(), b.address()]).toEqual([0, '/a']);
    b.go('/b'); b.openWindow(); b.flush(); b.openWindow(); b.quick(-2);
    expect([b.open(), b.address()]).toEqual([0, '/a']);
  });
});

describe('closing a window some other way', () => {
  it('leaves nothing behind to go back through', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush(); b.closeWindow(); b.flush();
    b.press();
    expect(b.address()).toBe('/a');
  });
  it('stays put when somebody then goes forward', () => {
    const b = browser();
    b.openWindow(); b.flush(); b.closeWindow(); b.flush();
    b.press(1);
    expect([b.address(), b.at()]).toEqual(['/a', 0]);
  });
  it('makes no difference when another opens in its place', () => {
    const b = browser();
    b.go('/b'); b.openWindow(); b.flush(); b.closeWindow(); b.openWindow(); b.flush();
    expect(b.entries()).toEqual(['/a', '/b', '/b']);
    b.press();
    expect([b.open(), b.address()]).toEqual([0, '/b']);
  });
});

describe('moving to another page', () => {
  it('leaves no second place behind for a link to where somebody is already', () => {
    const b = browser();
    b.go('/b'); b.go('/b'); b.go('/b');
    expect([b.address(), b.at()]).toEqual(['/b', 1]);
    b.press();
    expect(b.address()).toBe('/a');
    // From inside a window too, which has a place of its own with the address of the page under it.
    b.go('/b'); b.openWindow(); b.flush(); b.closeWindow(); b.go('/b'); b.flush();
    expect([b.address(), b.at()]).toEqual(['/b', 1]);
    b.press();
    expect(b.address()).toBe('/a');
  });
  it('still marks the place when that is what is asked for', () => {
    const b = browser();
    b.go('/b');
    b.back.go((url, o) => b.past[o?.replace ? 'replaceState' : 'pushState'](o?.state ?? null, '', url), '/b', { replace: true, state: { from: 'device.core' } });
    expect([b.at(), b.past.state]).toEqual([1, { from: 'device.core' }]);
  });
  it('from inside a window leaves only the pages to go back through', () => {
    const b = browser();
    b.openWindow(); b.flush(); b.closeWindow(); b.go('/found'); b.flush();
    expect(b.entries()).toEqual(['/a', '/found']);
  });
  it('waits while the browser is still on its way back from a window', () => {
    const b = browser();
    b.openWindow(); b.flush(); b.closeWindow();
    b.back.settle(); // the browser has been asked, and hasn't got there
    b.go('/found');
    expect(b.address()).toBe('/a');
    b.flush();
    expect(b.entries()).toEqual(['/a', '/found']);
  });
  it('changes the address of the page under the window, when it is only the address that changes', () => {
    const b = browser('/list?at=old');
    b.openWindow(); b.flush(); b.go('/list?at=new', true);
    expect(b.address()).toBe('/list?at=new');
    b.closeWindow(); b.flush();
    expect([b.address(), b.at()]).toEqual(['/list?at=new', 0]);
  });
  it('does so when it was the Back button that closed the window too', () => {
    const b = browser('/list?at=old');
    b.openWindow(); b.flush(); b.go('/list?at=new', true); b.press();
    expect([b.address(), b.at(), b.open()]).toEqual(['/list?at=new', 0, 0]);
  });
  it('keeps an address to itself when somebody goes back past that page', () => {
    const b = browser('/first');
    b.go('/list?at=old'); b.openWindow(); b.flush(); b.go('/list?at=new', true); b.press(-2);
    expect(b.address()).toBe('/first');
  });
});

it('starts afresh when the page was loaded again with a window open', () => {
  const b = browser();
  b.past.pushState({ window: 1 }, '');
  const again = createBack({ past: b.past, address: b.address, later: () => {} });
  expect([b.past.state, again.opens(() => {}) instanceof Function]).toEqual([null, true]);
});

it('is never noticed, whatever people do in whatever order', () => {
  let seed = 7;
  const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let story = 0; story < 3000; story++) {
    const b = browser('/0');
    const pages = ['/0']; // what somebody would expect to go back through
    const told: string[] = [];
    const steps = 4 + roll(14);
    for (let i = 1; i <= steps; i++) {
      const what = ['open', 'open', 'close', 'push', 'close and push', 'replace', 'close and replace', 'back', 'back', 'open and back at once'][roll(10)];
      told.push(what);
      if (what === 'open') b.openWindow();
      if (what === 'close') b.closeWindow();
      if (what === 'close and push') { while (b.open()) b.closeWindow(); b.go(`/${i}`); pages.push(`/${i}`); }
      if (what === 'push' && !b.open()) { b.go(`/${i}`); pages.push(`/${i}`); }
      if (what === 'replace') { b.go(`${pages.at(-1)}'`, true); pages.push(`${pages.pop()}'`); }
      if (what === 'close and replace') { b.closeWindow(); b.go(`${pages.at(-1)}"`, true); pages.push(`${pages.pop()}"`); }
      if (what === 'back') {
        b.flush();
        const [was, heard] = [b.open(), b.cameTo.length];
        if (!was && pages.length < 2) continue;
        b.press();
        if (was) expect(b.open(), told.join(', ')).toBe(was - 1); else pages.pop();
        expect(b.cameTo.slice(heard), told.join(', ')).toEqual(was ? [] : [pages.at(-1)]);
      }
      if (what === 'open and back at once') {
        b.flush();
        const was = b.open();
        if (!was && pages.length < 2) continue;
        b.openWindow(); b.quick();
        expect(b.open(), told.join(', ')).toBe(was);
        if (!was) pages.pop(); // there was no place for the window yet, so it was the page that somebody went back from
      }
      if (roll(3)) b.flush();
    }
    b.flush();
    expect(b.address(), told.join(', ')).toBe(pages.at(-1));
    while (b.open()) b.press();
    for (let left = pages.length - 1; left > 0; left--) {
      b.press();
      expect([b.address(), b.cameTo.at(-1)], `${told.join(', ')}, then back`).toEqual([pages[left - 1], pages[left - 1]]);
    }
  }
});
