import { RefreshCw } from 'lucide-react';
import type { Ref } from 'react';
import { Button, Field, TextInput } from '../../ui/index.ts';
import { makePassphrase } from '../../../shared/passphrase.ts';
import s from './settings.module.css';

/** A password for someone else, made up and ready to use. It is in plain sight because it is about to be read out or copied. */
export function PassphraseField({ value, onChange, problem, ref }: { value: string; onChange: (v: string) => void; problem?: string | null; ref?: Ref<HTMLInputElement> }) {
  return (
    <div className={s.passphrase}>
      <Field label="Password to give them" error={problem} hint="Five words picked at random. Type over them if you’d rather choose your own.">
        <TextInput ref={ref} name="passphrase" value={value} onChange={(e) => onChange(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" />
      </Field>
      <Button size="small" look="plain" icon={<RefreshCw size={15} aria-hidden="true" />} onClick={() => onChange(makePassphrase())}>Pick other words</Button>
    </div>
  );
}
