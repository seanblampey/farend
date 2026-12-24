// Every cable at a site: what is on each end, how fast it is going, and which ones nobody has labelled or finished tracing.
import { Cable, ChevronDown, CircleCheck, Ellipsis, FileDown, FileUp, ListChecks, Palette, Printer, Trash2 } from 'lucide-react';
import { useDeferredValue, useLayoutEffect, useMemo } from 'react';
import { Link, useSearch } from 'wouter';
import { cablesToCsv } from '../../../shared/csv.ts';
import { endKey, lookup } from '../../../shared/lookup.ts';
import type { CableKind } from '../../../shared/schema.ts';
import { CABLE_KINDS, JACKETS, count, fileName, jacketName } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { useWide } from '../../app/wide.ts';
import { Button, CableIcon, Empty, IconButton, Menu, MenuItem, MenuRule, Page, Swatch, saveFile, useTitle } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { WithPanel } from '../inspect/Inspector.tsx';
import { cableBlock, cableCols, cableName } from './cable-cells.tsx';
import { CABLE_TODO, EVERY_CABLE, UNSAID, cableRows, colourCables, confirmCables, matchCables, removeCables, retypeCables, siftCables, type CableFilter, type CableRow } from './cables.ts';
import { Finding, NothingFits, Pick } from './Finding.tsx';
import s from './list.module.css';
import { sortBy } from './lists.ts';
import { ListTable } from './ListTable.tsx';
import { noCables } from './nothing.ts';
import { Paper, printPage } from './Paper.tsx';
import { Picked, useBulk } from './Picked.tsx';
import { SortMenu } from './SortMenu.tsx';
import { wantIn } from './todo.ts';
import { useListing } from './useListing.ts';
import { markFor } from './Why.tsx';

const byLabel = (r: CableRow): string => r.c.label;

export const CablesPage = () => <WithPanel section="cables"><Cables /></WithPanel>;

