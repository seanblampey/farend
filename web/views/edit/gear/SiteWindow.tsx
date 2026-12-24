// The site's own details.
import { useRef, useState } from 'react';
import { SitePatch, type Site } from '../../../../shared/schema.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, Field, Tape, TextArea, TextInput, startHere } from '../../../ui/index.ts';
import { changes, readName } from './checks.ts';
import { focusSlip } from './focus.ts';
import s from './site.module.css';

type Details = Pick<Site, 'name' | 'code' | 'address' | 'notes'>;
const detailsOf = ({ name, code, address, notes }: Site): Details => ({ name, code, address, notes });

export function SiteWindow({ onClose }: { onClose: () => void }) {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const [before] = useState(() => detailsOf(site));
  const [now, setNow] = useState(before);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const put = (p: Partial<Details>) => setNow({ ...now, ...p });

  const save = async () => {
    if (busy) return;
    const name = readName(now.name, 'the site');
    if (name.error) { setError(name.error); focusSlip(() => frame.current); return; }
    const patch = SitePatch.parse(changes(before, { ...now, name: name.value, code: now.code.trim(), address: now.address.trim() }));
    if (!Object.keys(patch).length) { onClose(); return; }
    setBusy(true);
    const ok = await store.getState().change([{ op: 'site.update', patch }], patch.name ? `Renamed to ${patch.name}` : 'Site details changed');
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title="Site details" width={560} keepOpen unsaved={() => Object.keys(changes(before, now)).length > 0} onClose={onClose} onSubmit={() => void save()} foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Save changes</Button></>}>
      <div ref={frame} className={s.fields}>
        <Field label="Name" error={error}><TextInput ref={startHere} value={now.name} maxLength={120} onChange={(e) => { put({ name: e.target.value }); setError(null); }} /></Field>
        <div className={s.code}>
          <Field label="Short code" hint="For labels and lists, where the whole name won’t fit."><TextInput value={now.code} maxLength={12} spellCheck={false} autoCapitalize="characters" onChange={(e) => put({ code: e.target.value })} /></Field>
          {now.code.trim() && <p className={s.label}><span>On a label</span><Tape>{now.code.trim()}</Tape></p>}
        </div>
        <Field label="Address"><TextInput value={now.address} maxLength={160} autoComplete="street-address" onChange={(e) => put({ address: e.target.value })} /></Field>
        <Field label="Notes" hint="Who to call, how to get in, what the cable colours mean."><TextArea rows={6} maxLength={4000} value={now.notes} onChange={(e) => put({ notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}
