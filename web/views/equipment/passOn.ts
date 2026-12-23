/** A button that switches itself off when it is pressed drops the keyboard on the floor. This hands it to something nearby. */
export function passOn(pressed: HTMLElement, find: () => HTMLElement | null | undefined): void {
  requestAnimationFrame(() => {
    const on = document.activeElement;
    if (pressed.matches(':disabled') && (on === pressed || on === document.body)) find()?.focus();
  });
}
