// A cable run drawn as what it is: jack, lead, jack, lead, jack, in the leads' real colours.
import { CircleHelp, Globe, MapPin, Repeat } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { portLight, type Light } from '../../../shared/light.ts';
import { sameTarget } from '../../app/where.ts';
import { useSite } from '../../app/site.tsx';
import { endKey, isPanel, lookup, portName, whereIs } from '../../../shared/lookup.ts';
import type { Cable } from '../../../shared/schema.ts';
import { networkMap, pathToInternet, type Run } from '../../../shared/trace.ts';
import { CABLE_KINDS, DEVICE_KINDS, jacketName } from '../../../shared/words.ts';
import { DeviceIcon, Tape } from '../../ui/index.ts';
import s from './run.module.css';

/** 'Yellow Cat 6, 2 m' */
export const cableWords = (c: Cable): string => [`${jacketName(c.color)} ${CABLE_KINDS[c.kind]}`, c.meters != null && `${c.meters} m`].filter(Boolean).join(', ');

/** A small jack: what is plugged in, and its light. */
export function Jack({ plug, light }: { plug: string | null; light?: Light | null }) {
  return (
    <svg viewBox="0 0 22 20" width={22} height={20} className={s.jack} aria-hidden="true">
      <rect x="1" y="1" width="20" height="14.500" rx="2" className={s.hole} />
      <path d="M7.500 1.500h7v2h-7z" className={s.notch} />
      {plug && <rect x="4" y="4.200" width="14" height="9" rx="1.200" fill={plug} className={s.plug} />}
      {light && <rect x="15" y="17" width="6" height="3" rx="0.800" className={s.led} data-light={light} />}
    </svg>
  );
}

const Stop = ({ mark, on, onClick, children, detail }: { mark: ReactNode; on?: boolean; onClick?: () => void; children: ReactNode; detail?: ReactNode }) => {
  const inside = <><span className={s.mark}>{mark}</span><span className={s.words}><span className={s.name}>{children}</span>{detail && <span className={s.detail}>{detail}</span>}</span></>;
  return <li className={s.stop} data-on={on || undefined}>{onClick ? <button type="button" onClick={onClick} aria-current={on || undefined}>{inside}</button> : <div>{inside}</div>}</li>;
};

const Lead = ({ color, on, onClick, children }: { color: string; on?: boolean; onClick?: () => void; children?: ReactNode }) => (
  <li className={s.lead} data-on={on || undefined} style={{ '--c': color } as CSSProperties}>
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
          <Stop key={`${st.deviceId}/${st.portId}/${i}`} mark={<Jack plug={cable?.color ?? null} light={panel ? null : portLight(site, live, d.id, st.portId).light} />} on={sameTarget(selected, at)} onClick={() => select(at)} detail={panel ? undefined : whereIs(site, d)}>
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
        const up = map.parent.get(st.deviceId)?.link.cables ?? map.entries.get(st.deviceId)?.cables ?? [];
        const c = l.cable.get(up[0] ?? '');
        const ways = [st.down && `in on port ${portName(site, d.id, st.down)}`, st.up && i < path.stops.length - 1 && `out on port ${portName(site, d.id, st.up)}`].filter(Boolean).join(', ');
        const kind = DEVICE_KINDS[d.kind].one;
        return [
          <Stop key={d.id} mark={<DeviceIcon kind={d.kind} size={18} />} onClick={i > 0 ? () => select({ type: 'device', id: d.id }) : undefined} detail={i > 0 ? ways.charAt(0).toUpperCase() + ways.slice(1) : kind !== d.name && kind}>{d.name}</Stop>,
          c && <Lead key={`${d.id}-up`} color={c.color} />,
        ];
      })}
      <Stop mark={<Globe size={18} />}>{path.service || 'The internet'}</Stop>
    </ol>
  );
}
