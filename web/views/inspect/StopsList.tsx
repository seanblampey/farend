import { useState } from 'react';
import { lookup } from '../../../shared/lookup.ts';
import { useSite } from '../../app/site.tsx';
import { Button } from '../../ui/index.ts';
import s from './inspect.module.css';
import { Jump } from './parts.tsx';

/** What would lose the internet, by room, so it's clear who will come knocking. */
export function StopsList({ ids }: { ids: string[] }) {
  const site = useSite((x) => x.site);
  const [all, setAll] = useState(ids.length <= 12);
  const l = lookup(site);
  const rooms = new Map<string, { id: string; name: string }[]>();
  for (const id of ids) {
    const d = l.device.get(id);
    if (!d) continue;
    const place = d.place;
    const room = place.type === 'rack' ? l.rack.get(place.rackId)?.name ?? '' : l.room.get(place.roomId ?? '')?.name ?? 'Somewhere else';
    rooms.set(room, [...(rooms.get(room) ?? []), { id, name: d.name }]);
  }
  const list = [...rooms].sort((a, b) => b[1].length - a[1].length);
  return (
    <>
      <dl className={s.rooms}>
        {(all ? list : list.slice(0, 3)).map(([room, things]) => (
          <div key={room}><dt>{room}</dt><dd>{things.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Jump to={{ type: 'device', id: x.id }}>{x.name}</Jump></span>)}</dd></div>
        ))}
      </dl>
      {!all && list.length > 3 && <Button size="small" look="plain" onClick={() => setAll(true)}>Show all {ids.length}</Button>}
    </>
  );
}