function Cables() {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const open = useSite(({ site: at, selected: t }) => (t?.type === 'cable' ? t.id : t?.type === 'port' ? lookup(at).cableAt.get(endKey(t.deviceId, t.portId))?.id ?? null : null));
  const canEdit = useCanEdit();
  const wide = useWide();
  const l = useListing({ key: `${site.id}/cables`, every: EVERY_CABLE, first: { key: 'label' }, target: (id) => ({ type: 'cable', id }), open });
  const { f, order, picked } = l;
  const bulk = useBulk(l.pickNone);
  useTitle(`Cables, ${site.name}`);
  const show = (todo: CableFilter['todo'], rest: Partial<CableFilter> = {}) => { l.set({ ...rest, todo }); l.keepSort({ key: todo === 'any' ? 'why' : 'label' }); };
  // The note on how things are links to '?todo=confirm'.
  const asked = wantIn(useSearch(), CABLE_TODO);
  useLayoutEffect(() => { if (asked) show(asked, EVERY_CABLE); }, [asked]); // only when the address asks, not each time the list changes

  const all = useMemo(() => cableRows(site, live), [site, live]);
  const q = useDeferredValue(f.q);
  const found = useMemo(() => matchCables(site, live, q), [site, live, q]);
  const { rows: left, colours, kinds, todo } = useMemo(() => siftCables(all, f, found), [all, f, found]);
  const cols = useMemo(() => cableCols(f.todo), [f.todo]);
  const block = useMemo(() => cableBlock(f.todo), [f.todo]);
  const rows = useMemo(() => {
    const by = order && (cols.find((c) => c.key === order.key) ?? cols[0]);
    return by ? sortBy(sortBy(left, byLabel), by.sort ?? by.text, order.down) : left;
  }, [left, cols, order]);
  l.rows.current = rows;

  const chosen = picked.size ? rows.filter((r) => picked.has(r.id)) : [];
  const showing = rows.length === all.length ? count(all.length, 'cable') : `${rows.length.toLocaleString('en-AU')} of ${count(all.length, 'cable')}`;
  const less = rows.length < all.length || !!f.q || !!f.colour || !!f.kind || !!f.todo;
  const save = () => saveFile(fileName(site.name, '-cables.csv'), cablesToCsv({ ...site, cables: rows.map((r) => r.c) }), 'text/csv');

  return (
    <Page title="Cables" intro={wide && <Going rows={all} />} actions={(
      <>
        <Menu label="More to do with this list" align="end" button={<IconButton look="line" icon={<Ellipsis size={19} />} label="More to do" />}>
          {canEdit && l.stacked && rows.length > 0 && <MenuItem icon={<ListChecks size={17} />} onSelect={() => l.setChoosing(true)}>Choose several</MenuItem>}
          {canEdit && <MenuItem icon={<FileUp size={17} />} onSelect={() => openEditor({ type: 'import' })}>Bring in a spreadsheet</MenuItem>}
          <MenuItem icon={<FileDown size={17} />} disabled={!rows.length} onSelect={save}>{rows.length < all.length && rows.length ? `Save these ${rows.length.toLocaleString('en-AU')} as a spreadsheet` : 'Save as a spreadsheet'}</MenuItem>
          <MenuItem icon={<Printer size={17} />} disabled={!rows.length} onSelect={printPage}>Print this list</MenuItem>
        </Menu>
        {canEdit && <Button look="main" icon={<Cable size={17} />} onClick={() => openEditor({ type: 'cable-new' })}><span>Connect<span className={s.rest}> a cable</span></span></Button>}
      </>
    )}>
      {!wide && <div className={s.intro}><Going rows={all} /></div>}
      {!all.length ? (
        <Empty title="No cables written down yet" actions={canEdit && <Button onClick={() => openEditor({ type: 'import' })}>Bring in a spreadsheet</Button>}>
          Every lead at {site.name} will be listed here, with its label and what is on each end. {canEdit ? 'Connect the first one, bring in a list you already have, or let Farend work them out by asking the switches.' : 'Someone who can edit this site has to add them.'}
        </Empty>
      ) : (
        <div className={s.whole} data-open={open !== null || undefined}>
          <Finding ref={l.search} label="Find a cable" hint="Label, port or device" q={f.q} onReady={l.onReady} onType={(text) => l.set({ q: text })} onInto={l.onInto} showing={showing} onAll={less && rows.length > 0 ? l.clear : null}
            end={l.stacked && <SortMenu cols={cols} sort={order} onSort={l.onSort} onBest={l.onBest} />}>
            <Pick name="Colour" any="Every colour" options={colours.map((c) => ({ ...c, icon: <Swatch color={c.value === UNSAID ? null : c.value} /> }))} value={f.colour} onChange={(colour) => l.set({ colour })} />
            <Pick name="Type" any="Every type" options={kinds} value={f.kind} onChange={(kind) => l.set({ kind })} />
            <Pick name="To do" count={todo[0]?.count ?? 0} any="Every cable" options={todo.map((o) => ({ ...o, icon: markFor(o.value) }))} value={f.todo} onChange={show} />
          </Finding>
          {rows.length > 0
            ? <ListTable ref={l.list} label="Cables" rows={rows} cols={cols} nameOf={cableName} block={block} open={open} onOpen={l.onOpen} picked={picked} onPick={canEdit ? l.pick : undefined} choosing={l.choosing} sort={order} onSort={l.onSort} onTop={l.onTop} onStacked={l.setStacked} />
            : <NothingFits say={noCables(f, found?.size ?? 0)} onAll={l.clear} onLoosen={() => l.set({ ...EVERY_CABLE, q: f.q })} />}
          {canEdit && (chosen.length > 0 || (l.choosing && l.stacked)) && (
            <Picked many={chosen.length} total={rows.length} one="cable" onAll={() => l.pick(new Set(rows.map((r) => r.id)))} onNone={l.pickNone}>
              <Button size="small" icon={<CircleCheck size={16} />} disabled={!chosen.length} onClick={() => bulk(confirmCables(chosen), 'They were all confirmed already')}>Confirm</Button>
              <Menu label="Change the colour" button={<Button size="small" icon={<Palette size={16} />} disabled={!chosen.length}>Colour<ChevronDown size={14} aria-hidden="true" /></Button>}>
                {JACKETS.map((j) => <MenuItem key={j.hex} icon={<Swatch color={j.hex} />} onSelect={() => bulk(colourCables(chosen, j.hex), `They are all ${j.name.toLowerCase()} already`)}>{j.name}</MenuItem>)}
                <MenuItem icon={<Swatch color={null} />} onSelect={() => bulk(colourCables(chosen, null), 'None of them has a colour written down')}>{jacketName(null)}</MenuItem>
              </Menu>
              <Menu label="Change the type" button={<Button size="small" icon={<CableIcon size={16} />} disabled={!chosen.length}>Type<ChevronDown size={14} aria-hidden="true" /></Button>}>
                {(Object.keys(CABLE_KINDS) as CableKind[]).map((k) => <MenuItem key={k} onSelect={() => bulk(retypeCables(chosen, k), k === 'unknown' ? 'None of them has a type written down' : 'They are all that type already')}>{CABLE_KINDS[k]}</MenuItem>)}
              </Menu>
              <Button size="small" look="danger" icon={<Trash2 size={16} />} disabled={!chosen.length} onClick={() => bulk(removeCables(chosen), '')}>Remove</Button>
            </Picked>
          )}
          <Paper title={`Cables at ${site.name}`} about={showing} rows={rows} cols={cols} />
        </div>
      )}
    </Page>
  );
}

/** Only a switch knows how fast a cable is going, so this says whether any have been asked. */
function Going({ rows }: { rows: CableRow[] }) {
  const id = useSite((x) => x.site.id);
  const live = useSite((x) => x.live);
  const canEdit = useCanEdit();
  const now = useNow();
  if (!rows.length) return null;
  if (!live.lastScan || !live.switches.length) return canEdit ? <>These are the speeds written down. <Link to={siteLink(id, 'network', null, 'ask-logins')}>Ask the switches</Link> for the real ones.</> : <>These are the speeds written down, because no switch has been asked yet.</>;
  const [linked, slow] = [rows.filter((r) => r.now?.light === 'good' || r.now?.light === 'slow').length, rows.filter((r) => r.now?.light === 'slow').length];
  return <>{count(linked, 'cable')} linked{slow > 0 && `, ${slow} slower than ${slow === 1 ? 'it' : 'they'} should be`}. Last scanned {ago(live.lastScan.finishedAt, now)}.</>;
}
