// Adding an on-site helper: name it, then copy the one command that fetches and starts it.
import { useEffect, useRef, useState } from 'react';
import type { Probe } from '../../../../shared/schema.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { Button, Dialog, Field, TextInput } from '../../../ui/index.ts';
import s from './ask.module.css';
import { useKeepFocus, useStartIn } from './focus.ts';
import { HelperCommand } from './HelperCommand.tsx';
import { News } from './pieces.tsx';

export type NewHelper = { probe: Probe; token: string };

export function HelperWindow({ siteId, onAdded, onClose }: { siteId: string; onAdded: () => void; onClose: () => void }) {
  const [made, setMade] = useState<NewHelper | null>(null);
  return made
    ? <HelperCommand {...made} onClose={onClose} />
    : <NameIt siteId={siteId} onMade={(h) => { setMade(h); onAdded(); }} onClose={onClose} />;
}

function NameIt({ siteId, onMade, onClose }: { siteId: string; onMade: (h: NewHelper) => void; onClose: () => void }) {
  const { backend } = useSession();
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  useKeepFocus(busy);
  const box = useRef<HTMLInputElement>(null);
  const isOpen = useRef(true);
  useEffect(() => { isOpen.current = true; return () => { isOpen.current = false; }; }, []);
  useStartIn(box);
  const submit = async () => {
    if (busy) return;
    if (!name.trim()) { setWrong('Give it a name, such as the place it will be.'); box.current?.focus(); return; }
    setBusy(true);
    setProblem('');
    try {
      const made = await backend.addProbe(siteId, name.trim());
      // Closed in the meantime: nobody saw its command, so it can never be started.
      if (isOpen.current) onMade(made); else await backend.removeProbe(siteId, made.probe.id).catch(() => {});
    } catch (e) { setProblem(asBackendError(e).message); setBusy(false); }
  };
  return (
    <Dialog title="Add a helper" onClose={onClose} onSubmit={() => void submit()} foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Get its command</Button></>}>
      <p>A helper is one small file that runs on a computer you already have at the other place. It looks at the network there and sends Farend what it finds. It only calls out, so the firewall there can stay as it is.</p>
      <Field label="Where will it be?" error={wrong} hint="A place, or the computer it runs on.">
        <TextInput ref={box} value={name} maxLength={120} disabled={busy} placeholder="Bottle shop" onChange={(e) => { setName(e.target.value); setWrong(''); }} />
      </Field>
      <p className={s.note}>It isn’t given the logins saved here, so most switches there won’t say which port each thing is in.</p>
      {problem && <News tone="bad" show={problem}>{problem}</News>}
    </Dialog>
  );
}
