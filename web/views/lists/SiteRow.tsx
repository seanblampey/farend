// One site in the list. The question it answers is whether this place needs you today.
import { Ellipsis, FileDown, Pencil, Trash2 } from 'lucide-react';
import { Fragment, memo } from 'react';
import { Link } from 'wouter';
import type { SiteCard } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { ago } from '../../app/time.ts';
import { siteLink, todoLink } from '../../app/where.ts';
import { IconButton, Menu, MenuItem, MenuRule, State, Tape } from '../../ui/index.ts';
import { RackPicture } from './RackPicture.tsx';
import s from './sites.module.css';
import { needsOf, sizeOf, type Need } from './sites.ts';

export type SiteDeed = 'rename' | 'save' | 'remove';
/** Each need leads to the page where it can be dealt with. null when there is nothing to do. */
const goesTo = (c: SiteCard, n: Need): string | null => (n.tone === 'bad' ? todoLink(c.id, 'devices', 'quiet') : n.tone === 'slow' ? siteLink(c.id, 'network', null, 'worth') : c.lastScanAt ? null : siteLink(c.id, 'network'));

export const SiteRow = memo(function SiteRow({ card: c, now, onDo }: { card: SiteCard; now: number; onDo: (what: SiteDeed, c: SiteCard) => void }) {
  const { can } = useSession();
  return (
    <li className={s.site}>
      <RackPicture card={c} />
      <div className={s.about}>
        <h2><Link to={siteLink(c.id)}>{c.name}</Link>{c.code && <Tape>{c.code}</Tape>}</h2>
        {c.address && <p>{c.address}</p>}
        <p className={s.size}>{sizeOf(c)}</p>
      </div>
      <div className={s.now}>
        {needsOf(c).map((n) => {
          const [to, said] = [goesTo(c, n), <State tone={n.tone === 'plain' && c.lastScanAt ? 'good' : n.tone}>{n.words}</State>];
          return to ? <Link key={n.words} to={to}>{said}</Link> : <Fragment key={n.words}>{said}</Fragment>;
        })}
        {c.lastScanAt && <p className="quiet">Last scanned {ago(c.lastScanAt, now)}</p>}
      </div>
      <div className={s.more}>
        <Menu label={`More for ${c.name}`} align="end" button={<IconButton icon={<Ellipsis size={19} />} label={`More for ${c.name}`} />}>
          {can('editor') && <MenuItem icon={<Pencil size={16} />} onSelect={() => onDo('rename', c)}>Name, code and address</MenuItem>}
          <MenuItem icon={<FileDown size={16} />} onSelect={() => onDo('save', c)}>Save to a file</MenuItem>
          {can('admin') && <><MenuRule /><MenuItem icon={<Trash2 size={16} />} bad onSelect={() => onDo('remove', c)}>Remove this site</MenuItem></>}
        </Menu>
      </div>
    </li>
  );
});
