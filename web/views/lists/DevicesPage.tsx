// Every device at a site: made for finding one quickly, and for tidying up several at once.
import { Bell, BellOff, ChevronDown, CircleCheck, DoorOpen, Ellipsis, FileDown, FileUp, ListChecks, Move, Plus, Printer, Trash2 } from 'lucide-react';
import { useDeferredValue, useLayoutEffect, useMemo } from 'react';
import { Link, useSearch } from 'wouter';
import { devicesToCsv } from '../../../shared/csv.ts';
import { count, fileName } from '../../../shared/words.ts';
import { useCanEdit, useSite, useSuggestions } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { useWide } from '../../app/wide.ts';
import { Button, ButtonLink, DeviceIcon, Empty, IconButton, Menu, MenuItem, MenuRule, Page, RackIcon, saveFile, useTitle } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { WithPanel } from '../inspect/Inspector.tsx';
import { deviceBlock, deviceCols } from './device-cells.tsx';
import { DEVICE_TODO, EVERY_DEVICE, confirmDevices, deviceRows, matchDevices, moveDevices, rackDevices, removeDevices, siftDevices, watchDevices, type DeviceFilter, type DeviceRow } from './devices.ts';
import { Finding, NothingFits, Pick } from './Finding.tsx';
import s from './list.module.css';
import { byWords, sortBy } from './lists.ts';
import { ListTable } from './ListTable.tsx';
import { noDevices } from './nothing.ts';
import { Paper, printPage } from './Paper.tsx';
import { Picked, useBulk } from './Picked.tsx';
import { SortMenu } from './SortMenu.tsx';
import { wantIn } from './todo.ts';
import { useListing } from './useListing.ts';
import { markFor } from './Why.tsx';

const nameOf = (r: DeviceRow): string => r.d.name;

export const DevicesPage = () => <WithPanel section="devices"><Devices /></WithPanel>;

