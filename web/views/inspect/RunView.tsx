// A cable run drawn as what it is: jack, lead, jack, lead, jack, in the leads' real colours.
import { CircleHelp, Globe, MapPin, Repeat } from 'lucide-react';
import type { ReactNode } from 'react';
import { portLight } from '../../../shared/light.ts';
import { sameTarget } from '../../app/where.ts';
import { useSite } from '../../app/site.tsx';
import { endKey, isPanel, lookup, portInfo, portName, whereIs } from '../../../shared/lookup.ts';
import type { Cable } from '../../../shared/schema.ts';
import { networkMap, pathToInternet, type Run } from '../../../shared/trace.ts';
import { DEVICE_KINDS, capital, leadWords } from '../../../shared/words.ts';
import { leadStyle, plugOf } from '../../draw/lead.ts';
import { Socket } from '../../draw/Socket.tsx';
import { DeviceIcon, Tape } from '../../ui/index.ts';
import s from './run.module.css';

/** 'Yellow Cat 6, 2 m' or 'Black power lead, 1.5 m' */
export const cableWords = (c: Cable): string => [leadWords(c.kind, c.color), c.meters != null && `${c.meters} m`].filter(Boolean).join(', ');

const Stop = ({ mark, on, onClick, children, detail }: { mark: ReactNode; on?: boolean; onClick?: () => void; children: ReactNode; detail?: ReactNode }) => {
  const inside = <><span className={s.mark}>{mark}</span><span className={s.words}><span className={s.name}>{children}</span>{detail && <span className={s.detail}>{detail}</span>}</span></>;
  return <li className={s.stop} data-on={on || undefined}>{onClick ? <button type="button" onClick={onClick} aria-current={on || undefined}>{inside}</button> : <div>{inside}</div>}</li>;
};

const Lead = ({ color, on, onClick, children }: { color: string | null; on?: boolean; onClick?: () => void; children?: ReactNode }) => (
  <li className={s.lead} data-on={on || undefined} style={leadStyle(color)}>
    {children ? <button type="button" onClick={onClick} aria-current={on || undefined}><span className={s.line} /><span className={s.leadWords}>{children}</span></button> : <span className={s.line} />}
  </li>
);

/** Every jack and lead along a run, in order. Each can be chosen. */
export function RunView({ run }: { run: Run }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const select = useSite((x) => x.select);
  const l = lookup(site);
  const last = run.steps.at(-1);
  const stops = run.steps.filter((st, i) => {
    const before = run.steps[i - 1];
    return !(st.type === 'port' && before?.type === 'port' && before.deviceId === st.deviceId && before.portId === st.portId); // front and back of the same panel jack
  });
  return (
    <ol className={s.run}>
      {stops.map((st, i) => {
        if (st.type === 'cable') {
          const c = l.cable.get(st.cableId);
          return c && <Lead key={c.id} color={c.color} on={sameTarget(selected, { type: 'cable', id: c.id })} onClick={() => select({ type: 'cable', id: c.id })}>{cableWords(c)}{c.label && <Tape look={c.status === 'flagged'}>{c.label}</Tape>}</Lead>;
        }
        const d = l.device.get(st.deviceId);
        if (!d) return null;
        const panel = isPanel(d);
        const cable = l.cableAt.get(endKey(st.deviceId, st.portId, st.side)) ?? l.cableAt.get(endKey(st.deviceId, st.portId, st.side === 'front' ? 'back' : 'front'));
        const at = { type: 'port', deviceId: d.id, portId: st.portId } as const;
        return (
          <Stop key={`${st.deviceId}/${st.portId}/${i}`} mark={<Socket kind={portInfo(site, d.id, st.portId)?.kind ?? 'rj45'} plug={plugOf(cable)} light={panel ? null : portLight(site, live, d.id, st.portId).light} />} on={sameTarget(selected, at)} onClick={() => select(at)} detail={panel ? undefined : whereIs(site, d)}>
            {d.name} <Tape>{portName(site, d.id, st.portId)}</Tape>
          </Stop>
        );
      })}
      {run.end.type === 'place' && <Stop mark={<MapPin size={18} />}>{run.end.text}</Stop>}
      {run.end.type === 'internet' && <Stop mark={<Globe size={18} />} detail="The internet">{run.end.text}</Stop>}
      {run.end.type === 'loop' && <Stop mark={<Repeat size={18} />}>Goes round in a circle</Stop>}
      {run.end.type === 'open' && last?.type === 'port' && isPanel(l.device.get(last.deviceId)) && run.cables.length > 0 && <Stop mark={<CircleHelp size={18} />} detail="Nobody has written down where this goes next">The trail stops here</Stop>}
    </ol>
  );
}

/** The way from a device back to the internet, one device at a time. */
export function PathView({ deviceId }: { deviceId: string }) {
  const site = useSite((x) => x.site);
  const select = useSite((x) => x.select);
  const l = lookup(site);
  const map = networkMap(site);
  const path = pathToInternet(site, deviceId);
  return (
    <ol className={s.run} data-path>
      {path.stops.flatMap((st, i) => {
        const d = l.device.get(st.deviceId);
        if (!d) return [];
        const up = map.way.get(st.deviceId)?.link.cables ?? map.entries.get(st.deviceId)?.cables ?? [];
        const c = l.cable.get(up[0] ?? '');
        const ways = [st.down && `in on port ${portName(site, d.id, st.down)}`, st.up && i < path.stops.length - 1 && `out on port ${portName(site, d.id, st.up)}`].filter(Boolean).join(', ');
        const kind = DEVICE_KINDS[d.kind].one;
        return [
          <Stop key={d.id} mark={<DeviceIcon kind={d.kind} size={18} />} onClick={i > 0 ? () => select({ type: 'device', id: d.id }) : undefined} detail={i > 0 ? capital(ways) : kind !== d.name && kind}>{d.name}</Stop>,
          c && <Lead key={`${d.id}-up`} color={c.color} />,
        ];
      })}
      <Stop mark={<Globe size={18} />}>{path.service || 'The internet'}</Stop>
    </ol>
  );
}
