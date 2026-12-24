// Choose a piece of equipment by looking at it. It all stands on shelves at one scale, so its size says as much as its name.
import { ListFilter } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { DeviceKind, Site, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, count, midSentence } from '../../../../shared/words.ts';
import { useLoad, useSession } from '../../../app/session.tsx';
import { useWide } from '../../../app/wide.ts';
import { DeviceFace } from '../../../draw/Face.tsx';
import { sideToShow } from '../../../draw/flat.ts';
import { Button, DeviceIcon, Empty, Key, Menu, MenuItem, MenuRule, SearchInput, Waiting, canTypeAtOnce, startHere } from '../../../ui/index.ts';
import { useSteps, useWatcher, type Watch } from './bench.ts';
import { FAMILIES, catalogue, firstOf, kindCounts, shelves, type Group, type Piece } from './catalogue.ts';
import { soon } from './focus.ts';
import s from './picker.module.css';
import { inQuotes, nearly, search } from './search.ts';
import { columnsFor, drawnAt, neighbour } from './shelf.ts';

/** What someone is after at the moment. */
export type Looking = { typed: string; kind: DeviceKind | null };

type PickerProps = {
  /** Its equipment is shown first. Leave out to show only the library. */
  site?: Site | null;
  onPick: (t: Template) => void;
  /** The kind to start with. */
  kind?: DeviceKind;
  /** Only shows what passes, and says why, until someone asks for everything. */
  only?: { says: string; fits: (t: Template) => boolean };
  /** Offers a way on along the bottom for things that aren’t in the list. Gets what was being looked for. */
  onDescribe?: (now: Looking) => void;
  /** What to put above the shelves, if anything. Gets what was typed, and whether there is nothing else to show for it because no equipment matches. */
  above?: (typed: string, alone: boolean) => ReactNode;
  /** The type in use now, when changing one for another. */
  current?: string;
};

