import { useEffect, useRef, useState } from 'react';
import type { User } from '../../../shared/schema.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { Button, Dialog, Field, TextInput, say } from '../../ui/index.ts';
import { nameProblem } from '../start/checks.ts';

/** A new name for someone. Changes they made earlier keep the name they were made under. */
export function ChangeName({ person, isYou, onChanged, onClose }: { person: User; isYou: boolean; onChanged: (user: User) => void; onClose: () => void }) {
  const { backend } = useSession();
  const [name, setName] = useState(person.name);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.select(); }, []);

  const save = async (to: string, undoing = false) => {
    const changed = await backend.updatePerson(person.id, { name: to });
    onChanged(changed);
    say(undoing ? `Back to ${changed.name}` : `Changed to ${changed.name}`, undoing ? {} : {
      action: { label: 'Undo', run: () => { save(person.name, true).catch((e) => say(asBackendError(e).message, { tone: 'bad' })); } },
    });
  };
  const submit = async () => {
    const slip = nameProblem(name);
    if (slip) { setProblem(slip); box.current?.focus(); return; }
    if (name.trim() === person.name) { onClose(); return; }
    setBusy(true);
    try { await save(name.trim()); onClose(); } catch (e) { setProblem(asBackendError(e).message); setBusy(false); }
  };
  return (
    <Dialog title={isYou ? 'Change your name' : `Change ${person.name}’s name`} width={440} onClose={onClose} onSubmit={submit}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Change the name</Button></>}>
      <Field label="Name" error={problem} hint="Changes made before now keep the old name.">
        <TextInput ref={box} value={name} onChange={(e) => { setName(e.target.value); setProblem(null); }} />
      </Field>
    </Dialog>
  );
}
