// Starting a new site: what to call it, and pictures of what it can start out with.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { RACK_WIDTH } from '../../../shared/make.ts';
import type { Starter } from '../../../shared/routes.ts';
import { Site, type Site as SiteRecord, type SiteCard } from '../../../shared/schema.ts';
import { STARTERS, starterSite } from '../../../shared/starters.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import { Button, Dialog, Field, TextInput } from '../../ui/index.ts';
import { codeFrom, MOST, sameName } from './sites.ts';
import s from './sites.module.css';

export type Typed = { name: string; code: string; address: string };

/** Every rack of a site side by side on the same floor, all at one scale, so a shelf looks like a shelf and a tall rack looks tall. */
export function RacksStanding({ site }: { site: SiteRecord }) {
  return <span className={s.standing}>{[...site.racks].sort((a, b) => a.order - b.order).map((r) => <span key={r.id} style={{ '--mm': RACK_WIDTH[r.inches] + 44 } as CSSProperties}><RackDrawing site={site} rackId={r.id} /></span>)}</span>;
}

type Other = Pick<SiteCard, 'name' | 'code'>;
export const TWICE = 'Another site has this name already, so the two will be hard to tell apart.';
export const isTaken = (name: string, others: Other[]): boolean => !!name.trim() && others.some((x) => sameName(x.name, name));

/** Name, short code and address: the same three boxes for a new site and for changing one. The code follows the name until someone types their own. */
export function AboutSite({ typed, onType, others, own, onOwn, slip }: { typed: Typed; onType: (t: Typed) => void; others: Other[]; own: boolean; onOwn: () => void; slip: string | null }) {
  const taken = others.map((x) => x.code).filter(Boolean);
  const twice = typed.code.trim() && taken.some((c) => c.toUpperCase() === typed.code.trim().toUpperCase());
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => { if (slip) name.current?.focus(); }, [slip]);
  return (
    <div className={s.boxes}>
      <Field label="Name" error={slip} hint={isTaken(typed.name, others) && TWICE}>
        <TextInput ref={name} value={typed.name} maxLength={MOST.name} placeholder="The business, the building or the street" onChange={(e) => onType({ ...typed, name: e.target.value, code: own ? typed.code : codeFrom(e.target.value, taken) })} />
      </Field>
      <Field label="Short code" hint={twice ? 'Another site uses this code already, so labels from the two could be mixed up.' : 'For labels and lists, where the whole name won’t fit.'}>
        <TextInput value={typed.code} maxLength={MOST.code} spellCheck={false} onChange={(e) => { onOwn(); onType({ ...typed, code: e.target.value }); }} />
      </Field>
      <Field label="Address, if it helps">
        <TextInput value={typed.address} maxLength={MOST.address} onChange={(e) => onType({ ...typed, address: e.target.value })} />
      </Field>
    </div>
  );
}

/** Spots a name that would be turned away, before asking. */
export const nameSlip = (t: Typed): string | null => (!t.name.trim() ? 'Give the site a name' : Site.shape.name.safeParse(t.name.trim()).success ? null : 'That name is too long. The most is 120 characters.');

let examples: { starter: Starter; site: SiteRecord }[] | null = null;
const examplesOf = () => (examples ??= STARTERS.map(({ id }) => ({ starter: id, site: starterSite(id, { name: '', code: '', address: '' }) })));

export function NewSite({ others, onMade, onClose }: { others: Other[]; onMade: (site: SiteRecord) => void; onClose: () => void }) {
  const { backend } = useSession();
  const [typed, setTyped] = useState<Typed>({ name: '', code: '', address: '' });
  const [own, setOwn] = useState(false);
  const [starter, setStarter] = useState<Starter>('blank');
  const [slip, setSlip] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pictures = useMemo(examplesOf, []);
  const add = async () => {
    if (busy) return;
    const wrong = nameSlip(typed);
    setSlip(wrong);
    setRefused(null);
    if (wrong) return;
    setBusy(true);
    try { onMade(await backend.addSite({ name: typed.name.trim(), code: typed.code.trim(), address: typed.address.trim(), starter })); } catch (e) { setRefused(asBackendError(e).message); setBusy(false); }
  };
  return (
    <Dialog title="Add a site" width={860} inAddress unsaved={Object.values(typed).some((x) => x.trim())} onClose={onClose} onSubmit={() => void add()}
      foot={<>{refused && <p role="alert" className={s.refused}>{refused}</p>}<Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Add the site</Button></>}>
      <AboutSite typed={typed} onType={(t) => { setTyped(t); if (slip && t.name.trim()) setSlip(null); }} others={others} own={own} onOwn={() => setOwn(true)} slip={slip} />
      <fieldset className={s.starters}>
        <legend>Start it out with</legend>
        {STARTERS.map((x) => (
          <label key={x.id} className={s.starter}>
            <input type="radio" name="starter" value={x.id} checked={starter === x.id} onChange={() => setStarter(x.id)} />
            <span className={s.floor} aria-hidden="true"><RacksStanding site={pictures.find((p) => p.starter === x.id)!.site} /></span>
            <b>{x.name}</b>
            <span className={s.what}>{x.about}</span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
