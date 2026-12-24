// Where to look and how. Open the first time; after that it is one line saying what the button will do.
import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { planTargets, samePlace } from '../../../../shared/addresses.ts';
import type { Credential, NetworkChoice, ScanRequest } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';
import { useLoad, useSession } from '../../../app/session.tsx';
import { useSite } from '../../../app/site.tsx';
import { useReducedMotion } from '../../../app/theme.ts';
import { Bone, Button, Check, Field, TextInput } from '../../../ui/index.ts';
import { loginsFor, whose } from '../ask/whose.ts';
import { awayFrom, isTooBig, isTucked, networkHint, networkName, optionWords, placeWords, requestFor, startWith, type Choices } from './choices.ts';
import s from './form.module.css';

/** What the form holds. It starts from last time and only keeps what someone changes, so a login added meanwhile still turns up ticked. */
export function useScanForm(saved: Credential[] | null, isOn: boolean) {
  const { backend } = useSession();
  const live = useSite((x) => x.live);
  const siteId = useSite((x) => x.site.id);
  const logins = useMemo(() => loginsFor(siteId, saved ?? []), [siteId, saved]);
  const networks = useLoad<NetworkChoice[]>(() => (isOn ? backend.networks() : Promise.resolve([])), [backend, isOn]);
  const [mine, setMine] = useState<Partial<Omit<Choices, 'logins'>>>({});
  const [flips, setFlips] = useState<Record<string, boolean>>({});
  const list = networks.data ?? [];
  const start = useMemo(() => startWith(networks.data ?? [], logins, live), [networks.data, logins, live]);
  const choices: Choices = { ...start, ...mine, logins: logins.filter((c) => flips[c.id] ?? start.logins.includes(c.id)).map((c) => c.id) };
  const plan = planTargets([...choices.ticked, choices.typed], { public: true }); // whoever scans has the last word on public addresses
  const last = live.lastScan?.vantage.targets;
  return {
    networks, list, logins, choices, plan, away: awayFrom(list, live),
    /** The wires already name these places: the ones from last time or, before there has been one, the ones chosen here. */
    isSamePlace: !last || (plan.targets.length === last.length && plan.targets.every((t) => last.some((x) => samePlace(x, t)))),
    set: (p: Partial<Omit<Choices, 'logins'>>) => setMine((m) => ({ ...m, ...p })),
    flipLogin: (id: string, on: boolean) => setFlips((f) => ({ ...f, [id]: on })),
  };
}
type Form = ReturnType<typeof useScanForm>;

const intoView = (el: HTMLElement | null): void => el?.scrollIntoView({ block: 'nearest' });

type ScanFormProps = {
  form: Form;
  /** Starts with everything showing. */
  startsOpen: boolean;
  /** Yellow, unless something else on the page matters more right now. */
  look: 'main' | 'line';
  refusal: string;
  onEdit: () => void;
  onStart: (r: ScanRequest) => void;
  onAsk: () => void;
};
export function ScanForm({ form, startsOpen, look, refusal, onEdit, onStart, onAsk }: ScanFormProps) {
  const { networks, list, choices, plan, away, set } = form;
  const [opened, setOpened] = useState<boolean | null>(refusal ? true : null); // back from being turned down, most likely for something in here
  const [tried, setTried] = useState(false);
  const id = useId();
  const box = useRef<HTMLFormElement>(null);
  const still = useReducedMotion();
  const open = opened ?? (startsOpen || (away !== null && !plan.targets.length));
  const change = (p: Partial<Choices>) => { setTried(false); onEdit(); set(p); };
  const nothing = !plan.targets.length && !plan.problem;
  const wrong = tried || refusal ? plan.problem : ''; // it comes with examples of its own
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (nothing || plan.problem) { setTried(true); setOpened(true); return; }
    onStart(requestFor(choices, plan));
  };
  const flip = () => {
    flushSync(() => setOpened(!open));
    if (!open) box.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }); // it pushes its own button down, often off the screen
  };
  return (
    <form ref={box} className={s.form} onSubmit={go} noValidate>
      {away && <p className={s.away} role="note">The last scan ran{away.machine && ` from ${away.machine}`} on {away.cidr}. The computer running Farend isn’t on that network now, so check this is the right place before you scan.</p>}
      {open && (
        <div className={s.open} id={id}>
          <fieldset className={s.places}>
            <legend>Where to look</legend>
            <Places form={form} change={change} />
            <Field label={list.length ? 'Somewhere else' : 'Addresses'} error={wrong} hint={!wrong && 'Such as 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5'}>
              <TextInput value={choices.typed} onChange={(e) => change({ typed: e.target.value })} spellCheck={false} autoCapitalize="off" inputMode="text" maxLength={400} className="num" />
            </Field>
          </fieldset>
          <Options form={form} change={change} onEdit={onEdit} onAsk={onAsk} />
        </div>
      )}
      <div className={s.go} data-look={look}>
        <Button type="submit" look={look} size={look === 'main' ? 'large' : 'small'} disabled={!networks.data && !networks.problem && nothing}>
          {plan.targets.length > 1 ? 'Scan these networks' : 'Scan this network'}
        </Button>
        {!startsOpen && <Button look="plain" size={look === 'main' ? 'normal' : 'small'} aria-expanded={open} aria-controls={open ? id : undefined} onClick={flip}>{open ? 'Close these' : 'Change where or how'}</Button>}
      </div>
      {refusal || (tried && nothing) ? <p ref={intoView} className={s.refusal} role="alert">{refusal || (list.length ? 'Choose a network to scan first.' : 'Type the addresses to scan first.')}</p>
        : plan.big && !plan.problem ? <p className={s.slow}>That is {count(plan.count, 'address', 'addresses')}, so it will take a while. If you know which part you need, a smaller range is quicker.</p>
          : !open && !nothing && <p className={s.what}>{[!form.isSamePlace && placeWords(plan.targets, list), optionWords(choices)].filter(Boolean).join('. ')}</p>}
    </form>
  );
}

