// Your own name, email and password.
import { KeyRound, Pencil } from 'lucide-react';
import { useState } from 'react';
import { ROLES } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import { Button, IconButton } from '../../ui/index.ts';
import { ChangeName } from './ChangeName.tsx';
import { ChangePassword } from './ChangePassword.tsx';
import { Section } from './Section.tsx';
import s from './settings.module.css';
import { useWayBack } from './way-back.ts';

export function You() {
  const { backend, user, can, refresh } = useSession();
  const [open, setOpen] = useState<'name' | 'password' | null>(null);
  useWayBack(!!open);
  if (!user) return null;
  if (backend.mode === 'sample') {
    return (
      <Section title="You">
        <p>You’re looking around the sample as an admin, so everything is open to you. On your own Farend this is where you change your password.</p>
      </Section>
    );
  }
  return (
    <Section title="You">
      <div className={s.you}>
        <div className={s.name}><p>{user.name}</p>{can('admin') && <IconButton icon={<Pencil size={16} />} size="small" label="Change your name" onClick={() => setOpen('name')} />}</div>
        <p>{user.email}</p>
        <p className={s.can}><b>{ROLES[user.role].name}:</b> {ROLES[user.role].can}</p>
      </div>
      <Button icon={<KeyRound size={16} aria-hidden="true" />} onClick={() => setOpen('password')}>Change your password</Button>
      {!can('admin') && <p className={s.small}>An admin can change your name, or what you can do.</p>}
      {open === 'password' && <ChangePassword onClose={() => setOpen(null)} />}
      {open === 'name' && <ChangeName person={user} isYou onChanged={() => void refresh()} onClose={() => setOpen(null)} />}
    </Section>
  );
}
