// Making a piece of equipment, or changing one that was made here. The drawing at the top is the editor, and stays in sight.
import { RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import type { DeviceKind, Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../shared/words.ts';
import { useKeys } from '../../app/keys.ts';
import { asBackendError } from '../../app/session.tsx';
import { Button, Field, Select, TextInput, say, useTitle } from '../../ui/index.ts';
import { writeAddress, type Browse } from './address.ts';
import { CaseFields } from './CaseFields.tsx';
import { CALLED, type Problem } from './checks.ts';
import { finished, startFrom } from './draft.ts';
import { fullName } from './glance.ts';
import { Head } from './Head.tsx';
import { PortRows } from './PortRows.tsx';
import { EMPTY_CASE } from './starts.ts';
import p from './type.module.css';
import { useBench } from './useBench.ts';
import type { Mine } from './useMine.ts';
import { FAMILIES } from './wall.ts';
import s from './workshop.module.css';
import { Worktop } from './Worktop.tsx';

type WorkshopProps = { at: 'make' | 'change'; /** What it starts from, or what is being changed. */ from: Template; types: Template[]; browse: Browse; mine: Mine };
const canType = matchMedia('(pointer: fine)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function Workshop({ at, from, types, browse, mine }: WorkshopProps) {
  const bench = useBench({ at, id: from.id }, () => (at === 'make' ? startFrom(from) : from));
  const [, go] = useLocation();
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLElement>(null);
  const makers = useMemo(() => [...new Set(types.map((t) => t.maker).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-AU')), [types]);
  const title = at === 'make' ? 'Make your own' : `Change ‘${from.model}’`;
  useTitle(title);
  useKeys({ 'mod+z': () => bench.undo?.(), 'mod+shift+z': () => bench.redo?.(), 'mod+y': () => bench.redo?.() });

  // Typing the name is the first thing to do. On a phone that would cover the drawing with a keyboard, so it waits to be asked.
  const nameFirst = at === 'make' && canType.matches;
  useEffect(() => { if (nameFirst) root.current?.querySelector<HTMLElement>('[data-field="model"] input')?.focus({ preventScroll: true }); }, [nameFirst]);

  /** Shows a group's settings, or one box, once they are on the page. */
  const show = (group: string | null, field: string | null, focus: boolean) => {
    if (group) bench.pick(group);
    requestAnimationFrame(() => {
      const row = group ? root.current?.querySelector(`[data-group="${CSS.escape(group)}"]`) : root.current;
      const place = field ? row?.querySelector(`[data-field="${field}"]`) ?? row : row;
      if (focus) place?.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true });
      if (place !== root.current) place?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'instant' : 'smooth' });
    });
  };
  const fix = (problem: Problem) => {
    if (!problem.fix) return;
    bench.change(problem.fix.to);
    // The button that was pressed goes away, and the keyboard needs somewhere to go.
    requestAnimationFrame(() => { if (document.activeElement === document.body) show(problem.group, null, true); });
  };
  const save = async () => {
    const stop = bench.tryToSave();
    if (stop) { show(stop.group, stop.field, true); return; }
    setBusy(true);
    try {
      const saved = await mine.keep(finished(bench.t));
      bench.clear();
      const putBack = () => { mine.keep(from).then(() => say(`‘${from.model}’ is back the way it was`), (e) => say(asBackendError(e).message, { tone: 'bad' })); };
      if (at === 'make') say(`Added ‘${saved.model}’ to your equipment`);
      else say(`Saved ‘${saved.model}’. Sites that already use it keep the one they have.`, { action: { label: 'Undo', run: putBack } });
      go(writeAddress(browse, { at: 'see', id: saved.id }), { replace: true });
    } catch (e) {
      setBusy(false);
      say(`‘${bench.t.model}’ isn’t saved yet. ${asBackendError(e).message}`, { tone: 'bad' });
    }
  };
  const startAgain = () => {
    bench.startAgain();
    say(at === 'make' ? 'Back to how it started' : 'Forgot the changes', { action: { label: 'Undo', run: () => bench.goBack() } });
  };
  const wrong = (field: string) => bench.problems.find((x) => x.stops && !x.group && x.field === field)?.words;
  const { t, change } = bench;
  return (
    <article ref={root} className={p.page}>
      <Head back={at === 'make' ? 'All equipment' : fullName(from)} backTo={at === 'make' ? writeAddress(browse) : writeAddress(browse, { at: 'see', id: from.id })} title={title} keepFocus={nameFirst} passing
        actions={bench.touched && <Button icon={<RotateCcw size={16} />} onClick={startAgain}>{at === 'make' ? 'Start again' : 'Forget the changes'}</Button>}>
        {bench.resumed ? 'Carrying on from where you left it.' : at === 'change' ? 'Sites that already use it keep the one they have.' : from.id === EMPTY_CASE.id ? 'An empty case. Set its size, then add its ports.' : `Started from ‘${fullName(from)}’. Change what’s different.`}
      </Head>
      <div className={s.identity}>
        <div data-field="model"><Field label={CALLED.model} error={wrong('model')}><TextInput value={t.model} spellCheck={false} placeholder="The model on the label, or your own name for it" onChange={(e) => change((now) => ({ ...now, model: e.target.value }), 'model')} /></Field></div>
        <div data-field="maker"><Field label={CALLED.maker} error={wrong('maker')}><TextInput value={t.maker} spellCheck={false} list="makers" placeholder="If it has one" onChange={(e) => change((now) => ({ ...now, maker: e.target.value }), 'maker')} /></Field></div>
        <datalist id="makers">{makers.map((m) => <option key={m} value={m} />)}</datalist>
        <Field label={CALLED.kind}>
          <Select value={t.kind} onChange={(e) => change((now) => ({ ...now, kind: e.target.value as DeviceKind }))}>
            {FAMILIES.map((f) => <optgroup key={f.name} label={f.name}>{f.kinds.map((k) => <option key={k} value={k}>{DEVICE_KINDS[k].one}</option>)}</optgroup>)}
          </Select>
        </Field>
      </div>
      <div className={s.work}>
        <Worktop bench={bench} busy={busy} onSave={() => void save()} onOpen={(id, byKey) => show(id, null, byKey)} onFix={fix} />
        <div className={s.columns}>
          <PortRows bench={bench} onOpen={(id, byKey) => show(id, null, byKey)} onFix={fix} />
          <CaseFields bench={bench} />
        </div>
      </div>
    </article>
  );
}