export function EquipmentPicker({ site = null, onPick, kind: startKind, only, onDescribe, above, current }: PickerProps) {
  const { backend } = useSession();
  const made = useLoad(() => backend.equipment(), [backend]);
  const [typed, setTyped] = useState('');
  // Starting with a kind that has nothing else to choose from would show an empty bench.
  const [kind, setKind] = useState<DeviceKind | null>(() => (startKind && catalogue(site, []).some((p) => p.t.kind === startKind && p.t.id !== current) ? startKind : null));
  const [everything, setEverything] = useState(false);
  const [at, setAt] = useState<string | null>(null);
  const asked = useDeferredValue(typed.trim());
  const input = useRef<HTMLInputElement>(null);
  const start = useCallback((el: HTMLInputElement | null) => { input.current = el; startHere(el); }, []);
  const bench = useRef<HTMLDivElement>(null);
  const watch = useWatcher(bench);
  const wide = useWide();

  const all = useMemo(() => catalogue(site, made.data ?? []), [site, made.data]);
  const offered = useMemo(() => (only && !everything ? all.filter((p) => only.fits(p.t)) : all), [all, only, everything]);
  const exact = useMemo(() => search(offered, asked), [offered, asked]);
  /** What was asked for, but goes somewhere other than the place someone picked. */
  const beyond = useMemo(() => (offered === all || (asked && exact.length) ? [] : search(all, asked)), [all, offered, asked, exact]);
  const matching = useMemo(() => (exact.length ? exact : beyond.length ? [] : nearly(offered, asked)), [exact, beyond, offered, asked]);
  const close = !exact.length && matching.length > 0;
  const counts = useMemo(() => kindCounts(matching), [matching]);
  const have = useMemo(() => kindCounts(all), [all]);
  const ofKind = useMemo(() => (kind ? matching.filter((p) => p.t.kind === kind) : matching), [matching, kind]);
  // A search that finds nothing of this kind shows what it found among the others.
  const elsewhere = !!asked && !!kind && !ofKind.length && matching.length > 0;
  const shown = elsewhere ? matching : ofKind;
  const left = useMemo(() => { const same = beyond.filter((p) => p.t.kind === kind); return shown.length ? 0 : (same.length ? same : beyond).length; }, [beyond, kind, shown]);
  const groups = useMemo<Group[]>(() => {
    if (!asked) return shelves(shown);
    const title = close ? `No equipment matches ${inQuotes(asked)}, but ${shown.length === 1 ? 'this comes' : 'these come'} close`
      : elsewhere && kind ? `Nothing in ${midSentence(DEVICE_KINDS[kind].many)} matches ${inQuotes(asked)}, but ${shown.length === 1 ? 'this does' : 'these do'}` : count(shown.length, 'match', 'matches');
    return shown.length ? [{ id: 'found', title, pieces: shown }] : [];
  }, [asked, close, elsewhere, kind, shown]);
  const order = useMemo(() => groups.flatMap((g) => g.pieces), [groups]);
  const tabStop = order.some((p) => p.t.id === at) ? at : order[0]?.t.id;
  const top = above?.(asked, !!asked && !exact.length && !beyond.length);
  const n = useSteps(order.length, `${kind} ${everything} ${asked}`);
  const standing = useMemo(() => firstOf(groups, n), [groups, n]);

  useEffect(() => { if (bench.current) bench.current.scrollTop = 0; }, [asked, kind, everything]);

  const pieces = () => [...(bench.current?.querySelectorAll<HTMLButtonElement>('[data-piece]') ?? [])];
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // On a phone, Enter is how people put the keyboard away to see what was found.
      if (!canTypeAtOnce()) e.currentTarget.blur(); else if (asked && !close && order[0]) onPick(order[0].t);
    }
    else if (e.key === 'ArrowDown') { e.preventDefault(); pieces()[0]?.focus(); }
  };
  const onBenchKey = (e: KeyboardEvent) => {
    const list = pieces();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = neighbour(list.map((x) => x.getBoundingClientRect()), i, e.key);
      if (next !== null) list[next].focus(); else if (e.key === 'ArrowUp') input.current?.focus();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) input.current?.focus(); // typing goes on searching
  };
  const showLeft = () => { setEverything(true); soon(() => (canTypeAtOnce() ? input.current : pieces()[0])?.focus({ preventScroll: true })); };
  const pick = useCallback((t: Template) => { setAt(t.id); onPick(t); }, [onPick]);

  return (
    <div className={s.picker}>
      <Rail kind={kind} have={have} counts={counts} total={matching.length} onChange={setKind} />
      <div className={s.side}>
        <div className={s.top}>
          <SearchInput ref={start} data-arrive="" label="Find equipment" placeholder={wide ? 'A model, a maker or a size, such as 24-port' : 'Model or maker'} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={onSearchKey} />
          <div className={s.kinds}><KindMenu kind={kind} have={have} counts={counts} total={matching.length} onChange={setKind} /></div>
        </div>
        {only && (
          <div className={s.only}>
            <span>{everything ? 'Showing everything, even if it won’t fit there.' : only.says}</span>
            <Button size="small" look="plain" onClick={() => setEverything(!everything)}>{everything ? 'Show only what fits' : 'Show everything'}</Button>
          </div>
        )}
        <div ref={bench} className={s.bench} onKeyDown={onBenchKey}>
          {made.problem && <div className={s.trouble} role="alert"><p>Equipment described by people here didn’t load. {made.problem.message}</p><Button size="small" onClick={() => void made.reload()}>Try again</Button></div>}
          {top}
          {standing.map((g, i) => (
            <Shelf key={g.id} group={g} ruler={i === 0} first={i === 0 && !!asked && !close && canTypeAtOnce()} tab={g.pieces.some((p) => p.t.id === tabStop) ? tabStop : undefined} current={current} watch={watch} onPick={pick} onFocus={setAt} />
          ))}
          {!made.data && !made.problem && !asked && <div className={s.late}><Waiting>Looking for equipment described by people here</Waiting></div>}
          {!groups.length && left > 0 && (
            <Empty title={asked ? `Nothing that fits there matches ${inQuotes(asked)}` : `Nothing in ${kind ? midSentence(DEVICE_KINDS[kind].many) : 'the list'} fits there`}
              actions={<Button look="solid" onClick={showLeft}>{left === 1 ? 'Show it' : `Show all ${left}`}</Button>}>
              {left === 1 ? 'There is one that goes somewhere else.' : `There are ${left} that go somewhere else.`}
            </Empty>
          )}
          {!groups.length && !left && (
            <Empty title={asked ? `No equipment matches ${inQuotes(asked)}` : `No ${kind ? midSentence(DEVICE_KINDS[kind].many) : 'equipment'} to show`}>
              {asked ? 'Try part of the model, or just the maker.' : 'Choose another kind, or look at everything.'}
            </Empty>
          )}
        </div>
      </div>
      {onDescribe && (
        <div className={s.foot}>
          <p>Can’t find it? <span className={s.roomy}>Describe it, and Farend will draw it.</span></p>
          <Button look={(groups.length && !close) || left || top ? 'line' : 'solid'} onClick={() => onDescribe({ typed: typed.trim(), kind })}>Describe it instead</Button>
        </div>
      )}
    </div>
  );
}

type KindProps = { kind: DeviceKind | null; /** Kinds there is anything of at all. */ have: Map<DeviceKind, number>; counts: Map<DeviceKind, number>; total: number; onChange: (k: DeviceKind | null) => void };

