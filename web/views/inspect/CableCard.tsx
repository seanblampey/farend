import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { portLive } from '../../../shared/live.ts';
import { describeEnd, lookup } from '../../../shared/lookup.ts';
import { dependsOnCable, wholeRun } from '../../../shared/trace.ts';
import { CABLE_KINDS, count, leadWords, speedText, wattsText } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { Button, Fact, Facts, MenuItem, Swatch } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { Card, Checked, Find, MoreMenu } from './Card.tsx';
import s from './inspect.module.css';
import { Section } from './parts.tsx';
import { Photos } from './Photos.tsx';
import { RunView } from './RunView.tsx';
import { StopsList } from './StopsList.tsx';
import { WorthOn } from './Worth.tsx';

const ORIGIN = { person: 'Written down by hand', network: 'Found on the network', import: 'Came from a spreadsheet' };

export function CableCard({ id }: { id: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const change = useSite((x) => x.change);
  const canEdit = useCanEdit();
  const [flagging, setFlagging] = useState(false);
  const c = lookup(site).cable.get(id);
  if (!c) return null;
  const of = { type: 'cable', id } as const;
  const run = wholeRun(site, { cableId: id });
  const stops = dependsOnCable(site, id);
  const now = [c.a, c.b].flatMap((e) => (e.type === 'port' ? [portLive(site, live, e.deviceId, e.portId)] : [])).find((p) => p.state === 'up');
  const speed = speedText(now?.port?.speed ?? null);
  const watts = now?.powering ? wattsText(now.port?.watts ?? null) || 'On, but the switch doesn’t say how much' : wattsText(c.watts);
  const remove = () => void change([{ op: 'cable.remove', id }], 'Cable removed');
  return (
    <Card subject={id} icon={<Swatch color={c.color} />} title={c.label ? `Cable ${c.label}` : leadWords(c.kind, c.color)} sub={`${describeEnd(site, c.a)} to ${describeEnd(site, c.b)}`}
      menu={<MoreMenu of={of} flagged={c.status === 'flagged'} onFlag={() => setFlagging(true)} onRemove={remove} removeWords="Remove this cable"><MenuItem icon={<Pencil size={16} />} onSelect={() => openEditor({ type: 'cable', id })}>Edit the cable</MenuItem></MoreMenu>}>
      <Checked status={c.status} flag={c.flag} flagging={flagging} onDone={() => setFlagging(false)} onSet={(patch) => void change([{ op: 'cable.update', id, patch }], patch.status === 'flagged' ? 'Flagged' : 'Marked as checked')} />
      <WorthOn targets={[of]} run={run} />
      <Section title="The whole run"><RunView run={run} /></Section>
      <Section>
        <Facts>
          <Fact name="Type">{CABLE_KINDS[c.kind]}</Fact>
          <Fact name="Colour"><Swatch color={c.color} named /></Fact>
          <Fact name="Length">{c.meters != null && `${c.meters} m`}</Fact>
          <Fact name="Speed">{speed ? `${speed} right now` : speedText(c.speed)}</Fact>
          <Fact name="Power">{watts}</Fact>
          <Fact name="How we know">{ORIGIN[c.origin]}</Fact>
          <Fact name="Notes">{c.notes && <span className={s.notes}>{c.notes}</span>}</Fact>
        </Facts>
        <div className={s.buttons}><Find to={of} />{canEdit && <Button size="small" onClick={() => openEditor({ type: 'cable', id })}>Edit</Button>}</div>
      </Section>
      {stops.length > 0 && <Section title={`Pull it out and ${stops.length === 1 ? 'one thing loses' : `${count(stops.length, 'thing')} lose`} the internet`}><StopsList ids={stops} /></Section>}
      <Photos on={{ type: 'cable', cableId: id }} />
    </Card>
  );
}
