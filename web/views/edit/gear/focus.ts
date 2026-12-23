// Where the keyboard goes when a window changes what it shows. Where it starts is up to the kit's Dialog and `startHere`.
import { canTypeAtOnce } from '../../../ui/index.ts';

/** For when the button that was pressed has gone: back to the box a window starts with, or with a finger to its heading, so no keyboard comes up. */
export function backTo(box: HTMLElement | null): void {
  (canTypeAtOnce() ? box : box?.closest('dialog')?.querySelector('h2'))?.focus({ preventScroll: true });
}

/** Two frames on, once whatever changed has been drawn. */
export const soon = (run: () => void): void => { requestAnimationFrame(() => requestAnimationFrame(run)); };

/**
 * Moves on to what a new step starts with: the box marked `data-arrive`, with its text selected so typing replaces it.
 * With a finger it goes to the heading marked `data-arrive-touch` instead, so a screen reader still says what changed.
 * Whatever is marked `data-from-top` is scrolled back there.
 */
export function arrive(within: () => HTMLElement | null | undefined): void {
  soon(() => {
    const box = within();
    const marked = [...(box?.querySelectorAll<HTMLElement>(canTypeAtOnce() ? '[data-arrive]' : '[data-arrive-touch]') ?? [])].find((x) => x.offsetParent !== null);
    const next = marked ?? box?.closest('dialog')?.querySelector('h2');
    next?.focus({ preventScroll: true });
    if (next instanceof HTMLInputElement) next.select();
    for (const x of box?.querySelectorAll('[data-from-top]') ?? []) x.scrollTop = 0;
  });
}

/** Goes to the first thing that needs fixing, with the reason in view as well. */
export function focusSlip(within: () => HTMLElement | null | undefined): void {
  soon(() => {
    const box = within();
    const field = box?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const about = field?.getAttribute('aria-describedby')?.split(' ').map((id) => document.getElementById(id));
    field?.focus();
    (field ? about?.at(-1) : box?.querySelector('[role="alert"]'))?.scrollIntoView({ block: 'nearest' });
  });
}
