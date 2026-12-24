// The box itself: where it goes, how big it is, what colour it is painted, and where all that was checked.
import type { ReactElement, ReactNode } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { capital } from '../../../shared/words.ts';
import { FINISH } from '../../draw/finish.ts';
import { Field, Segments, Select, TextInput } from '../../ui/index.ts';
import { CALLED } from './checks.ts';
import { inchesOf, withForm, withInches, withUnits } from './draft.ts';
import { FORMS } from './glance.ts';
import { Labelled } from './GroupFields.tsx';
import { NumberBox } from './NumberBox.tsx';
import type { Bench } from './useBench.ts';
import s from './workshop.module.css';

const PAINTS = Object.keys(FINISH) as Template['finish'][];
const HOLDS_DRIVES = new Set<Template['kind']>(['server', 'storage', 'recorder']);

export function CaseFields({ bench }: { bench: Bench }) {
  const { t, change } = bench;
  const field = (name: keyof typeof CALLED, child: ReactElement<{ id?: string }>, hint?: ReactNode) => (
    <div data-field={name}><Field label={CALLED[name]} error={bench.problems.find((p) => p.stops && !p.group && p.field === name)?.words} hint={hint}>{child}</Field></div>
  );
  // Drives are drawn on the front, and gear like this opens on the back, where its sockets are.
  const drives = (n: number | null) => {
    if (bench.side !== 'front') bench.turn('front');
    change((now) => ({ ...now, drives: n }), 'drives');
  };
  const size = (name: 'width' | 'height' | 'depth', min: number, max: number) => field(name, <NumberBox value={t[name]} min={min} max={max} unit="mm" onChange={(n) => change((now) => ({ ...now, [name]: n ?? NaN }), name)} />);
  return (
    <section className={s.case} aria-labelledby="bench-case">
      <h2 id="bench-case">The case</h2>
      {field('form', <Select value={t.form} onChange={(e) => change((now) => withForm(now, e.target.value as Template['form']))}>{(Object.keys(FORMS) as Template['form'][]).map((f) => <option key={f} value={f}>{FORMS[f].where}</option>)}</Select>)}
      {t.form === 'rack' ? (
        <div className={s.sizes}>
          {field('units', <NumberBox value={t.units} min={1} max={20} buttons={{ less: 'One unit less', more: 'One unit more' }} onChange={(n) => change((now) => withUnits(now, n ?? NaN), 'units')} />)}
          {size('depth', 5, 1400)}
          <Labelled label="Rack width"><Segments label="Rack width" value={String(inchesOf(t)) as '19' | '10'} onChange={(v) => change((now) => withInches(now, v === '10' ? 10 : 19))} options={[{ value: '19', label: '19-inch' }, { value: '10', label: '10-inch' }]} /></Labelled>
        </div>
      ) : <div className={s.sizes} data-three>{size('width', 10, 1200)}{size('height', 5, 1200)}{size('depth', 5, 1400)}</div>}
      {(HOLDS_DRIVES.has(t.kind) || t.drives !== null) && field('drives', <NumberBox value={t.drives} min={0} max={24} mayBeEmpty buttons={{ less: 'One drive less', more: 'One drive more' }} onChange={drives} />, 'The ones that slide out. Leave it empty if you don’t know.')}
      <fieldset className={s.paints}>
        <legend>{CALLED.finish}<span>{capital(t.finish)}</span></legend>
        <div>
          {PAINTS.map((p) => (
            <label key={p} title={capital(p)}>
              <input type="radio" name="paint" checked={t.finish === p} onChange={() => change((now) => ({ ...now, finish: p }), 'paint')} aria-label={capital(p)} />
              <span style={{ background: FINISH[p].body }} />
            </label>
          ))}
        </div>
      </fieldset>
      {field('source', <TextInput type="url" inputMode="url" spellCheck={false} value={t.source} placeholder="https://" onChange={(e) => change((now) => ({ ...now, source: e.target.value }), 'source')} />, 'The web page with its size and ports, so others can check it too. You can leave this empty.')}
    </section>
  );
}
