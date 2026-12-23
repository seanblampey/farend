// What to pass on once someone has a password. The password is shown here and never again.
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { User } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { Button } from '../../ui/index.ts';
import { CopyLine, useCopy } from '../start/CopyLine.tsx';
import { Notice } from '../start/Door.tsx';
import { addressForOthers } from './address.ts';

const NOTE = 'hand-over-note';

const useAddress = (): string | null => {
  const { app } = useSession();
  return addressForOthers({ publicUrl: app?.settings.publicUrl ?? '', here: location.origin, addresses: app?.addresses ?? [] });
};

export function HandOver({ person, password }: { person: User; password: string }) {
  const { backend } = useSession();
  const address = useAddress();
  const sample = backend.mode === 'sample';
  return (
    <>
      <p id={NOTE}>{sample ? 'This is the sample, so these won’t open anything. On your own Farend, this is what you’d pass on.' : `Pass these on to ${person.name}. This is the only time the password is shown, so copy it now.`}</p>
      {!sample && !address && <Notice tone="slow">Only this computer can open Farend for now, so they’d have to sit at it. To let other computers and phones in, start Farend with FAREND_HOST=0.0.0.0.</Notice>}
      <CopyLine name="Address" text={address ?? location.origin} what="the address" />
      <CopyLine name="Email" text={person.email} what="the email" />
      <CopyLine name="Password" text={password} what="the password" />
    </>
  );
}

/** Takes the keyboard as it appears, because copying is what comes next. */
export function HandOverFoot({ person, password, onClose }: { person: User; password: string; onClose: () => void }) {
  const address = useAddress() ?? location.origin;
  const { done, copy } = useCopy(`Farend: ${address}\nEmail: ${person.email}\nPassword: ${password}`);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { button.current?.focus(); }, []);
  return (
    <>
      <Button look="plain" onClick={onClose}>Done</Button>
      <Button ref={button} look="main" aria-describedby={NOTE} icon={done ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} onClick={copy}>{done ? 'Copied' : 'Copy all three'}</Button>
    </>
  );
}
