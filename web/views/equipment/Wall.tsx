// The guide: every type of equipment Farend can draw. Finding along the top, kinds down the side, then the gear itself.
import { LayoutGrid, Rows3, Shapes } from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import type { DeviceKind, Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../shared/words.ts';
import { useWide } from '../../app/wide.ts';
import { Busy, Button, DeviceIcon, IconButton, SearchInput, Segments, Select } from '../../ui/index.ts';
import { ORDERS, writeAddress, type Browse } from './address.ts';
import { Nothing } from './Nothing.tsx';
import { find, without } from './search.ts';
import { Shelves } from './Shelves.tsx';
import { TypeList } from './TypeList.tsx';
import type { Mine } from './useMine.ts';
import s from './wall.module.css';
import { FAMILIES, kindsIn, makerKey, makerName, makersIn, type Tally } from './wall.ts';

export function Wall({ types, browse, mine }: { types: Template[]; browse: Browse; mine: Mine }) {
  const [, go] = useLocation();
  const wide = useWide();
  const [text, setText] = useTyped(browse, (now) => go(writeAddress({ ...browse, find: now }), { replace: true }));
  const asked = useDeferredValue(text);
  const { types: answers, spelt } = useMemo(() => find(types, asked), [types, asked]);
  const { kind, maker, as, by } = browse;
  const chosen = (t: Template) => (!kind || t.kind === kind) && (!maker || makerKey(t) === maker);
  const shown = useMemo(() => answers.filter(chosen), [answers, kind, maker]);
  const byMaker = answers.filter((t) => !maker || makerKey(t) === maker);
  const kinds = new Map(kindsIn(byMaker).map((k) => [k.kind, k.n]));
  const choose = (p: Partial<Browse>) => writeAddress({ ...browse, find: text, ...p });
  const linkTo = useCallback((id: string) => writeAddress({ find: asked, kind, maker, as, by }, { at: 'see', id }), [asked, kind, maker, as, by]);
  const top = useStartAgain(`${kind} ${maker} ${as}`);
  const box = useRef<HTMLInputElement>(null);
  // Searching for something else from the middle of the page takes the button that was pressed away, so the keyboard goes to the box.
  const ask = (other: string, byKey: boolean) => { setText(other); go(choose({ find: other }), { replace: true }); if (byKey) box.current?.focus(); };
  const [reordered, setReordered] = useState(0); // the table only listens to an order when it is new

  const makers = <MakerSelect makers={makersIn(answers.filter((t) => !kind || t.kind === kind))} value={maker} onChange={(m) => go(choose({ maker: m }))} />;
  return (
    <>
      <div className={s.tools}>
        <SearchInput ref={box} label="Find equipment" placeholder={wide ? 'Search by name, or by what it has: 48 poe, sfp, 2.5g' : 'Name, or 48 poe, sfp, 2.5g'} value={text} onChange={(e) => setText(e.target.value)} />
        {wide && makers}
        {wide
          ? <Segments label="Show as" value={as} onChange={(v) => go(choose({ as: v }), { replace: true })} options={[{ value: 'wall', label: 'Drawings' }, { value: 'list', label: 'List' }]} />
          : <IconButton look="line" icon={as === 'wall' ? <Rows3 size={18} /> : <LayoutGrid size={18} />} label={as === 'wall' ? 'Show as a list' : 'Show the drawings'} onClick={() => go(choose({ as: as === 'wall' ? 'list' : 'wall' }), { replace: true })} />}
      </div>
      {!wide && <div className={s.filters}><KindSelect kinds={kinds} value={kind} onChange={(k) => go(choose({ kind: k }))} />{makers}</div>}
      <div className={s.body} ref={top}>
        {wide && <Index kinds={kinds} total={byMaker.length} chosen={kind} linkTo={(k) => choose({ kind: k })} />}
        <div className={s.wall}>
          {mine.problem && <p className={s.trouble} role="alert"><span>The equipment made here couldn’t be fetched. {mine.problem.message}</span><Button size="small" onClick={() => void mine.reload()}>Try again</Button></p>}
          {shown.length === 0 ? <div className={s.none}><Nothing browse={browse} asked={asked} spare={answers.length} less={without(types.filter(chosen), asked)} mine={mine} onAsk={ask} /></div> : (
            <div className={s.scaled}>
              <div className={s.key}>
                <p role="status">{spelt && `Showing ‘${spelt}’ instead. `}{count(shown.length, 'type')}{as === 'wall' && shown.length > 1 && ', all drawn to one scale'}{!mine.types && !mine.problem && <span className={s.fetching}><Busy />Fetching the ones made here</span>}</p>
                {as === 'wall' ? <span className={s.ruler}>100 mm</span> : <OrderSelect value={by} searched={!!asked.trim()} onChange={(b) => { setReordered((n) => n + 1); go(choose({ by: b }), { replace: true }); }} />}
              </div>
              {as === 'wall' ? <Shelves types={shown} searched={!!asked.trim()} linkTo={linkTo} /> : <TypeList key={reordered} types={shown} oneKind={!!kind} by={by} onBy={(b) => go(choose({ by: b }), { replace: true })} onOpen={(t) => go(linkTo(t.id))} />}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Index({ kinds, total, chosen, linkTo }: { kinds: Map<DeviceKind, number>; total: number; chosen: Browse['kind']; linkTo: (k: Browse['kind']) => string }) {
  return (
    <nav className={s.index} aria-label="Kinds of equipment">
      <Link to={linkTo('')} className={s.kind} aria-current={!chosen || undefined}><Shapes size={17} aria-hidden="true" /><span>Everything</span><span className={s.n}>{total}</span></Link>
      {FAMILIES.map((f) => ({ ...f, kinds: f.kinds.filter((k) => kinds.has(k) || k === chosen) })).filter((f) => f.kinds.length > 0).map((f) => (
        <ul key={f.name} aria-label={f.name}>
          {f.kinds.map((k) => <li key={k}><Link to={linkTo(k)} className={s.kind} aria-current={chosen === k || undefined}><DeviceIcon kind={k} size={17} /><span>{DEVICE_KINDS[k].many}</span><span className={s.n}>{kinds.get(k) ?? 0}</span></Link></li>)}
        </ul>
      ))}
    </nav>
  );
}

/** How many there are of each choice. Not on the one chosen: a closed box has little room, and the line under it says how many are shown. */
const many = (n: number, chosen: boolean) => (chosen ? '' : ` (${n})`);

const KindSelect = ({ kinds, value, onChange }: { kinds: Map<DeviceKind, number>; value: Browse['kind']; onChange: (k: Browse['kind']) => void }) => (
  <Select aria-label="Kind" value={value} onChange={(e) => onChange(e.target.value as Browse['kind'])}>
    <option value="">Every kind</option>
    {FAMILIES.map((f) => <optgroup key={f.name} label={f.name}>{f.kinds.filter((k) => kinds.has(k) || k === value).map((k) => <option key={k} value={k}>{DEVICE_KINDS[k].many}{many(kinds.get(k) ?? 0, k === value)}</option>)}</optgroup>)}
  </Select>
);
const MakerSelect = ({ makers, value, onChange }: { makers: Tally[]; value: string; onChange: (m: string) => void }) => (
  <Select aria-label="Maker" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Every maker</option>
    {/* What is chosen stays in the list, even when nothing is left under it. */}
    {(value && !makers.some((m) => m.key === value) ? [...makers, { key: value, n: 0 }] : makers).map((m) => <option key={m.key} value={m.key}>{makerName(m.key)}{many(m.n, m.key === value)}</option>)}
  </Select>
);

/** On a phone the list has no headings to press, so this puts it in order. */
const OrderSelect = ({ value, searched, onChange }: { value: string; searched: boolean; onChange: (by: string) => void }) => (
  <div className={s.order}>
    <Select aria-label="Order" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{searched ? 'Best first' : 'Everyday first'}</option>
      {ORDERS.map((o) => <option key={o.by} value={o.by}>{o.words}</option>)}
      {value && !ORDERS.some((o) => o.by === value) && <option value={value}>In another order</option>}
    </Select>
  </div>
);

/** A new choice starts at its beginning, not halfway down. */
function useStartAgain(choice: string) {
  const top = useRef<HTMLDivElement>(null);
  const before = useRef(choice);
  useEffect(() => {
    if (before.current === choice || !top.current) return;
    before.current = choice;
    const y = top.current.getBoundingClientRect().top + scrollY - 130; // clear of the two bars that stay put
    if (scrollY > y) scrollTo({ top: y, behavior: 'instant' });
  }, [choice]);
  return top;
}

/** What is typed shows at once; the address catches up when the typing pauses. */
function useTyped(browse: Browse, write: (text: string) => void): [string, (t: string) => void] {
  const [text, setText] = useState(browse.find);
  const written = useRef(browse.find);
  const latest = useRef(write);
  latest.current = write;
  useEffect(() => { if (browse.find !== written.current) { written.current = browse.find; setText(browse.find); } }, [browse.find]);
  useEffect(() => {
    if (text.trim() === written.current) return;
    const timer = setTimeout(() => { written.current = text.trim(); latest.current(text); }, 250);
    return () => clearTimeout(timer);
  }, [text]);
  return [text, setText];
}
