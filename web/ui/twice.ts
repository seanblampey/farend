// People double-click buttons and links, because that is how files open. By the second press the first has often changed what is under
// the pointer: a window has opened there, a menu has gone, or another page has come. Whatever the second press lands on then wasn't meant,
// so it doesn't count. On the thing the first one landed on it does, for buttons such as + and −, unless that is a link, sends a form, would
// only shut the menu that has just opened there or fold away what has just come out, or stands for something else by now.
export type Press = { x: number; y: number; /** In milliseconds. */ t: number; touch: boolean };
/** The second press comes this soon after the first, and this close to it in pixels. */
const DOUBLE = { within: 500, mouse: 6, touch: 24 };
export const isSecond = (was: Press | null, now: Press): was is Press =>
  was !== null && now.t - was.t < DOUBLE.within && Math.hypot(now.x - was.x, now.y - was.y) <= (now.touch ? DOUBLE.touch : DOUBLE.mouse);

/** What can be pressed. Two presses on one of these are on the same thing, whichever of its words or pictures they hit. */
const THING = 'a, button, input, select, textarea, label, summary, canvas, [role], [tabindex]';
const ONCE = 'a, summary, button:is([type="submit"], [aria-haspopup], [aria-expanded])';
/** What a button is for right now, in its own words: "Hide it" is a different one from "Stop hiding it". */
const wordsOf = (e: Element | null): string | null => (e?.localName === 'button' ? e.getAttribute('aria-label') ?? e.textContent : null);
const HEARD = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];

/** Leaves out every second press that wasn't meant. `page` hears of each press before anything on it does. */
export function ignoreStrays(page: EventTarget): void {
  let last: (Press & { on: Element | null; words: string | null }) | null = null;
  let isStray = false;
  const hear = (e: Event): void => {
    if (e.type === 'pointerdown') {
      const { clientX: x, clientY: y, timeStamp: t, pointerType, target } = e as PointerEvent;
      const at = target && 'closest' in target ? (target as Element) : null;
      const on = at?.closest(THING) ?? at;
      const now = { x, y, t, touch: pointerType === 'touch', on, words: wordsOf(on) };
      isStray = isSecond(last, now) && (on !== last.on || now.words !== last.words || !!on?.matches(ONCE));
      last = isStray ? { ...now, on: last!.on, words: last!.words } : now;
    }
    // The Enter key and other programs press buttons too, without a pointer.
    if (!isStray || (e.type === 'click' && !(e as MouseEvent).detail)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  for (const type of HEARD) page.addEventListener(type, hear, { capture: true });
}
