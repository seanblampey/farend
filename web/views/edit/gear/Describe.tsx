// Describe a piece of equipment that isn't in the list. It is drawn at its true size while the questions are answered.
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import type { DeviceKind, Poe, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, POE_WORDS, speedText } from '../../../../shared/words.ts';
import { DeviceFace } from '../../../draw/Face.tsx';
import { FINISH } from '../../../draw/finish.ts';
import { socketSide } from '../../../draw/flat.ts';
import { Button, Check, Field, Segments, Select, TextInput } from '../../../ui/index.ts';
import { KindSelect } from './DeviceFields.tsx';
import { aboutBeside, fullName } from './catalogue.ts';
import s from './describe.module.css';
import { LINES, asks, describe, describedName, seenFrom, switchKind, type Answers, type Form, type Line } from './describe.ts';
import { Stepper } from './Stepper.tsx';

const SITS: Record<Form, string> = { rack: 'Rack', desktop: 'Desk', wall: 'Wall', ceiling: 'Ceiling' };
const SPEEDS = [100, 1000, 2500, 5000, 10_000];
const SLOT_SPEEDS = [1000, 10_000, 25_000];
/** The sizes these usually come in. */
const USUAL: Partial<Record<DeviceKind, number[]>> = { switch: [5, 8, 16, 24, 48], 'patch-panel': [12, 24, 48], router: [2, 5, 9], firewall: [5, 8, 12] };
const COLOURS: Record<Template['finish'], string> = { black: 'Black', graphite: 'Dark grey', silver: 'Silver', white: 'White', blue: 'Blue', red: 'Red', beige: 'Beige' };

type DescribeProps = {
  answers: Answers;
  onChange: (a: Answers) => void;
  /** Whether it goes in the list that every site chooses from. */
  keep: boolean;
  onKeep: (keep: boolean) => void;
};

export function Describe({ answers: a, onChange, keep, onKeep }: DescribeProps) {
  const t = useMemo(() => describe(a, 'being-described'), [a]);
  // The answers are mostly about sockets, so the drawing shows the side they are on.
  const side = socketSide(t);
  const beside = seenFrom(side, aboutBeside(t));
  const q = asks(a.kind);
  const put = (p: Partial<Answers>) => onChange({ ...a, ...p });
  const usual = USUAL[a.kind] ?? [];
  return (
    <div className={s.describe}>
      <div className={s.bench} style={{ '--w': t.width + 2, '--h': t.height + 2 } as CSSProperties}>
        <span className={s.ruler} aria-hidden="true"><i />10 cm</span>
        <div className={s.face}><DeviceFace template={t} side={side} label={`${fullName(t)}, drawn from your answers`} /></div>
        <div className={s.words}><h3 tabIndex={-1} data-arrive-touch="">{fullName(t)}</h3>{beside && <span>{beside}</span>}</div>
      </div>
      <div className={s.answers}>
        <Column title="What it is">
          <Field label="Kind"><KindSelect data-arrive="" value={a.kind} onChange={(kind) => onChange(switchKind(a, kind))} /></Field>
          <Field label="Maker"><TextInput value={a.maker} maxLength={60} spellCheck={false} onChange={(e) => put({ maker: e.target.value })} /></Field>
          <Field label="Model" hint={a.model.trim() ? undefined : `Left empty, it is called ${describedName(a)}.`}><TextInput value={a.model} maxLength={120} spellCheck={false} onChange={(e) => put({ model: e.target.value })} /></Field>
          <Check label="Keep it for other sites too" checked={keep} onChange={(e) => onKeep(e.target.checked)} />
        </Column>
        <Column title="Its size and colour">
          {q.forms.length > 1 && <Choice name="Where it sits"><Segments label="Where it sits" value={a.form} onChange={(form) => put({ form })} options={q.forms.map((f) => ({ value: f, label: SITS[f] }))} /></Choice>}
          {a.form === 'rack' && (
            <div className={s.row}>
              <Field label="Units tall"><Stepper by="1 unit" value={a.units} min={1} max={20} onChange={(units) => put({ units })} /></Field>
              <Choice name="Width"><Segments label="Width" value={String(a.inches)} onChange={(v) => put({ inches: v === '10' ? 10 : 19 })} options={[{ value: '19', label: '19 inch' }, { value: '10', label: '10 inch' }]} /></Choice>
            </div>
          )}
          <Choice name="Colour">
            <div className={s.colours} role="radiogroup" aria-label="Colour">
              {(Object.keys(COLOURS) as Template['finish'][]).map((f) => <label key={f} title={COLOURS[f]} data-paint style={{ background: FINISH[f].body }}><input type="radio" name="gear-colour" aria-label={COLOURS[f]} checked={a.finish === f} onChange={() => put({ finish: f })} /></label>)}
            </div>
          </Choice>
        </Column>
        <Column title="What plugs into it">
          {q.line && <Field label="How the internet comes in"><Select value={a.line} onChange={(e) => put({ line: e.target.value as Line })}>{(Object.keys(LINES) as Line[]).map((l) => <option key={l} value={l}>{LINES[l].name}</option>)}</Select></Field>}
          {q.outlets && <Field label="Power outlets"><Stepper by="1 outlet" value={a.outlets} min={0} max={48} onChange={(outlets) => put({ outlets })} /></Field>}
          {q.ports && (
            <div className={s.ports}>
              <Field label="Network ports"><Stepper by="1 port" value={a.ports} min={0} max={96} onChange={(ports) => put({ ports })} /></Field>
              {usual.length > 0 && <div className={s.usual}>{usual.map((n) => <Button key={n} size="small" aria-pressed={a.ports === n} aria-label={`${n} ports`} onClick={() => put({ ports: n })}>{n}</Button>)}</div>}
            </div>
          )}
          {q.speed && a.ports > 0 && <Field label="Fastest speed"><Select value={a.speed ?? ''} onChange={(e) => put({ speed: Number(e.target.value) || null })}><option value="">Not sure</option>{SPEEDS.map((n) => <option key={n} value={n}>{speedText(n)}</option>)}</Select></Field>}
          {q.poe && a.ports > 0 && <Field label={q.poe === 'gives' ? 'Power for other gear (PoE)' : 'Power from the cable (PoE)'}><Select value={a.poe} onChange={(e) => put({ poe: e.target.value as Poe })}>{(Object.keys(POE_WORDS) as Poe[]).map((p) => <option key={p} value={p}>{POE_WORDS[p]}</option>)}</Select></Field>}
          {q.slots && (
            <div className={s.row}>
              <Field label="Fibre slots (SFP)"><Stepper by="1 slot" value={a.slots} min={0} max={48} onChange={(slots) => put({ slots })} /></Field>
              {a.slots > 0 && <Field label="Slot speed"><Select value={a.slotSpeed} onChange={(e) => put({ slotSpeed: Number(e.target.value) })}>{SLOT_SPEEDS.map((n) => <option key={n} value={n}>{speedText(n)}</option>)}</Select></Field>}
            </div>
          )}
          {!q.ports && !q.outlets && <p className={s.nothing}>Nothing plugs into {DEVICE_KINDS[a.kind].many.toLowerCase()}, so there is nothing to answer here.</p>}
        </Column>
      </div>
    </div>
  );
}

const Column = ({ title, children }: { title: string; children: ReactNode }) => <section className={s.column} aria-label={title}><h3>{title}</h3>{children}</section>;
/** A label over a row of choices, spaced like a Field. The choices say their own name to a screen reader. */
const Choice = ({ name, children }: { name: string; children: ReactNode }) => <div className={s.choice}><span aria-hidden="true">{name}</span>{children}</div>;
