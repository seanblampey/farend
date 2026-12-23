// On-site helpers: Farend's eyes on networks this computer can't reach.
import { useEffect } from 'react';
import type { Probe } from '../../../../shared/schema.ts';
import { asBackendError, useLoad, useSession } from '../../../app/session.tsx';
import { useSite } from '../../../app/site.tsx';
import { ago, useNow } from '../../../app/time.ts';
import { Button, Confirm, say } from '../../../ui/index.ts';
import s from './ask.module.css';
import { useWindow } from './focus.ts';
import { HelperWindow } from './HelperWindow.tsx';
import { Trouble } from './Logins.tsx';
import { Outcome } from './pieces.tsx';

/** `heading` is the id of the heading above. */
export function Helpers({ heading }: { heading: string }) {
  const { backend, can } = useSession();
  const siteId = useSite((x) => x.site.id);
  const lastScan = useSite((x) => x.live.lastScan?.id);
  const { data: helpers, problem, reload } = useLoad(() => backend.probes(siteId), [backend, siteId]);
  const [open, setOpen] = useWindow<'add' | Probe>(heading);
  useEffect(() => { void reload(); }, [lastScan, reload]); // it may have come from a helper
  const mayChange = can('admin');
  if (!helpers) return problem ? <Trouble problem={problem} onRetry={() => void reload()} /> : <Outcome tone="busy">Looking up helpers</Outcome>;

  const remove = async (h: Probe) => {
    try { await backend.removeProbe(h.siteId, h.id); say(`“${h.name}” removed`); } catch (e) {
      const { kind, message } = asBackendError(e);
      say(message, { tone: 'bad' });
      if (kind !== 'not-found') return;
    }
    await reload();
  };
  const close = () => setOpen(null);
  return (
    <>
      {helpers.length > 0 && <ul className={s.list} aria-label="Helpers">{helpers.map((h) => <HelperRow key={h.id} helper={h} onRemove={mayChange ? () => setOpen(h) : null} />)}</ul>}
      {!helpers.length && !mayChange && <p className={s.none}>There are no helpers yet. An admin can add one.</p>}
      {mayChange && <div className={s.buttons}><Button size={helpers.length ? 'small' : 'normal'} onClick={() => setOpen('add')}>Add a helper</Button></div>}
      {open === 'add' && <HelperWindow siteId={siteId} onAdded={() => void reload()} onClose={() => { close(); void reload(); }} />}
      {open && open !== 'add' && (
        <Confirm title={`Remove “${open.name}”?`} action="Remove the helper" onYes={() => remove(open)} onClose={close}>
          Farend stops listening to it straight away. What it has already found stays. To use it again, add a new helper and run its new command.
        </Confirm>
      )}
    </>
  );
}

function HelperRow({ helper: h, onRemove }: { helper: Probe; onRemove: (() => void) | null }) {
  const now = useNow();
  return (
    <li className={s.row}>
      <div className={s.rowText}>
        <b>{h.name}</b>
        <span>{h.lastReportAt ? (h.machine ? `Runs on ${h.machine}` : 'Running') : `Added ${ago(h.createdAt, now)}${onRemove ? '. If its command has been lost, remove it and add another.' : ''}`}</span>
      </div>
      <span className={s.rowWhen}>{h.lastReportAt ? `Last reported ${ago(h.lastReportAt, now)}` : 'Not heard from yet'}</span>
      {onRemove && <div className={s.rowButtons}><Button size="small" look="plain" onClick={onRemove} aria-label={`Remove “${h.name}”`}>Remove</Button></div>}
    </li>
  );
}
