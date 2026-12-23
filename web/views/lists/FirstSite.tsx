// The first thing someone sees after signing up: an empty rack that is theirs, and a full one to look around in.
import { useEffect, useMemo, useRef, useState } from 'react';
import { demoSite } from '../../../shared/demo/site.ts';
import type { Site } from '../../../shared/schema.ts';
import { starterSite } from '../../../shared/starters.ts';
import { count } from '../../../shared/words.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import { Button, ButtonLink, Field, Tape, TextInput, say } from '../../ui/index.ts';
import { firstScan, type FirstScan } from './first-scan.ts';
import s from './first.module.css';
import { nameSlip } from './NewSite.tsx';
import { codeFrom } from './sites.ts';

export function FirstSite({ onMade, onNew, onBringBack }: { onMade: (site: Site) => void; onNew: () => void; onBringBack: () => void }) {
  const { backend, user, can } = useSession();
  const canAdd = can('editor');
  const [name, setName] = useState('');
  const [slip, setSlip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const empty = useMemo(() => starterSite('blank', { name: '', code: '', address: '' }), []);
  const full = useMemo(demoSite, []);
  const first = user && user.name !== 'You' ? user.name.split(' ')[0] : '';
  const box = useRef<HTMLInputElement>(null);
  /** Where the scan would look. null when a person has to choose, and undefined while Farend is finding out. */
  const [near, setNear] = useState<FirstScan | null | undefined>(undefined);
  const finding = useRef<Promise<FirstScan | null>>(undefined);
  useEffect(() => {
    if (!canAdd) return;
    let current = true;
    finding.current = Promise.all([backend.networks(), backend.credentials()]).then(([networks, logins]) => firstScan(networks, logins)).catch(() => null);
    void finding.current.then((x) => { if (current) setNear(x); });
    return () => { current = false; };
  }, [backend, canAdd]);

  const start = async () => {
    if (busy) return;
    const typed = { name: name.trim(), code: codeFrom(name, []), address: '' };
    const wrong = nameSlip(typed) && 'Call it anything you like. You can change it later.';
    setSlip(wrong);
    if (wrong) { box.current?.focus(); return; }
    setBusy(true);
    try {
      const site = await backend.addSite({ ...typed, starter: 'blank' });
      const scan = await finding.current;
      // Under way by the time the next page opens. If it can't start, that page is the place to look somewhere else.
      if (scan) await backend.startScan(site.id, scan.request).catch((e) => say(asBackendError(e).message, { tone: 'bad' }));
      onMade(site);
    } catch (e) { setSlip(asBackendError(e).message); setBusy(false); }
  };

  return (
    <div className={s.first}>
      <header>
        <h1>{first ? `Welcome, ${first}` : 'Welcome to Farend'}</h1>
        <p>{canAdd ? 'There are no sites here yet. A site is one place with its own racks, devices and cables: a shop, an office, your house.' : 'There are no sites here yet. Someone who can edit has to add the first one, and then it will show up here. Until then, there is a sample to look around in.'}</p>
      </header>
      <div className={s.ways} data-one={!canAdd || undefined}>
        {canAdd && (
          <form className={s.way} noValidate onSubmit={(e) => { e.preventDefault(); void start(); }}>
            <span className={s.rack} aria-hidden="true"><span className={s.sign}><Tape>{name.trim() || 'Your place'}</Tape></span><RackDrawing site={empty} rackId={empty.racks[0].id} /></span>
            <div className={s.words}>
              <h2>Fill in your own</h2>
              <p>Farend finds what is connected to your network and works out what each thing is. It only looks, and changes nothing. {near === null ? 'You choose which network on the next page.' : near ? <>It starts with the network its computer is on, which is <b className="num">{near.where}</b>.</> : 'It starts with the network its computer is on.'}</p>
              <Field label="What is this place called?" error={slip}>
                <TextInput ref={box} value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setSlip(null); }} />
              </Field>
              <Button type="submit" look="main" size="large" busy={busy}>{near === null ? 'Choose a network to scan' : near && near.request.targets.length > 1 ? 'Scan these networks' : 'Scan this network'}</Button>
            </div>
          </form>
        )}
        <section className={s.way}>
          <span className={s.rack} aria-hidden="true"><span className={s.sign}><Tape>{full.name}</Tape></span><RackDrawing site={full} rackId="rack-main" /></span>
          <div className={s.words}>
            <h2>Look around a full one</h2>
            <p>A made-up brewery with {count(full.racks.length, 'rack')}, {count(full.devices.length, 'device')} and every cable followed to its far end. Move things, pull leads out, run a pretend scan. It all goes back when you reload.</p>
            {backend.mode === 'sample' ? <Button size="large" onClick={() => location.reload()}>Start the sample again</Button> : <ButtonLink size="large" to="~/demo">Open the sample</ButtonLink>}
          </div>
        </section>
      </div>
      {canAdd && <p className={s.other}>Not at the place right now? <button type="button" onClick={onNew}>Add a site by hand</button>. Coming from another Farend? <button type="button" onClick={onBringBack}>Bring back a saved site</button>.</p>}
    </div>
  );
}
