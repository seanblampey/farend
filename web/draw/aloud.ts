/** What a screen reader makes of a drawing: its name, or nothing at all where the words beside it say the same. */
export const readAloud = (label: string) => (label ? { role: 'img', 'aria-label': label } as const : { 'aria-hidden': true } as const);
