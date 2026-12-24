// What the panel says when nothing is selected: how the site is doing, like a note left by whoever was here last.
import { ScanLine } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'wouter';
import { handover, type Sentence } from '../../../shared/live.ts';
import { freeSpace, lookup } from '../../../shared/lookup.ts';
import { count } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import { useCanEdit, useSite, useSuggestions } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { siteLink, todoLink } from '../../app/where.ts';
import { Button, ButtonLink, PortLight, RackIcon } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { unracked } from '../rack/fill.ts';
import { Card } from './Card.tsx';
import s from './inspect.module.css';
import { Jump, Row, Section } from './parts.tsx';
import { Unracked } from './Unracked.tsx';

const goThrough = (n: number): string => (n === 1 ? 'Take a look at it' : n === 2 ? 'Go through both' : `Go through all ${n}`);

/** A piece of the note: plain words, a thing to go to, or how many of something nobody has confirmed. A visitor with the code has no list of those. */
function Piece({ part }: { part: Sentence['parts'][number] }) {
  const id = useSite((x) => x.site.id);
  const visiting = useSession().backend.mode === 'shared';
  if (typeof part === 'string') return part;
  if ('to' in part) return <Jump to={part.to}>{part.text}</Jump>;
  return visiting ? part.text : <Link className={s.jump} to={todoLink(id, part.list, 'confirm')}>{part.text}</Link>;
}

export function SiteCard() {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const now = useNow();
  const canEdit = useCanEdit();
  const worth = useSuggestions();
  const lines = useMemo(() => handover(site, live, new Date(now).toISOString()), [site, live, now]);
  const scanned = live.lastScan?.finishedAt;
  const waiting = useMemo(() => (canEdit && site.racks.length ? unracked(site) : []), [canEdit, site]);
  const sub = waiting.length ? `${count(waiting.length, 'device')} to put in a rack` : worth.length ? `${count(worth.length, 'thing')} worth a look` : scanned ? 'Nothing needs a look' : 'Not scanned yet';
  return (
    <Card subject="site" title="How things are" sub={sub}>
      {waiting.length > 0 && <Unracked gear={waiting} />}
      {lines.length > 0 && (
        <Section>
          <ul className={s.handover}>
            {lines.map((line, i) => <li key={i}><PortLight state={line.tone === 'good' ? 'good' : line.tone === 'look' ? 'slow' : line.tone === 'fault' ? 'bad' : 'off'} /><p>{line.parts.map((part, j) => <Piece key={j} part={part} />)}</p></li>)}
          </ul>
          {worth.length > 0 && <div className={s.buttons}><ButtonLink look="solid" size="small" to={siteLink(site.id, 'network', null, 'worth')}>{goThrough(worth.length)}</ButtonLink></div>}
          {canEdit && !scanned && !worth.length && <div className={s.buttons}><ButtonLink look="solid" size="small" icon={<ScanLine size={15} />} to={siteLink(site.id, 'network')}>Scan this network</ButtonLink></div>}
        </Section>
      )}
      <Section title="Racks">
        <ul className={s.rows}>
          {[...site.racks].sort((a, b) => a.order - b.order).map((r) => {
            const free = freeSpace(site, r.id).reduce((n, x) => n + x.to - x.from + 1, 0);
            return <Row key={r.id} to={{ type: 'rack', id: r.id }} icon={<RackIcon size={18} />} title={r.name} detail={`${count(lookup(site).inRack.get(r.id)?.length ?? 0, 'device')}, ${free ? `${count(free, 'unit')} free` : 'full'}`} />;
          })}
        </ul>
      </Section>
      {(canEdit || site.address || site.notes) && (
        <Section title="About this site">
          {site.address && <p>{site.address}</p>}
          {site.notes && <p className={s.notes}>{site.notes}</p>}
          {!site.address && !site.notes && <p className="quiet">Nothing here yet. It’s the place for who to call, how to get in and what the cable colours mean.</p>}
          {canEdit && <div className={s.buttons}><Button size="small" onClick={() => openEditor({ type: 'site' })}>Edit site details</Button></div>}
        </Section>
      )}
      {canEdit && scanned && (
        <Section>
          <p className="quiet">Last scanned {ago(scanned, now)}.</p>
          <div className={s.buttons}><ButtonLink size="small" icon={<ScanLine size={15} />} to={siteLink(site.id, 'network')}>Scan again</ButtonLink></div>
        </Section>
      )}
    </Card>
  );
}
