import { useMemo, useState } from 'react';
import { lookup } from '../../../shared/lookup.ts';
import type { Device, Site } from '../../../shared/schema.ts';
import { dependsOn } from '../../../shared/trace.ts';
import { count, listOf } from '../../../shared/words.ts';
import { DeviceIcon, PortLight } from '../../ui/index.ts';
import s from './front.module.css';

const CHOICES = ['nbn', 'firewall', 'core', 'office-switch', 'pack-switch', 'phone-front'];
const PASSIVE = new Set<Device['kind']>(['patch-panel', 'cable-manager', 'shelf', 'blank', 'pdu']);

/** Choose something to unplug, and watch the lights go out room by room. */
export function WhatStops({ site }: { site: Site }) {
  const [pick, setPick] = useState('pack-switch');
  const l = lookup(site);
  const lost = useMemo(() => new Map(CHOICES.map((id) => [id, dependsOn(site, id)])), [site]);
  const out = lost.get(pick) ?? [];
  const gone = new Set([pick, ...out]);
  const rooms = useMemo(() => site.rooms.map((room) => ({
    room, devices: site.devices.filter((d) => !PASSIVE.has(d.kind) && (d.place.type === 'room' ? d.place.roomId : l.rack.get(d.place.rackId)?.roomId) === room.id),
  })).filter((x) => x.devices.length), [site, l]);
  const name = (id: string) => l.device.get(id)?.name ?? '';
  const sentence = out.length
    ? `Unplug the ${lower(name(pick))} and ${count(out.length, 'other thing', 'other things')} ${out.length === 1 ? 'loses' : 'lose'} the internet: ${listOf(out.map(name), 4)}.`
    : `Unplug the ${lower(name(pick))} and nothing else stops, because the 4G backup modem takes over.`;
  return (
    <div className={s.stops}>
      <fieldset className={s.choices}>
        <legend className="only-read-aloud">Unplug one</legend>
        {CHOICES.map((id) => {
          const d = l.device.get(id);
          const n = lost.get(id)?.length ?? 0;
          return d && (
            <label key={id} className={s.choice}>
              <input type="radio" name="unplug" checked={pick === id} onChange={() => setPick(id)} />
              <DeviceIcon kind={d.kind} size={20} /><span>{d.name}</span><span className={`${s.howMany} num`}>{n ? `stops ${n}` : 'stops nothing'}</span>
            </label>
          );
        })}
      </fieldset>
      <div className={s.rooms}>
        {rooms.map(({ room, devices }) => (
          <section key={room.id} className={s.room}>
            <h3>{room.name}</h3>
            <ul>{devices.map((d, i) => <li key={d.id} data-out={gone.has(d.id) || undefined} style={{ '--i': i } as React.CSSProperties}><PortLight state={gone.has(d.id) ? 'off' : 'good'} label={gone.has(d.id) ? 'Stopped:' : 'Working:'} />{d.name}</li>)}</ul>
          </section>
        ))}
      </div>
      <p className={s.sentence} role="status">{sentence}</p>
    </div>
  );
}

const lower = (t: string): string => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
