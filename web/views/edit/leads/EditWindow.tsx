// Edit one cable: move either end, or put right what is written down about it.
import { CircleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { usualBetween } from '../../../../shared/joins.ts';
import { portLive } from '../../../../shared/live.ts';
import { describeEnd, lookup } from '../../../../shared/lookup.ts';
import type { Cable, CableEnd, CablePatch, Site } from '../../../../shared/schema.ts';
import { leadWords, speedText, wattsText } from '../../../../shared/words.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, Field, Select, StepsBack, TextArea, TextInput, useChanged } from '../../../ui/index.ts';
import { Details } from './Details.tsx';
import { EndChooser } from './EndChooser.tsx';
import { misfit, troubleAt } from './ends.ts';
import f from './fields.module.css';
import { changes, readMeters, readWatts, speedChoices } from './fields.ts';
import { Gone } from './Gone.tsx';
import { nextLabel } from './labels.ts';
import { LeadFields } from './LeadFields.tsx';
import { LeadPicture, type Which } from './LeadPicture.tsx';
import { troubleWords } from './trouble.ts';
import { useStillOpen } from './useStillOpen.ts';
import s from './window.module.css';

const textOf = (n: number | null): string => (n === null ? '' : String(n));
const otherOf = { a: 'b', b: 'a' } as const;
const lower = (x: string): string => x.charAt(0).toLowerCase() + x.slice(1);

export function EditWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const now = useSite((x) => lookup(x.site).cable.get(id));
  // What it said when the window opened. Only what differs from this is sent, so nobody else's changes are undone.
  const [first] = useState(now);
  return first && now ? <Form first={first} onClose={onClose} /> : <Gone title="Edit a cable" what="cable" onClose={onClose} />;
}

function Form({ first, onClose }: { first: Cable; onClose: () => void }) {
  const store = useSiteStore();
  const stillOpen = useStillOpen();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const [ends, setEnds] = useState<Record<Which, CableEnd>>({ a: first.a, b: first.b });
  const [active, setActive] = useState<Which | null>(null);
  const [is, setIs] = useState({ kind: first.kind, color: first.color, label: first.label, length: textOf(first.meters), speed: first.speed, watts: textOf(first.watts), notes: first.notes });
  const changed = useChanged([ends, is]);
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<typeof is>) => setIs((x) => ({ ...x, ...p }));

  const { a, b } = ends;
  const meters = readMeters(is.length);
  const watts = readWatts(is.watts);
  const trouble = { a: troubleWords(troubleAt(site, a, first.id)), b: troubleWords(troubleAt(site, b, first.id)) };
  const patch: CablePatch = changes(first, {
    a, b, kind: is.kind, color: is.color, label: is.label.trim(), speed: is.speed, notes: is.notes,
    // A length to the millimetre from a spreadsheet stays as it is until someone types over it.
    meters: is.length === textOf(first.meters) ? first.meters : meters.value, watts: is.watts === textOf(first.watts) ? first.watts : watts.value,
  });
  const moved = !!(patch.a || patch.b);
  const wrong = moved ? misfit(site, a, b) : null;
  const ready = !active && !wrong && !meters.error && !watts.error && !(moved && (trouble.a || trouble.b));
  const bare = useMemo((): Site => ({ ...site, cables: site.cables.filter((c) => c.id !== first.id) }), [site, first.id]);
  const suggest = useMemo(() => nextLabel(bare, [a, b], is.kind === 'power'), [bare, a, b, is.kind]);
  const seen = [a, b].flatMap((e) => (e.type === 'port' ? [portLive(site, live, e.deviceId, e.portId)] : []));
  const nowSpeed = seen.find((p) => p.state === 'up' && p.port?.speed)?.port?.speed ?? null;
  const nowWatts = seen.find((p) => p.powering && p.port?.watts)?.port?.watts ?? null;

  const save = async () => {
    if (!ready || busy) return;
    if (!Object.keys(patch).length) { onClose(); return; }
    setBusy(true);
    const label = is.label.trim();
    const done = await store.getState().change([{ op: 'cable.update', id: first.id, patch }], moved ? `${describeEnd(site, a)} now goes to ${describeEnd(site, b)}` : label ? `Cable ${label} changed` : 'Cable changed');
    setBusy(false);
    if (done && stillOpen()) onClose();
  };

  return (
    <Dialog title={first.label ? `Edit cable ${first.label}` : `Edit the ${lower(leadWords(first.kind, first.color))}`} onClose={onClose} keepOpen unsaved={changed} width={880} onSubmit={() => void save()} foot={(
      <>
        <Button look="plain" onClick={onClose}>Cancel</Button>
        <Button type="submit" look="main" busy={busy} disabled={!ready}>Save the changes</Button>
      </>
    )}>
      <StepsBack count={active ? 1 : 0} onBack={() => setActive(null)} />
      <LeadPicture site={site} ends={ends} active={active} color={is.color} kind={is.kind} label={is.label.trim()} meters={meters.value} trouble={trouble} onChange={setActive} onKeep={() => setActive(null)} />
      <div className={s.step}>
        {active
          ? <EndChooser key={active} site={site} live={live} which={active} other={ends[otherOf[active]]} start={ends[active]} mine={first.id} onChoose={(e) => { setEnds({ ...ends, [active]: e }); setActive(null); }} />
          : (
            <Details>
              {wrong && <p className={s.wrong} role="alert"><CircleAlert size={17} aria-hidden="true" /><span>{wrong} Change one of the ends.</span></p>}
              <LeadFields kind={is.kind} onKind={(kind) => put({ kind })} usual={usualBetween(site, a, b)} color={is.color} onColor={(color) => put({ color })} label={is.label} onLabel={(label) => put({ label })}
                suggest={is.label.trim() ? '' : suggest} length={is.length} onLength={(length) => put({ length })} lengthError={meters.error}>
                <div className={f.more}>
                  <div className={f.notes}><Field label="Notes"><TextArea rows={4} maxLength={4000} value={is.notes} onChange={(e) => put({ notes: e.target.value })} /></Field></div>
                  <div className={f.side}>
                    {(is.kind !== 'power' || first.speed !== null) && (
                      <Field label="Speed" hint={nowSpeed && `The switch says ${speedText(nowSpeed)} right now.`}>
                        <Select value={is.speed ?? ''} onChange={(e) => put({ speed: e.target.value ? Number(e.target.value) : null })}>
                          <option value="">Not written down</option>
                          {speedChoices(first.speed).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                        </Select>
                      </Field>
                    )}
                    <Field label="Power in watts" error={watts.error} hint={nowWatts && `The switch says ${wattsText(nowWatts)} right now.`}><TextInput className="num" inputMode="decimal" value={is.watts} onChange={(e) => put({ watts: e.target.value })} placeholder="Not written down" /></Field>
                  </div>
                </div>
              </LeadFields>
            </Details>
          )}
      </div>
    </Dialog>
  );
}