function Devices() {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const open = useSite(({ selected: t }) => (t?.type === 'device' ? t.id : t?.type === 'port' ? t.deviceId : null));
  const findings = useSuggestions();
  const canEdit = useCanEdit();
  const wide = useWide();
  const now = useNow();
  const scanned = live.lastScan !== null;
  const l = useListing({ key: `${site.id}/devices`, every: EVERY_DEVICE, first: { key: 'name' }, target: (id) => ({ type: 'device', id }), open });
  const { f, order, picked } = l;
  const bulk = useBulk(l.pickNone);
  useTitle(`Devices, ${site.name}`);
  const show = (todo: DeviceFilter['todo'], rest: Partial<DeviceFilter> = {}) => { l.set({ ...rest, todo }); l.keepSort({ key: todo === 'any' ? 'why' : 'name' }); };
  // The list of sites links to '?todo=quiet' when something here has gone quiet, and the note on how things are to '?todo=confirm'.
  const asked = wantIn(useSearch(), DEVICE_TODO);
  useLayoutEffect(() => { if (asked) show(asked, EVERY_DEVICE); }, [asked]); // only when the address asks, not each time the list changes

  const all = useMemo(() => deviceRows(site, live, findings), [site, live, findings]);
  const q = useDeferredValue(f.q);
  const found = useMemo(() => matchDevices(site, live, q), [site, live, q]);
  const { rows: left, kinds, rooms, todo } = useMemo(() => siftDevices(site, all, f, found), [site, all, f, found]);
  const cols = useMemo(() => deviceCols({ scanned, want: f.todo, now }), [scanned, f.todo, now]);
  const block = useMemo(() => deviceBlock({ scanned, want: f.todo, now }), [scanned, f.todo, now]);
  const rows = useMemo(() => {
    const by = order && (cols.find((c) => c.key === order.key) ?? cols[0]);
    return by ? sortBy(sortBy(left, nameOf), by.sort ?? by.text, order.down) : left;
  }, [left, cols, order]);
  l.rows.current = rows;

  const chosen = picked.size ? rows.filter((r) => picked.has(r.id)) : [];
  const answer = chosen.filter((r) => r.now);
  const watchOn = answer.some((r) => !r.d.watch);
  const showing = rows.length === all.length ? count(all.length, 'device') : `${rows.length.toLocaleString('en-AU')} of ${count(all.length, 'device')}`;
  const less = rows.length < all.length || !!f.q || !!f.kind || !!f.room || !!f.todo;
  const save = () => saveFile(fileName(site.name, '-devices.csv'), devicesToCsv({ ...site, devices: rows.map((r) => r.d) }), 'text/csv');

  return (
    <Page title="Devices" intro={wide && <Doing rows={all} />} actions={(
      <>
        <Menu label="More to do with this list" align="end" button={<IconButton look="line" icon={<Ellipsis size={19} />} label="More to do" />}>
          {canEdit && l.stacked && rows.length > 0 && <MenuItem icon={<ListChecks size={17} />} onSelect={() => l.setChoosing(true)}>Choose several</MenuItem>}
          {canEdit && <MenuItem icon={<DoorOpen size={17} />} onSelect={() => openEditor({ type: 'rooms' })}>Rooms</MenuItem>}
          {canEdit && <MenuItem icon={<FileUp size={17} />} onSelect={() => openEditor({ type: 'import', about: 'devices' })}>Bring in a spreadsheet</MenuItem>}
          {canEdit && <MenuRule />}
          <MenuItem icon={<FileDown size={17} />} disabled={!rows.length} onSelect={save}>{rows.length < all.length && rows.length ? `Save these ${rows.length.toLocaleString('en-AU')} as a spreadsheet` : 'Save as a spreadsheet'}</MenuItem>
          <MenuItem icon={<Printer size={17} />} disabled={!rows.length} onSelect={printPage}>Print this list</MenuItem>
        </Menu>
        {canEdit && <Button look="main" icon={<Plus size={17} />} onClick={() => openEditor({ type: 'device-new' })}><span>Add<span className={s.rest}> equipment</span></span></Button>}
      </>
    )}>
      {!wide && <div className={s.intro}><Doing rows={all} /></div>}
      {!all.length ? (
        <Empty title="Nothing in the record yet" actions={canEdit && <><ButtonLink to={siteLink(site.id, 'network')}>Scan this network</ButtonLink><Button onClick={() => openEditor({ type: 'import', about: 'devices' })}>Bring in a spreadsheet</Button></>}>
          Every switch, access point, camera and till at {site.name} will be listed here, with where it is and what it is plugged into. {canEdit ? 'Farend can look at the network and find them for you.' : 'Someone who can edit this site has to add them.'}
        </Empty>
      ) : (
        <div className={s.whole} data-open={open !== null || undefined}>
          <Finding ref={l.search} label="Find a device" hint="Name, room, address or MAC" q={f.q} onReady={l.onReady} onType={(text) => l.set({ q: text })} onInto={l.onInto} showing={showing} onAll={less && rows.length > 0 ? l.clear : null}
            end={l.stacked && <SortMenu cols={cols} sort={order} onSort={l.onSort} onBest={l.onBest} />}>
            <Pick name="Kind" any="Every kind" options={kinds.map((k) => ({ ...k, icon: <DeviceIcon kind={k.value} size={17} /> }))} value={f.kind} onChange={(kind) => l.set({ kind })} />
            <Pick name="Room" any="Every room" options={rooms} value={f.room} onChange={(room) => l.set({ room })} />
            <Pick name="To do" count={todo[0]?.count ?? 0} any="Every device" options={todo.map((o) => ({ ...o, icon: markFor(o.value) }))} value={f.todo} onChange={show} />
          </Finding>
          {rows.length > 0
            ? <ListTable ref={l.list} label="Devices" rows={rows} cols={cols} nameOf={nameOf} block={block} open={open} onOpen={l.onOpen} picked={picked} onPick={canEdit ? l.pick : undefined} choosing={l.choosing} sort={order} onSort={l.onSort} onTop={l.onTop} onStacked={l.setStacked} />
            : <NothingFits say={noDevices(f, found?.rank.size ?? 0, !!found?.strangers.length)} onAll={l.clear} onLoosen={() => l.set({ ...EVERY_DEVICE, q: f.q })} />}
          {found && found.strangers.length > 0 && <Strangers list={found.strangers} />}
          {canEdit && (chosen.length > 0 || (l.choosing && l.stacked)) && (
            <Picked many={chosen.length} total={rows.length} one="device" onAll={() => l.pick(new Set(rows.map((r) => r.id)))} onNone={l.pickNone}>
              <Button size="small" icon={<CircleCheck size={16} />} disabled={!chosen.length} onClick={() => bulk(confirmDevices(chosen), 'They were all confirmed already')}>Confirm</Button>
              <Button size="small" icon={watchOn || !answer.length ? <Bell size={16} /> : <BellOff size={16} />} disabled={!answer.length} onClick={() => bulk(watchDevices(chosen, watchOn), 'Nothing to change')}>{watchOn || !answer.length ? 'Watch' : 'Stop watching'}</Button>
              <Menu label="Move them to a rack or a room" button={<Button size="small" icon={<Move size={16} />} disabled={!chosen.length}>Move<ChevronDown size={14} aria-hidden="true" /></Button>}>
                {[...site.racks].sort((a, b) => a.order - b.order).map((r) => <MenuItem key={r.id} icon={<RackIcon size={17} />} onSelect={() => { const b = rackDevices(site, chosen, r); bulk(b, b.nothing); }}>{r.name}</MenuItem>)}
                {site.racks.length > 0 && <MenuRule />}
                {[...site.rooms].sort((a, b) => byWords(a.name, b.name)).map((r) => <MenuItem key={r.id} icon={<DoorOpen size={17} />} onSelect={() => bulk(moveDevices(chosen, r), `They are all in ${r.name} already`)}>{r.name}</MenuItem>)}
                {site.rooms.length > 0 && <MenuRule />}
                <MenuItem icon={<Plus size={17} />} onSelect={() => openEditor({ type: 'rack-new' })}>Add a rack</MenuItem>
                <MenuItem icon={<Plus size={17} />} onSelect={() => openEditor({ type: 'rooms' })}>Add a room</MenuItem>
              </Menu>
              <Button size="small" look="danger" icon={<Trash2 size={16} />} disabled={!chosen.length} onClick={() => bulk(removeDevices(site, chosen), '')}>Remove</Button>
            </Picked>
          )}
          <Paper title={`Devices at ${site.name}`} about={showing} rows={rows} cols={cols} />
        </div>
      )}
    </Page>
  );
}

