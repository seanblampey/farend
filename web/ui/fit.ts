import { useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react';

/** Things in one row share a middle, whatever their heights. What has a row of its own, or opens over the page, isn't part of it. */
const broken = (row: HTMLElement): boolean => {
  const middles = [...row.children].flatMap((x) => (x instanceof HTMLElement && x.offsetWidth && !x.matches('[popover], [data-own-row]') ? [x.offsetTop + x.offsetHeight / 2] : []));
  return Math.max(...middles) - Math.min(...middles) > 6;
};

/**
 * For a bar of buttons that has to stay on one line: how much it goes without, from `least` up to `most`. The bar says what goes
 * first, and nothing may lose its name on the way. It is measured, so bigger letters and longer words count, not only the width of
 * the page. The box around the bar has to be as wide as the bar may get. It starts again when that changes, or `about` does.
 */
export function useFit(most: number, least = 0, about = ''): [row: RefObject<HTMLDivElement | null>, less: number] {
  const row = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [letters, changed] = useReducer((n: number) => n + 1, 0);
  const key = `${room} ${letters} ${least} ${about}`;
  const [known, setKnown] = useState({ key, less: least });
  const less = known.key === key ? known.less : least;
  useLayoutEffect(() => { if (less < most && row.current && broken(row.current)) setKnown({ key, less: less + 1 }); });
  useEffect(() => {
    const box = row.current?.parentElement;
    if (!box) return;
    const sized = new ResizeObserver(() => setRoom(box.clientWidth));
    sized.observe(box);
    document.fonts.addEventListener('loadingdone', changed);
    return () => { sized.disconnect(); document.fonts.removeEventListener('loadingdone', changed); };
  }, []);
  return [row, less];
}
