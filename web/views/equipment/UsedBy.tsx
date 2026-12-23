// Which of your sites have one of these, most first.
import { Link } from 'wouter';
import { useLoad, useSession } from '../../app/session.tsx';
import { siteLink } from '../../app/where.ts';
import { Busy, Button } from '../../ui/index.ts';
import s from './type.module.css';

export function UsedBy({ id }: { id: string }) {
  const { backend } = useSession();
  const { data: sites, problem, reload } = useLoad(() => backend.sites(), [backend]);
  if (problem) return <span className={s.quietly}>Your sites couldn’t be read just now. <Button size="small" onClick={() => void reload()}>Try again</Button></span>;
  if (!sites) return <span className={s.quietly} role="status"><Busy />Looking through your sites</span>;
  const using = sites.filter((c) => c.uses[id]).sort((a, b) => b.uses[id] - a.uses[id]); // they come by name
  if (!using.length) return <span>None of your sites yet</span>;
  return <ul className={s.uses}>{using.map((c) => <li key={c.id}><Link to={siteLink(c.id, 'devices')}>{c.name}</Link>{c.uses[id] > 1 && ` has ${c.uses[id].toLocaleString('en-AU')}`}</li>)}</ul>;
}