function Places({ form: { networks, list, choices }, change }: { form: Form; change: (p: Partial<Choices>) => void }) {
  const [showTucked, setShowTucked] = useState(false);
  if (networks.problem && !networks.data) {
    return <div className={s.trouble}><p>Farend couldn’t see which networks its computer is on. {networks.problem.message} You can still type a range below.</p><Button size="small" onClick={() => void networks.reload()}>Look again</Button></div>;
  }
  if (!networks.data) return <div className={s.bones} role="status"><span className="only-read-aloud">Finding the networks this computer is on</span><Bone width="58%" height={18} /><Bone width="34%" height={12} /></div>;
  if (!list.length) return <p className={s.none}>The computer running Farend isn’t connected to a network. Plug it in and look again, or type a range.<Button size="small" onClick={() => void networks.reload()}>Look again</Button></p>;
  const isShown = (n: NetworkChoice): boolean => showTucked || !isTucked(n) || choices.ticked.includes(n.cidr);
  const tucked = list.filter((n) => !isShown(n)).length;
  return (
    <>
      {list.filter(isShown).map((n) => (
        <Check key={n.cidr} label={<span className="num">{networkName(n)}</span>} hint={networkHint(n, list)} disabled={isTooBig(n)} checked={choices.ticked.includes(n.cidr)}
          onChange={(e) => change({ ticked: e.target.checked ? [...choices.ticked, n.cidr] : choices.ticked.filter((c) => c !== n.cidr) })} />
      ))}
      {tucked > 0 && <Button size="small" look="plain" className={s.more} onClick={() => setShowTucked(true)}>Show {count(tucked, 'virtual network')}</Button>}
    </>
  );
}

function Options({ form: { logins, choices, flipLogin }, change, onEdit, onAsk }: { form: Form; change: (p: Partial<Choices>) => void; onEdit: () => void; onAsk: () => void }) {
  return (
    <details className={s.options}>
      <summary>Options<ChevronDown size={16} aria-hidden="true" /></summary>
      <div>
        <Check label="Go gently" hint="Slower, and easier on old or delicate gear." checked={choices.gentle} onChange={(e) => change({ gentle: e.target.checked })} />
        <Check label="Look for open doors" hint="Sees which things have a web page, a printer or shared files, which helps name them. It never signs in." checked={choices.services} onChange={(e) => change({ services: e.target.checked })} />
        {logins.length > 0 ? (
          <fieldset>
            <legend>Ask switches with</legend>
            {logins.map((c) => <Check key={c.id} label={c.name} hint={[c.type === 'unifi' ? 'UniFi' : 'SNMP', c.hint, whose(c)].filter(Boolean).join(', ')} checked={choices.logins.includes(c.id)} onChange={(e) => { onEdit(); flipLogin(c.id, e.target.checked); }} />)}
          </fieldset>
        ) : (
          <p className={s.noLogins}>No logins are saved for asking switches. Most need one before they’ll say which port each thing is in. <Button size="small" onClick={onAsk}>Add a login</Button></p>
        )}
      </div>
    </details>
  );
}
