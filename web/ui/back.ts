// Going back while a window is open closes the window and leaves the page alone, as an Android phone does by itself. The same goes for a card
// that covers the page on a phone. For that, each of them has a place of its own in the browser's history, with the address of the page under it.
// Nothing else has to know about those places: moving to another page with `go` works as if they weren't there.
type Past = Pick<History, 'state' | 'pushState' | 'replaceState' | 'go'>;
type Move = (to: string, o?: { replace?: boolean; state?: unknown }) => void;
type Means = { past: Past; address: () => string; /** An address as `address` would write it. */ full?: (to: string) => string; later: (fn: () => void, ms?: number) => void };

/** Longer than any browser takes to go back one step. */
const PATIENCE = 1000;

export function createBack({ past, address, full = (to) => to, later }: Means) {
  /** How to close what is open, the top one last. Cards are always under windows. */
  let open: { close: () => void; isCard: boolean }[] = [];
  /** Between asking the browser to go back and hearing that it has. Anything that moves to another page waits for that. */
  let isReturning = false;
  let waiting: (() => void)[] = [];
  /** The address of the page under the windows, and what it has become while they were open. */
  let under = '';
  let moved: ((n: number) => void) | null = null;
  const places = (): number => (past.state as { window?: number } | null)?.window ?? 0;
  if (places()) past.replaceState(null, ''); // the page was loaded again, and its windows are gone
  /** How many places there were before the browser moved. Something that opened a moment ago may not have its own yet. */
  let had = 0;
  /** Somebody has left the page, and may still have places of windows to get past that are gone by now. */
  let hasLeft = false;

  const arrive = (): void => {
    isReturning = false;
    const n = places();
    if (n || address() === under) moved?.(n);
    if (!n) moved = null;
    for (const move of waiting.splice(0)) move();
    had = places();
  };
  const goBack = (by: number): void => {
    isReturning = true;
    past.go(-by);
    later(() => { if (isReturning) arrive(); }, PATIENCE);
  };
  /** Makes the browser's history match what is open. */
  const settle = (): void => {
    if (isReturning) return;
    const n = places();
    if (open.length > n) {
      if (!n) under = address();
      // A browser that has had enough of this just goes back in its own way.
      try { for (let i = n + 1; i <= open.length; i++) past.pushState({ window: i }, ''); } catch { /* nothing else depends on it */ }
      had = places();
    } else if (open.length < n) goBack(n - open.length);
  };
  return {
    settle,
    /** Something has opened. `close` is called when somebody goes back. Gives back what to call once it has closed, however that came about. */
    opens(close: () => void, isCard = false): () => void {
      const it = { close, isCard };
      open = [...open, it].sort((a, b) => Number(b.isCard) - Number(a.isCard));
      later(settle); // by then, one that opens in place of another counts as the same
      return () => { open = open.filter((x) => x !== it); later(settle); };
    },
    /** The browser has gone back, or forward. Gives back whether somebody has arrived at a page or card that way, and not only closed a window. */
    popped(): boolean {
      const wasAsked = isReturning;
      const n = places();
      const isElsewhere = !had || (!n && address() !== under);
      const gone = open.slice(isElsewhere ? 0 : Math.max(n, open.length - (had - n)));
      hasLeft ||= isElsewhere;
      arrive();
      if (!wasAsked) for (const { close } of gone.reverse()) close();
      later(settle);
      const isThere = hasLeft && !n;
      if (isThere) hasLeft = false;
      return isThere;
    },
    /** Moves to another page. `move` is what does it. */
    go(move: Move, to: string, o: { replace?: boolean; state?: unknown } = {}): void {
      // A link to where somebody is already leaves no second place behind, as in any browser. A window's place has the same address as the page under it.
      if (!o.replace && o.state == null && full(to) === address()) return;
      const n = isReturning ? 0 : places();
      if (isReturning || (moved && !o.replace)) waiting = [...waiting, () => move(to, o)];
      if (isReturning) return;
      if (!n) move(to, o);
      else if (o.replace) { moved = (places) => move(to, places ? { replace: true, state: { window: places } } : o); moved(n); }
      else if (moved) goBack(n); // the page under the windows gets its new address first
      else move(to, { ...o, replace: true }); // it takes the window's place
      had = places();
    },
  };
}

/** The one for this page. In a frame on somebody else's page there is none, because going back there is that page's business. */
const back = typeof window !== 'undefined' && self === top
  ? createBack({ past: history, address: () => location.href, full: (to) => new URL(__DEMO_ONLY__ ? `#${to}` : to, location.href).href, later: (fn, ms) => { setTimeout(fn, ms); } })
  : null;
/** Whether going back in this browser is about this page. */
export const hasPast = back !== null;
const returns = new Set<() => void>();
/** Calls `fn` when somebody has gone back or forward to a page or card, before the router hears of it and draws what is there. */
export const onReturn = (fn: () => void): (() => void) => { returns.add(fn); return () => { returns.delete(fn); }; };
// Browsers don't agree on who hears of this first. Whoever listened first always does, and this runs before anything is drawn.
if (typeof window !== 'undefined') addEventListener('popstate', () => { if (back?.popped() ?? true) for (const fn of returns) fn(); }, { capture: true });

/** Tells that a window or a card has opened over the page, and how to close it when somebody goes back. Call what it gives back once that has closed. */
export const opensOver = (close: () => void, what: 'window' | 'card' = 'window'): (() => void) => back?.opens(close, what === 'card') ?? (() => {});
/** For the router's `aroundNav`. */
export const moveOn = (move: Move, to: string, o?: { replace?: boolean; state?: unknown }): void => { if (back) back.go(move, to, o); else move(to, o); };
