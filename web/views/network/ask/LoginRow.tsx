// One saved login: what it is, when it was last used, and a way to try it or take it away.
import { useState } from 'react';
import type { Credential } from '../../../../shared/schema.ts';
import { ago, useNow } from '../../../app/time.ts';
import { Button } from '../../../ui/index.ts';
import s from './ask.module.css';
import { useKeepFocus } from './focus.ts';
import { Outcome } from './pieces.tsx';
import { whose } from './whose.ts';

/** What it said the last time someone tried it from this page. */
export type Tried = { tone: 'good' | 'bad' | 'plain'; message: string; /** The console has another certificate than before, and an admin has to say whether that is right. */ changed?: boolean };

const about = ({ type, hint }: Credential): string => (type === 'unifi' ? `UniFi key for ${hint}` : type === 'snmp-v3' ? `SNMP version 3, ${hint}` : 'SNMP, read-only name');

export function LoginRow({ login, mayChange, tried, onTest, onAccept, onRemove }: {
  login: Credential; mayChange: boolean; tried?: Tried; /** Gives back something to wait for, unless it opens a window. */ onTest: () => Promise<unknown> | void; onAccept: () => void; onRemove: () => void;
}) {
  const now = useNow();
  const [busy, setBusy] = useState(false);
  useKeepFocus(busy);
  const test = async () => {
    const going = onTest();
    if (!going) return;
    setBusy(true);
    await going;
    setBusy(false);
  };
  return (
    <li className={s.row}>
      <div className={s.rowText}><b>{login.name}</b><span className="num">{about(login)}, {whose(login)}</span></div>
      <span className={s.rowWhen}>{login.lastUsedAt ? `Last used ${ago(login.lastUsedAt, now)}` : 'Not used yet'}</span>
      {mayChange && (
        <div className={s.rowButtons}>
          <Button size="small" busy={busy} onClick={() => void test()} aria-label={`Test “${login.name}”`}>{busy ? 'Trying it' : 'Test'}</Button>
          <Button size="small" look="plain" onClick={onRemove} aria-label={`Remove “${login.name}”`}>Remove</Button>
        </div>
      )}
      {tried && !busy && (
        <div className={s.rowSaid}>
          <Outcome tone={tried.tone}>{tried.message}</Outcome>
          {tried.changed && mayChange && <Button size="small" onClick={onAccept}>Accept the new certificate</Button>}
        </div>
      )}
    </li>
  );
}
