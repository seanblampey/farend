// The website comes in parts, and each is fetched when it is first needed. One can be missing because Farend was updated after the page was
// opened, or because Farend can't be reached just now. So the likely ones are fetched before anyone needs them, and when one is missing all
// the same, the page is opened afresh as soon as Farend answers.
type Load = () => Promise<unknown>;
const asked = new Set<Load>();

/** Safari has no way to say when it has nothing to do, so there it is simply a little later. */
const whenIdle = (go: () => void): void => { if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 5000 }); else setTimeout(go, 800); };

/** Fetches parts one after the other, while the page has nothing else to do. Once one can't be had, the rest are left for when they are needed. */
export async function fetchAhead(parts: Load[]): Promise<void> {
  for (const load of parts) {
    if (asked.has(load)) continue;
    asked.add(load);
    await new Promise<void>(whenIdle);
    try { await load(); } catch { return; }
  }
}

/** Whether something broke only because a part of the website couldn't be fetched. Every browser has its own words for it, and there are others again for a stylesheet. */
export const isMissingPart = (e: Error): boolean => /dynamically imported module|importing a module script failed|unable to preload css/i.test(e.message);

const KEPT = 'farend-reloaded';
const JUST_NOW = 60_000;
/** False when that was tried just now, so that a part that is gone for good can't send the page round and round. Without storage there is no telling, so then it is up to the person. */
export function mayOpenAfresh(now = Date.now()): boolean {
  try {
    if (now - Number(sessionStorage.getItem(KEPT)) < JUST_NOW) return false;
    sessionStorage.setItem(KEPT, String(now));
    return true;
  } catch { return false; }
}

const AGAIN = 3000;
/** Asks whether Farend is there until it is. `onAway` hears about it when it isn't at first. */
export function waitForFarend(isThere: () => Promise<boolean>, { onAway, onBack }: { onAway: () => void; onBack: () => void }): { /** Asks at once, instead of in a moment. */ hurry: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isAsking = false;
  let isOver = false;
  const ask = async (): Promise<void> => {
    if (isAsking || isOver) return;
    isAsking = true;
    clearTimeout(timer);
    const there = await isThere().catch(() => false);
    isAsking = false;
    if (isOver) return;
    if (there) { isOver = true; onBack(); return; }
    onAway();
    timer = setTimeout(() => void ask(), AGAIN);
  };
  void ask();
  return { hurry: () => void ask(), stop: () => { isOver = true; clearTimeout(timer); } };
}
