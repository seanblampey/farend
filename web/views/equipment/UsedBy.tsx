// Which of your sites have one of these. With many sites it asks first, because each one has to be opened to know.
import { useState } from 'react';
import { Link } from 'wouter';
import { count } from '../../../shared/words.ts';
import { useLoad, useSession } from '../../app/session.tsx';
import { siteLink } from '../../app/where.ts';
import { Busy, Button } from '../../ui/index.ts';
import s from './type.module.css';
import { EASY, toRead, usesOf } from './uses.ts';

export function UsedBy({ id }: { id: string }) {
  const { backend } = useSession();
  const cards = useLoad(() => backend.sites(), [backend]);
  const [asked, setAsked] = useState(false);
  const ready = !!cards.data && (asked || toRead(backend, cards.data) <= EASY);
  const uses = useLoad(async () => (ready && cards.data ? { id, list: await usesOf(backend, cards.data, id) } : null), [backend, cards.data, id, ready]);
  if (cards.problem || uses.problem) {
    return <span className={s.quietly}>Your sites couldn’t be read just now. <Button size="small" onClick={() => void (cards.problem ? cards : uses).reload()}>Try again</Button></span>;
  }
  if (cards.data && !ready) return <Button size="small" onClick={() => setAsked(true)}>Look through your {count(cards.data.length, 'site')}</Button>;
  if (!uses.data || uses.data.id !== id) return <span className={s.quietly} role="status"><Busy />Looking through your sites</span>;
  if (!uses.data.list.length) return <span>None of your sites yet</span>;
  return (
    <ul className={s.uses}>
      {uses.data.list.map((u) => <li key={u.siteId}><Link to={siteLink(u.siteId, 'devices')}>{u.name}</Link>{u.n > 1 && ` has ${u.n}`}</li>)}
    </ul>
  );
}
