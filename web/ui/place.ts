/** Puts a floating element beside another, flipping and sliding so it always stays on screen. */
export function placeNear(el: HTMLElement, anchor: Element | { x: number; y: number }, side: 'above' | 'below', gap = 6, align: 'start' | 'middle' | 'end' = 'middle'): void {
  const a = anchor instanceof Element ? anchor.getBoundingClientRect() : new DOMRect(anchor.x, anchor.y, 0, 0);
  const { offsetWidth: w, offsetHeight: h } = el;
  const above = a.top - gap - h;
  const below = a.bottom + gap;
  const wantAbove = side === 'above' ? above >= 8 || below + h > innerHeight - 8 : below + h > innerHeight - 8 && above >= 8;
  const x = align === 'start' ? a.left : align === 'end' ? a.right - w : a.left + a.width / 2 - w / 2;
  el.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px`;
  el.style.top = `${Math.round(Math.max(8, Math.min(wantAbove ? above : below, innerHeight - h - 8)))}px`;
}
