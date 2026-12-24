// What to do when there is little or nothing to draw yet.
import { PackagePlus, Radar, X } from 'lucide-react';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { internetEnd } from '../../../shared/make.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { siteLink } from '../../app/where.ts';
import { Button, ButtonLink, CableIcon, Empty, IconButton, useTitle } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import s from './map.module.css';
import type { Wiring } from './plan/wiring.ts';

export function Nothing() {
  const site = useSite((x) => x.site);
  const canEdit = useCanEdit();
  useTitle(`Map, ${site.name}`);
  return (
    <div className={s.none}>
      <div>
        <Taste />
        <Empty title="Nothing to map yet" actions={canEdit && <><ButtonLink look="main" icon={<Radar size={17} />} to={siteLink(site.id, 'network')}>Scan this network</ButtonLink><Button icon={<PackagePlus size={17} />} onClick={() => openEditor({ type: 'device-new' })}>Add equipment</Button></>}>
          {canEdit
            ? 'This is where you will see how everything connects: the internet on one side, every cable in its own colour, and what is on the far end of each. Farend can look at the network and find most of it, or you can put the first things in yourself.'
            : 'Once there is some equipment in the record, this is where you will see how it all connects: the internet on one side, every cable in its own colour, and what is on the far end of each.'}
        </Empty>
      </div>
    </div>
  );
}

/** A taste of what will be here: a line in from the street, a box, and three leads that go somewhere. */
const Taste = () => (
  <svg viewBox="0 0 330 150" className={s.taste} aria-hidden="true">
    <path d="M22 26H104" stroke="var(--line-2)" />
    <path d="M190 52V74a5 5 0 0 0 5 5H226M178 52V103a5 5 0 0 0 5 5H226M166 52V132a5 5 0 0 0 5 5H226" stroke="var(--line-2)" />
    <circle cx="13" cy="26" r="9" /><rect x="104" y="4" width="112" height="48" rx="6" />
    {[79, 108, 137].map((y) => <g key={y}><rect x="226" y={y - 8} width="22" height="16" rx="2" /><path d={`M262 ${y}h60`} stroke="var(--line)" strokeWidth="7" /></g>)}
  </svg>
);

/** A word over the map about the one cable that would make sense of it. */
export function Note({ w, away, box, onClosed }: { w: Wiring; /** Something else needs the space for now. */ away: boolean; box: Ref<HTMLDivElement>; onClosed: () => void }) {
  const site = useSite((x) => x.site);
  const canEdit = useCanEdit();
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (closed) onClosed(); }, [closed]);
  if (closed || away || !canEdit || w.roots.length) return null;
  const offer = (title: string, body: string, actions: ReactNode) => (
    <div ref={box} className={s.note} role="note">
      <div><strong>{title}</strong><p>{body}</p><div className={s.noteActions}>{actions}</div></div>
      <IconButton icon={<X size={17} />} label="Close" size="small" onClick={() => setClosed(true)} />
    </div>
  );
  return w.leads.size
    ? offer('Where does the internet come in?', 'Connect the cable that comes in from the street, and the map will show the way out from everything.', <Button size="small" icon={<CableIcon size={15} />} onClick={() => openEditor({ type: 'cable-new', to: internetEnd('Internet') })}>Connect that cable</Button>)
    : offer('Nothing is plugged in yet', 'Connect a cable to join these up, or scan the network and let Farend work out what goes where.', <><Button size="small" icon={<CableIcon size={15} />} onClick={() => openEditor({ type: 'cable-new' })}>Connect a cable</Button><ButtonLink size="small" icon={<Radar size={15} />} to={siteLink(site.id, 'network')}>Scan this network</ButtonLink></>);
}
