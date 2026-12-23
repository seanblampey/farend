// Trying a saved SNMP login on a switch. A UniFi login has its own address, so it doesn't need this.
import { useState } from 'react';
import type { Credential } from '../../../../shared/schema.ts';
import { Button, Dialog } from '../../../ui/index.ts';
import { useKeepFocus } from './focus.ts';
import type { Tried } from './LoginRow.tsx';
import { News } from './pieces.tsx';
import { SwitchPicker, useSwitchPicker } from './SwitchPicker.tsx';

export function TryWindow({ login, tryOn, onClose }: { login: Credential; tryOn: (address: string) => Promise<Tried>; onClose: () => void }) {
  const picked = useSwitchPicker();
  const [said, setSaid] = useState<(Tried & { on: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  useKeepFocus(busy);
  const submit = async () => {
    if (busy) return;
    if (!picked.check()) { picked.box.current?.focus(); return; }
    setSaid(null);
    setBusy(true);
    setSaid({ ...await tryOn(picked.on), on: picked.on });
    setBusy(false);
  };
  const answer = said?.on === picked.on ? said : null; // what it said about another switch means nothing for this one
  const foot = answer?.tone === 'good'
    ? <><Button type="submit">Try again</Button><Button look="main" onClick={onClose}>Done</Button></>
    : <><Button look="plain" onClick={onClose}>{said ? 'Done' : 'Cancel'}</Button><Button type="submit" look="main" busy={busy}>{busy ? 'Trying it' : answer ? 'Try again' : 'Try it'}</Button></>;
  return (
    <Dialog title={`Try “${login.name}”`} onClose={onClose} onSubmit={() => void submit()} foot={foot}>
      <SwitchPicker picked={picked} label="Which switch?" disabled={busy} />
      {busy && <News tone="busy" show="busy">Asking {picked.called}. This can take up to half a minute.</News>}
      {answer && <News tone={answer.tone} show={answer}>{answer.message}</News>}
    </Dialog>
  );
}
