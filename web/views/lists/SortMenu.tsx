// Blocks have no headings to click, so on a phone the order is chosen from here.
import { ArrowDownUp } from 'lucide-react';
import { IconButton, Menu, MenuItem, MenuRule, MenuTitle } from '../../ui/index.ts';
import type { Sort } from './lists.ts';
import type { Col } from './ListTable.tsx';

/** `sort` is null while the best match comes first, which is only on offer when `onBest` is given. */
export function SortMenu<T>({ cols, sort, onSort, onBest }: { cols: Col<T>[]; sort: Sort | null; onSort: (s: Sort) => void; onBest: (() => void) | null }) {
  return (
    <Menu label="Sort by" align="end" button={<IconButton size="small" icon={<ArrowDownUp size={16} />} label="Sort by" />}>
      <MenuTitle>Sort by</MenuTitle>
      {onBest && <MenuItem checked={!sort} onSelect={onBest}>Best match</MenuItem>}
      {cols.map((c) => <MenuItem key={c.key} checked={sort?.key === c.key} onSelect={() => onSort({ key: c.key })}>{c.title}</MenuItem>)}
      <MenuRule />
      <MenuItem disabled={!sort} onSelect={() => { if (sort) onSort({ key: sort.key, down: !sort.down }); }}>The other way round</MenuItem>
    </Menu>
  );
}
