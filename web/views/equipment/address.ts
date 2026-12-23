// Everything chosen on this page lives in its address, so going back, reloading and sending someone a link all work.
import { DeviceKind } from '../../../shared/schema.ts';

export type Browse = { find: string; kind: DeviceKind | ''; /** 'mine', 'any' or a maker's name. '' for all of them. */ maker: string; as: 'wall' | 'list'; /** What the list is sorted by, with a '-' in front for biggest first: '-poe'. '' for the order things come in. */ by: string };
export type At =
  | { at: 'wall' }
  | { at: 'see'; id: string }
  /** Choosing what to start from. */
  | { at: 'start' }
  | { at: 'make'; from: string }
  | { at: 'change'; id: string };

export const EVERYTHING: Browse = { find: '', kind: '', maker: '', as: 'wall', by: '' };
/** The columns of the list that can sort it. */
export const COLUMNS = ['name', 'maker', 'kind', 'ports', 'poe', 'slots', 'fastest', 'height', 'depth'] as const;
/** The orders worth offering by name, where there is no room for headings to press. */
export const ORDERS: { by: string; words: string }[] = [
  { by: 'name', words: 'By name' }, { by: '-ports', words: 'Most ports first' }, { by: '-poe', words: 'Most PoE first' }, { by: '-slots', words: 'Most SFP first' },
  { by: '-fastest', words: 'Fastest first' }, { by: 'height', words: 'Lowest first' }, { by: 'depth', words: 'Shallowest first' },
];

export function readAddress(search: string): { browse: Browse; at: At } {
  const q = new URLSearchParams(search);
  const text = (key: string): string => (q.get(key) ?? '').slice(0, 120);
  const kind = DeviceKind.safeParse(text('kind'));
  const browse: Browse = { find: text('find'), kind: kind.success ? kind.data : '', maker: text('maker'), as: q.get('as') === 'list' ? 'list' : 'wall', by: COLUMNS.some((c) => c === text('by').replace(/^-/, '')) ? text('by') : '' };
  const at: At = text('type') ? { at: 'see', id: text('type') }
    : text('change') ? { at: 'change', id: text('change') }
      : q.has('make') ? (text('make') ? { at: 'make', from: text('make') } : { at: 'start' })
        : { at: 'wall' };
  return { browse, at };
}

export function writeAddress(browse: Browse, at: At = { at: 'wall' }): string {
  const q = new URLSearchParams();
  if (browse.find.trim()) q.set('find', browse.find.trim());
  if (browse.kind) q.set('kind', browse.kind);
  if (browse.maker) q.set('maker', browse.maker);
  if (browse.as === 'list') q.set('as', 'list');
  if (browse.by) q.set('by', browse.by);
  if (at.at === 'see') q.set('type', at.id); // not 'see', which the Shell takes to be a part of the page to scroll to
  if (at.at === 'start') q.set('make', '');
  if (at.at === 'make') q.set('make', at.from);
  if (at.at === 'change') q.set('change', at.id);
  const text = q.toString();
  return text ? `/equipment?${text}` : '/equipment';
}