const Rail = memo(function Rail({ kind, have, counts, total, onChange }: KindProps) {
  const name = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('input:checked')?.parentElement?.scrollIntoView({ block: 'nearest' }); }, []);
  const line = (k: DeviceKind | null, n: number) => (
    <label key={k ?? 'all'} className={s.kind} data-none={!n || undefined}>
      <input type="radio" name={name} checked={kind === k} onChange={() => onChange(k)} />
      {k && <DeviceIcon kind={k} size={16} />}<span className="clip">{k ? DEVICE_KINDS[k].many : 'Everything'}</span><span className={s.kindCount}>{n || ''}</span>
    </label>
  );
  return (
    <div ref={box} className={s.rail} role="radiogroup" aria-label="Kind of equipment">
      <div className={s.family}>{line(null, total)}</div>
      {FAMILIES.map((f) => <div key={f[0]} className={s.family}>{f.filter((k) => have.has(k)).map((k) => line(k, counts.get(k) ?? 0))}</div>)}
    </div>
  );
});

/** The same choice on a phone, where there is no room down the side. */
const KindMenu = memo(function KindMenu({ kind, have, counts, total, onChange }: KindProps) {
  return (
    <Menu label="Kind of equipment" align="end" button={<Button icon={kind ? <DeviceIcon kind={kind} size={17} /> : <ListFilter size={17} aria-hidden="true" />}><span className="clip">{kind ? DEVICE_KINDS[kind].many : 'All kinds'}</span></Button>}>
      <MenuItem checked={!kind} end={total || ''} onSelect={() => onChange(null)}>Everything</MenuItem>
      {FAMILIES.map((f) => [<MenuRule key="rule" />, ...f.filter((k) => have.has(k)).map((k) => (
        <MenuItem key={k} icon={<DeviceIcon kind={k} size={17} />} checked={kind === k} end={counts.get(k) ?? ''} onSelect={() => onChange(k)}>{DEVICE_KINDS[k].many}</MenuItem>
      ))])}
    </Menu>
  );
});

const Ruler = () => <span className={s.ruler} aria-hidden="true"><i />10 cm</span>;

type Doing = { watch: Watch; onPick: (t: Template) => void; onFocus: (id: string) => void };
type ShelfProps = Doing & { group: Group; ruler: boolean; /** Enter in the search box picks the first thing on it. */ first: boolean; /** The one Tab goes to. */ tab?: string | null; current?: string };
const Shelf = memo(function Shelf({ group: g, ruler, first, tab, current, ...doing }: ShelfProps) {
  return (
    <section className={s.group} aria-label={g.title}>
      <div className={s.title}><h3>{g.title}</h3>{ruler && <Ruler />}</div>
      <div className={s.shelf}>
        {g.pieces.map((p, i) => <Standing key={p.t.id} piece={p} first={first && i === 0} tab={p.t.id === tab} current={p.t.id === current} withMaker={!g.id.startsWith('maker-')} {...doing} />)}
      </div>
    </section>
  );
});

type StandingProps = Doing & { piece: Piece; first: boolean; tab: boolean; current: boolean; withMaker: boolean };
/** What to know about a drawing that isn't of the front at full size. */
const DRAWN = { front: { 1: '', 0.5: 'Drawn half size', 0.25: 'Drawn quarter size' }, rear: { 1: 'Seen from the back', 0.5: 'Back, half size', 0.25: 'Back, quarter size' } } as const;

const Standing = memo(function Standing({ piece: { t, here, about }, first, tab, current, withMaker, watch, onPick, onFocus }: StandingProps) {
  const [near, setNear] = useState(false);
  const face = useRef<HTMLSpanElement>(null);
  useEffect(() => (face.current ? watch(face.current, setNear) : undefined), [watch]);
  const k = drawnAt(t);
  const side = sideToShow(t);
  const words = [withMaker && t.maker, withMaker && t.maker ? midSentence(about) : about, here > 0 && `${here} here`].filter(Boolean).join(', ');
  const size = { '--w': (t.width + 2) * k, '--h': (t.height + 2) * k, // DeviceFace leaves a millimetre around the edge
     '--n': columnsFor(t.width * k, 2), '--n-wide': columnsFor(t.width * k, 3) } as CSSProperties;
  return (
    <button type="button" className={s.piece} style={size} data-piece={t.id} data-first={first || undefined} tabIndex={tab ? 0 : -1} onClick={() => onPick(t)} onFocus={() => onFocus(t.id)}>
      <span ref={face} className={s.face} aria-hidden="true">{near && <DeviceFace template={t} side={side} label="" />}</span>
      <span className={s.words}>
        <span className={s.name}>{t.model}</span>
        {words && <span>{words}</span>}
        {current && <span className={s.now}>In use now</span>}
        {DRAWN[side][k] && <span>{DRAWN[side][k]}</span>}
      </span>
      {first && <span className={s.key}><Key>Enter</Key></span>}
    </button>
  );
});
