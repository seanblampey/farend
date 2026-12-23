// Puts the map on paper, from the button here or from the browser's own Print.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { By } from '../Controls.tsx';
import type { Scene } from '../drawing/Drawing.tsx';
import { planMap } from '../plan/plan.ts';
import { Sheets } from './Sheets.tsx';

// A style sheet made in code is the one way to turn the paper on its side that Farend's own security rules allow. It does not say which
// paper, so A4 or A3 can be chosen in the print window.
const onItsSide = typeof CSSStyleSheet === 'undefined' ? null : new CSSStyleSheet();
onItsSide?.replaceSync('@page { size: landscape; margin: 0; }');
const turn = (on: boolean): void => {
  const others = document.adoptedStyleSheets.filter((x) => x !== onItsSide);
  document.adoptedStyleSheets = on && onItsSide ? [...others, onItsSide] : others;
};

/** Has to be rendered somewhere on the page. It can't be seen until it is on paper. With no `scene` the browser prints the page as it is. */
export function usePrintout(scene: Scene | null, by: By, wide: boolean): ReactNode {
  const [sheets, setSheets] = useState<{ scene: Scene; by: By; at: Date } | null>(null);
  const latest = useRef({ scene, by, wide });
  latest.current = { scene, by, wide };
  useEffect(() => {
    const clear = (): void => { removeEventListener('pointerdown', clear, true); removeEventListener('keydown', clear, true); turn(false); setSheets(null); };
    const before = (): void => {
      const { scene, by, wide } = latest.current;
      if (!scene) return;
      // Paper lies on its side even when the screen is a phone held upright.
      const flat = wide ? scene : { ...scene, plan: planMap(scene.site, { by, shape: 'wide' }) };
      turn(true);
      flushSync(() => setSheets({ scene: flat, by, at: new Date() }));
    };
    // Phones carry on preparing the pages after they say printing is over, so they stay until the page is touched again.
    const after = (): void => { addEventListener('pointerdown', clear, true); addEventListener('keydown', clear, true); };
    addEventListener('beforeprint', before);
    addEventListener('afterprint', after);
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', after); clear(); };
  }, []);
  return sheets && createPortal(<Sheets {...sheets} />, document.body);
}
