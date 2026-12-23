// Good things to start your own equipment from.
import { makeTemplate } from '../../../shared/make.ts';
import type { Template } from '../../../shared/schema.ts';

/** Not in the library, because nobody owns one. It is only ever a place to begin. */
export const EMPTY_CASE: Template = makeTemplate({ id: 'empty-case', maker: '', model: 'Empty case', kind: 'other', finish: 'graphite' });

/** In the order they are shown: full-width gear three to a row, with the two small ones sharing a place. */
const STARTS: { id: string; name: string; about: string }[] = [
  { id: 'gen-switch-8', name: 'Small switch', about: '8 ports, sits on a shelf' },
  { id: 'gen-other', name: 'Small box', about: 'Anything with a port or two' },
  { id: 'gen-switch-24', name: '24-port switch', about: 'Bolts into a rack' },
  { id: 'gen-switch-48', name: '48-port switch', about: 'Bolts into a rack' },
  { id: 'gen-panel-24', name: 'Patch panel', about: '24 jacks in one row' },
  { id: 'gen-server-1u', name: 'Server', about: 'Seen from the back, where its ports are' },
  { id: EMPTY_CASE.id, name: 'Empty case', about: 'No ports yet, so you can put it together yourself' },
];

export const startsIn = (types: Template[]): { t: Template; name: string; about: string }[] => STARTS.flatMap(({ id, name, about }) => { const t = startAt(types, id); return t ? [{ t, name, about }] : []; });
/** What an address asks to start from: any type at all, or the empty case. */
export const startAt = (types: Template[], id: string): Template | undefined => (id === EMPTY_CASE.id ? EMPTY_CASE : types.find((t) => t.id === id));
