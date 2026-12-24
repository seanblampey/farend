// Everything about one group of ports, in plain words.
import { ArrowLeft, ArrowRight, ChevronDown, Copy, Trash2 } from 'lucide-react';
import { useState, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { printedLabel } from '../../../shared/faceplate.ts';
import { PortKind, type Poe, type PortGroup } from '../../../shared/schema.ts';
import { POE_WORDS, PORT_KINDS, isPowerPort, speedText } from '../../../shared/words.ts';
import { Socket } from '../../draw/Socket.tsx';
import { Button, Field, IconButton, Menu, MenuItem, Segments, Select, TextInput, say } from '../../ui/index.ts';
import { CALLED, callIt } from './checks.ts';
import { copyGroup, groupOf, hasNames, leftToRight, moveGroup, namesToText, place, putBack, removeGroup, setGroup, textToNames, toNames, toNumbers, withCount, withKind, withSide, withSpeed } from './draft.ts';
import { passesOn } from './glance.ts';
import { spans } from './layout.ts';
import { NumberBox } from './NumberBox.tsx';
import { passOn } from './passOn.ts';
import type { Bench } from './useBench.ts';
import s from './workshop.module.css';

const SPEEDS = [100, 1000, 2500, 5000, 10_000, 25_000, 40_000, 50_000, 100_000, 200_000, 400_000];
/** Sockets that carry the network, so they have a speed and a purpose. */
const CARRIES = new Set<PortKind>(['rj45', 'sfp', 'qsfp', 'fiber', 'coax']);
const ROLES: { value: PortGroup['role']; label: string }[] = [
  { value: 'lan', label: 'Everyday devices' }, { value: 'uplink', label: 'Another switch' }, { value: 'wan', label: 'The internet' }, { value: 'management', label: 'Setting it up' },
];

/** A name over a set of choices, the way a field has its name over a box. The choices say their own name to a screen reader. */
export const Labelled = ({ label, children, long }: { label: string; children: ReactNode; /** Takes the whole width when there isn't much. */ long?: boolean }) => <div className={s.labelled} data-long={long || undefined}><span aria-hidden="true">{label}</span>{children}</div>;

export function GroupFields({ bench, id, onOpen }: { bench: Bench; id: string; onOpen: (id: string, byKey: boolean) => void }) {
  const g = groupOf(bench.t, id);
  const drawn = groupOf(bench.shown, id);
  if (!g || !drawn) return null;
  const { change } = bench;
  const field = (name: keyof typeof CALLED, child: ReactElement<{ id?: string }>, hint?: ReactNode) => (
    <div data-field={name}><Field label={CALLED[name]} error={bench.problems.find((p) => p.stops && p.group === id && p.field === name)?.words} hint={hint}>{child}</Field></div>
  );
  const same = bench.t.groups.filter((x) => x.face === g.face);
  const at = same.indexOf(g);
  const here = spans(bench.shown, g.face).find((x) => x.g.id === id);
  const across = Math.ceil(drawn.count / drawn.rows);
  const move = (e: MouseEvent<HTMLElement>, by: -1 | 1) => {
    const both = e.currentTarget.parentElement;
    change((t) => moveGroup(t, id, by));
    passOn(e.currentTarget, () => both?.querySelector<HTMLElement>('button:not(:disabled)'));
  };
  const remove = () => {
    const index = bench.t.groups.indexOf(g);
    const next = same[at + 1] ?? same[at - 1];
    change((t) => removeGroup(t, id));
    if (next) document.querySelector<HTMLElement>(`[data-group="${CSS.escape(next.id)}"] button`)?.focus();
    else document.querySelector<HTMLElement>(`[data-add="${g.face}"]`)?.focus();
    say(`Took off ${callIt(drawn)}`, { action: { label: 'Undo', run: () => { change((t) => putBack(t, g, index)); bench.pick(id); } } });
  };
  return (
    <div className={s.fields}>
      <Labelled label="Socket">
        <Menu label="Kind of socket" button={<Button className={s.socketPick} aria-label={`Socket: ${PORT_KINDS[g.kind]}`} icon={<span className={s.icon}><Socket kind={g.kind} /></span>}><span className="clip">{PORT_KINDS[g.kind]}</span><ChevronDown size={14} aria-hidden="true" /></Button>}>
          {PortKind.options.map((k) => <MenuItem key={k} checked={k === g.kind} icon={<span className={s.icon}><Socket kind={k} /></span>} onSelect={() => change((t) => withKind(t, id, k))}>{PORT_KINDS[k]}</MenuItem>)}
        </Menu>
      </Labelled>
      {field('count', <NumberBox value={g.count} min={1} max={96} buttons={{ less: 'One less', more: 'One more' }} onChange={(n) => change((t) => withCount(t, id, n ?? NaN), `${id} count`)} />)}
      {drawn.count > 1 && <Labelled label={CALLED.rows} long><Segments label={CALLED.rows} value={String(drawn.rows)} onChange={(v) => change((t) => setGroup(t, id, { rows: Number(v) }))} options={['1', '2', '3', '4', ...(drawn.count > 4 || drawn.rows > 4 ? ['5', '6'] : [])].map((v) => ({ value: v, label: v }))} /></Labelled>}
      {drawn.count > 1 && drawn.rows > 1 && <Labelled label={CALLED.order} long><Segments label="Which way the numbers run" value={g.order} onChange={(order) => change((t) => setGroup(t, id, { order }))} options={[{ value: 'down', label: '1 above 2' }, { value: 'across', label: '1 beside 2' }]} /></Labelled>}

      {CARRIES.has(g.kind) && !passesOn(bench.t) && (
        <>
          <hr />
          {field('speed', (
            <Select value={g.speed ?? ''} onChange={(e) => change((t) => withSpeed(t, id, e.target.value ? Number(e.target.value) : null))}>
              <option value="">Not sure</option>
              {(g.speed && !SPEEDS.includes(g.speed) ? [...SPEEDS, g.speed].sort((a, b) => a - b) : SPEEDS).map((n) => <option key={n} value={n}>{speedText(n)}</option>)}
            </Select>
          ))}
          {g.kind === 'rj45' && field('poe', <Select value={g.poe} onChange={(e) => change((t) => setGroup(t, id, { poe: e.target.value as Poe }))}>{(Object.keys(POE_WORDS) as Poe[]).map((p) => <option key={p} value={p}>{POE_WORDS[p]}</option>)}</Select>)}
          {!isPowerPort(g.kind) && field('role', <Select value={g.role} onChange={(e) => change((t) => setGroup(t, id, { role: e.target.value as PortGroup['role'] }))}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>)}
        </>
      )}

      <hr />
      <Labelled label="Printed on them" long><Segments label="Printed on them" value={hasNames(g) ? 'names' : 'numbers'} onChange={(v) => change((t) => (v === 'names' ? toNames(t, id) : toNumbers(t, id)))} options={[{ value: 'numbers', label: 'Numbers' }, { value: 'names', label: 'Names' }]} /></Labelled>
      {hasNames(g)
        ? <div className={s.allNames}>{field('labels', <NamesBox g={g} onChange={(labels) => change((t) => setGroup(t, id, { labels }), `${id} labels`)} />, namesHint(drawn))}</div>
        : (
          <>
            {field('prefix', <TextInput value={g.prefix} spellCheck={false} placeholder="Nothing" onChange={(e) => change((t) => setGroup(t, id, { prefix: e.target.value }), `${id} prefix`)} />)}
            {field('start', <NumberBox value={g.start} min={0} max={9999} onChange={(n) => change((t) => setGroup(t, id, { start: n ?? NaN }), `${id} start`)} />)}
          </>
        )}

      <hr />
      <Labelled label={CALLED.face}><Segments label={CALLED.face} value={g.face} onChange={(face) => change((t) => withSide(t, id, face))} options={[{ value: 'front', label: 'Front' }, { value: 'rear', label: 'Back' }]} /></Labelled>
      {field('x', <NumberBox value={g.x} min={0} max={Math.round(bench.shown.width)} unit="mm" mayBeEmpty placeholder={here ? `Spaced for you: ${Math.round(here.from)}` : ''}
        onChange={(x) => change((t) => (x == null ? setGroup(t, id, { x: null }) : place(t, id, x)), `${id} x`)} onDone={() => change((t) => leftToRight(t, g.face), `${id} x`)} />)}
      {field('y', <NumberBox value={g.y} min={0} max={Math.round(bench.shown.height)} unit="mm" mayBeEmpty placeholder="Halfway up" onChange={(y) => change((t) => setGroup(t, id, { y }), `${id} y`)} />)}
      {across > 2 && field('block', <NumberBox value={g.block || null} min={0} max={48} unit="ports" mayBeEmpty placeholder="No gaps" onChange={(n) => change((t) => setGroup(t, id, { block: n ?? 0 }), `${id} block`)} />)}

      <div className={s.groupDo}>
        {same.length > 1 && (
          <>
            <IconButton size="small" look="line" icon={<ArrowLeft size={16} />} label="Move it left, past the next group" disabled={at <= 0} onClick={(e) => move(e, -1)} />
            <IconButton size="small" look="line" icon={<ArrowRight size={16} />} label="Move it right, past the next group" disabled={at === same.length - 1} onClick={(e) => move(e, 1)} />
          </>
        )}
        <Button size="small" icon={<Copy size={15} />} disabled={bench.t.groups.length >= 24} onClick={() => { const next = copyGroup(bench.t, id); change(() => next.t); onOpen(next.id, true); }}>Add another</Button>
        <Button size="small" look="danger" icon={<Trash2 size={15} />} onClick={remove}>Take it off</Button>
      </div>
    </div>
  );
}

/** Says what the ports without a name of their own will be called. */
function namesHint(g: PortGroup): string {
  const rest = g.count - g.labels.slice(0, g.count).filter(Boolean).length;
  if (rest <= 0) return 'Put a comma between them.';
  const last = printedLabel(g, g.count - 1);
  return rest === 1 ? `Put a comma between them. The last one is still ${last}.` : `Put a comma between them. The other ${rest} keep their numbers, up to ${last}.`;
}

function NamesBox({ g, onChange, ...wired }: { g: PortGroup; onChange: (names: string[]) => void }) {
  const [text, setText] = useState(namesToText(g));
  if (textToNames(text).join('\n') !== g.labels.join('\n')) setText(namesToText(g));
  return <TextInput value={text} spellCheck={false} onChange={(e) => { setText(e.target.value); onChange(textToNames(e.target.value)); }} {...wired} />;
}
