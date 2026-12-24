// What the mouse is over, in a few words, right beside it.
import type { CSSProperties, ReactNode } from 'react';
import { whyNotConnect } from '../../../shared/joins.ts';
import { bareJack, deviceLive } from '../../../shared/live.ts';
import { portLight } from '../../../shared/light.ts';
import { aboutDevice, describeEnd, endKey, isPanel, lookup, portInfo, portName, portsOf, templateOf } from '../../../shared/lookup.ts';
import type { Cable } from '../../../shared/schema.ts';
import { farEnd } from '../../../shared/trace.ts';
import { capital, isPowerPort } from '../../../shared/words.ts';
import { useSite } from '../../app/site.tsx';
import type { Hover3D, Jack3D } from '../../three/types.ts';
import { DeviceIcon, PortLight, State, Swatch, Tape } from '../../ui/index.ts';
import { cableWords } from '../inspect/RunView.tsx';
import s from './rack.module.css';

const CableLine = ({ c }: { c: Cable }) => <span className={s.tipLine}><Swatch color={c.color} />{cableWords(c)}{c.label && <Tape look={c.status === 'flagged'}>{c.label}</Tape>}</span>;

type HoverCardProps = { hover: NonNullable<Hover3D>; width: number; height: number; connecting: boolean; /** Where the cable in the hand starts, while connecting. */ from?: Jack3D | null };
export function HoverCard({ hover, width, height, connecting, from = null }: HoverCardProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const l = lookup(site);
  const p = hover.pick;
  let inside: ReactNode = null;
  if (p.type === 'port') {
    const d = l.device.get(p.deviceId);
    const info = portInfo(site, p.deviceId, p.portId);
    if (!d || !info) return null;
    const c = l.cableAt.get(endKey(p.deviceId, p.portId, p.side));
    const far = farEnd(site, { deviceId: p.deviceId, portId: p.portId, side: p.side });
    const light = isPanel(d) || isPowerPort(info.kind) ? null : portLight(site, live, p.deviceId, p.portId);
    const bare = !c && light ? bareJack(site, live, { deviceId: p.deviceId, portId: p.portId }) : null;
    const start = from?.deviceId === p.deviceId && from.portId === p.portId && from.side === p.side;
    const no = from && !start && !c ? whyNotConnect(site, from, p) : null;
    const title = start ? 'Your cable starts here' : far.title || (bare && bare.state !== 'free' ? bare.title : connecting && !no ? 'Free, pick it to plug in here' : 'Free');
    inside = (
      <>
        <span className={s.tipTop}><Tape>{portName(site, p.deviceId, p.portId)}</Tape>{d.name}{isPanel(d) && p.side === 'back' && ', at the back'}</span>
        <strong>{title}</strong>
        {(start || no) && <span className={s.tipLine}>{no ?? 'Pick it again to let go'}</span>}
        {(far.detail || bare?.state === 'seen') && <span className={s.tipLine}>{far.detail ? capital(far.detail) : 'No cable is recorded'}</span>}
        {c && <CableLine c={c} />}
        {light && (light.light !== 'off' || c) && <span className={s.tipLine}><PortLight state={light.light} />{light.words}</span>}
      </>
    );
  } else if (p.type === 'device') {
    const d = l.device.get(p.deviceId);
    if (!d) return null;
    const { state } = deviceLive(site, live, d.id);
    const ports = portsOf(templateOf(site, d)).size;
    inside = (
      <>
        <strong className={s.tipName}><DeviceIcon kind={d.kind} size={16} />{d.name}</strong>
        <span className={s.tipLine}>{aboutDevice(site, d)}</span>
        {state === 'up' && <State tone="good">On the network</State>}
        {state === 'quiet' && <State tone={d.watch ? 'bad' : 'plain'}>Gone quiet</State>}
        {d.status === 'flagged' && <span className={s.tipLine}><Tape look>{d.flag || 'Flagged for a look'}</Tape></span>}
        {connecting && <span className={s.tipLine}>{!ports ? 'It has no ports' : !p.close ? 'Pick it to come closer to its ports' : ports === 1 ? 'Pick its port' : 'Pick one of its ports'}</span>}
      </>
    );
  } else if (p.type === 'cable') {
    const c = l.cable.get(p.cableId);
    if (!c) return null;
    inside = <><CableLine c={c} /><strong>{describeEnd(site, c.a)}</strong><span>to {describeEnd(site, c.b)}</span></>;
  } else if (p.type === 'space') {
    inside = <><strong>Unit {p.u} is free</strong><span className={s.tipLine}>Pick it to add something here</span></>;
  } else return null;
  const style = { '--x': `${hover.x}px`, '--y': `${hover.y}px` } as CSSProperties;
  return <div className={s.tip} style={style} data-left={hover.x > width - 330 || undefined} data-up={hover.y > height - 190 || undefined} aria-hidden="true">{inside}</div>;
}
