// Tells a picture when it is on screen, or about to be. Hundreds of faces share one watcher, and only a screenful is ever drawn.
import { useEffect, useRef, useState, type RefObject } from 'react';

const told = new Map<Element, (near: boolean) => void>();
let watcher: IntersectionObserver | undefined;
const watching = (): IntersectionObserver => (watcher ??= new IntersectionObserver((entries) => { for (const e of entries) told.get(e.target)?.(e.isIntersecting); }, { rootMargin: '500px 0px' }));

export function useNear<T extends Element>(): [ref: RefObject<T | null>, near: boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    told.set(el, setNear);
    watching().observe(el);
    return () => { told.delete(el); watching().unobserve(el); };
  }, []);
  return [ref, near];
}
