import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { deviceLive } from '../../../shared/live.ts';
import { facesBack, freeSpace, lookup, templateOf, unitsHigh } from '../../../shared/lookup.ts';
import type { Device } from '../../../shared/schema.ts';
import { DEVICE_KINDS, RACK_KINDS, capital, count } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { Button, Confirm, DeviceIcon, Fact, Facts, MenuItem, PortLight, RackIcon } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { Card, Find, MoreMenu } from './Card.tsx';
import s from './inspect.module.css';
import { Row, Section } from './parts.tsx';
import { Photos } from './Photos.tsx';

const units = (from: number, to: number): string => (from === to ? `Unit ${from}` : `Units ${from} to ${to}`);

export function RackCard({ id }: { id: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const change = useSite((x) => x.change);
  const canEdit = useCanEdit();
  const [removing, setRemoving] = useState(false);
  const l = lookup(site);
  const rack = l.rack.get(id);
  if (!rack) return null;
  const of = { type: 'rack', id } as const;
  const gear = l.inRack.get(id) ?? [];
  const spaces = freeSpace(site, id);
  const free = spaces.reduce((n, x) => n + x.to - x.from + 1, 0);
  const top = (d: Device) => (d.place.type === 'rack' ? d.place.u + unitsHigh(templateOf(site, d)) - 1 : 0);
  const lines = [...gear.map((d) => ({ at: top(d), d })), ...spaces.map((x) => ({ at: x.to, space: x }))].sort((a, b) => b.at - a.at);
  return (
    <Card subject={id} icon={<RackIcon size={21} />} title={rack.name} sub={[RACK_KINDS[rack.kind].name, l.room.get(rack.roomId ?? '')?.name].filter(Boolean).join(', ')}
      menu={<MoreMenu of={of} onRemove={() => setRemoving(true)} removeWords="Remove this rack" prints={[{ sheet: 'racks', words: 'Print a rack sheet' }]}><MenuItem icon={<Pencil size={16} />} onSelect={() => openEditor({ type: 'rack', id })}>Edit the rack</MenuItem></MoreMenu>}>
      <Section>
        <Facts>
          <Fact name="Size">{count(rack.units, 'unit')} tall, {rack.inches} inch, {Math.round(rack.depth / 10)} cm deep</Fact>
          <Fact name="Space">{free ? `${count(free, 'unit')} free` : 'Full'}</Fact>
          <Fact name="Notes">{rack.notes && <span className={s.notes}>{rack.notes}</span>}</Fact>
        </Facts>
        <div className={s.buttons}><Find to={of} />{canEdit && <Button size="small" onClick={() => openEditor({ type: 'rack', id })}>Edit</Button>}{canEdit && <Button size="small" icon={<Plus size={15} />} onClick={() => openEditor({ type: 'device-new' })}>Add equipment</Button>}</div>
      </Section>
      <Section title="What’s in it, top to bottom">
        <ul className={s.rows}>
          {lines.map((x) => {
            if ('space' in x) return <li key={`free-${x.space.from}`} className={s.space}>{units(x.space.from, x.space.to)}, free</li>;
            const quiet = deviceLive(site, live, x.d.id).state === 'quiet' && x.d.watch;
            return <Row key={x.d.id} to={{ type: 'device', id: x.d.id }} icon={<DeviceIcon kind={x.d.kind} size={17} />} title={x.d.name} detail={capital([DEVICE_KINDS[x.d.kind].one !== x.d.name && DEVICE_KINDS[x.d.kind].one, facesBack(site, x.d) && 'at the back'].filter(Boolean).join(', '))} end={<>{quiet && <PortLight state="bad" label="Gone quiet" />}{x.d.place.type === 'rack' && x.d.place.u}</>} />;
          })}
        </ul>
      </Section>
      <Photos on={{ type: 'rack', rackId: id }} />
      {removing && <Confirm title={`Remove ${rack.name}?`} action="Remove the rack" onYes={() => change([{ op: 'rack.remove', id }], `${rack.name} removed`)} onClose={() => setRemoving(false)}>{gear.length ? `The ${count(gear.length, 'device')} in it will stay in the record, without a place in a rack.` : 'There is nothing in it.'} You can undo this straight away, or later from History.</Confirm>}
    </Card>
  );
}