/** One line on how things are, or why the list can't say. */
function Doing({ rows }: { rows: DeviceRow[] }) {
  const id = useSite((x) => x.site.id);
  const scan = useSite((x) => x.scan);
  const last = useSite((x) => x.live.lastScan);
  const canEdit = useCanEdit();
  const now = useNow();
  if (scan) return <>Scanning now, {count(scan.found, 'thing')} found so far.</>;
  if (!last) return rows.length ? <>Not scanned yet, so this list can’t say what is on the network right now.{canEdit && <> <Link to={siteLink(id, 'network')}>Scan this network</Link></>}</> : null;
  const [up, quiet] = [rows.filter((r) => r.now === 'up').length, rows.filter((r) => r.now === 'quiet').length];
  return <>{up + quiet > 0 && `${count(up, 'device')} on the network${quiet ? `, ${quiet} gone quiet` : ''}. `}Last scanned {ago(last.finishedAt, now)}.</>;
}

/** Things that answered the last scan but nobody has written down. Worth offering when someone is looking for one of them. */
function Strangers({ list }: { list: { key: string; title: string; detail: string }[] }) {
  const select = useSite((x) => x.select);
  return (
    <section className={s.strangers} aria-label="On the network but not in the record">
      <h2>On the network, but not in the record</h2>
      <ul>{list.slice(0, 8).map((h) => <li key={h.key}><button type="button" onClick={() => select({ type: 'host', key: h.key })}><b>{h.title}</b><span className="quiet">{h.detail}</span></button></li>)}</ul>
    </section>
  );
}
