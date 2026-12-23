import { Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import { suggestions } from '../../../shared/live.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { Button, State } from '../../ui/index.ts';
import s from './front.module.css';

const WORTH_SHOWING = ['moved', 'different-far-end', 'new-device', 'slow-link', 'new-cable', 'details'];

/** Real findings from the sample site, with their real buttons. Pressing one shows what would happen. */
export function Disagree({ site, live }: { site: Site; live: SiteLive }) {
  const [done, setDone] = useState<Set<string>>(new Set());
  const rows = useMemo(() => {
    const all = suggestions(site, live).filter((x) => WORTH_SHOWING.includes(x.kind));
    const kinds = new Set<string>();
    return all.filter((x) => !kinds.has(x.kind) && kinds.add(x.kind)).slice(0, 4);
  }, [site, live]);
  return (
    <ul className={s.disagree}>
      {rows.map((x) => (
        <li key={x.id} data-done={done.has(x.id) || undefined}>
          <h3>{x.title}</h3>
          <p>{x.detail}</p>
          {done.has(x.id)
            ? <State tone="good"><Check size={16} aria-hidden="true" />The record is right again</State>
            : x.action ? <Button onClick={() => setDone((d) => new Set(d).add(x.id))}>{x.action}</Button> : <State tone="slow">One to fix by hand</State>}
        </li>
      ))}
    </ul>
  );
}
