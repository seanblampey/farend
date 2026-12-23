// What the panel says when nothing is selected: how the site is doing, like a note left by whoever was here last.
import { ScanLine } from 'lucide-react';
import { useMemo } from 'react';
import { handover } from '../../../shared/live.ts';
import { freeSpace, lookup } from '../../../shared/lookup.ts';
import { count } from '../../../shared/words.ts';
import { useCanEdit, useSite, useSuggestions } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { ButtonLink, PortLight, RackIcon } from '../../ui/index.ts';
import { unracked } from '../rack/fill.ts';
import { Card } from './Card.tsx';
import s from './inspect.module.css';
import { Jump, Row, Section } from './parts.tsx';
import { Unracked } from './Unracked.tsx';
import { WorthItem } from './Worth.tsx';

const MOST = 4;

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
            {lines.map((line, i) => <li key={i}><PortLight state={line.tone === 'good' ? 'good' : line.tone === 'look' ? 'slow' : line.tone === 'fault' ? 'bad' : 'off'} /><p>{line.parts.map((p, j) => (typeof p === 'string' ? p : <Jump key={j} to={p.to}>{p.text}</Jump>))}</p></li>)}
          </ul>
        </Section>
      )}
      {worth.length > 0 && (
        <Section title="Worth a look" end={worth.length > MOST && <ButtonLink look="plain" size="small" to={siteLink(site.id, 'network')}>See all {worth.length}</ButtonLink>}>
          <ul className={s.worthList}>{worth.slice(0, MOST).map((x) => <WorthItem key={x.id} it={x} />)}</ul>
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
      {canEdit && (
        <Section>
          <p className="quiet">{scanned ? `Last scanned ${ago(scanned, now)}.` : 'Farend can look at the network and fill this in for you.'}</p>
          <div className={s.buttons}><ButtonLink size="small" icon={<ScanLine size={15} />} to={siteLink(site.id, 'network')}>{scanned ? 'Scan again' : 'Scan this network'}</ButtonLink></div>
        </Section>
      )}
    </Card>
  );
}
