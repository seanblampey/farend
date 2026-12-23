/** What to say when an end can't be used any more. The ends are checked again each time the site changes. */
export const troubleWords = (t: 'gone' | 'taken' | null): string => (t === 'taken' ? 'This port already has a cable in it. Choose another.' : t === 'gone' ? 'This has been removed since. Choose another.' : '');
