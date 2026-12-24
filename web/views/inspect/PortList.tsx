// Every port on a device and what is on its far end. Free ports are counted, and listed when asked for.
import { useContext, useMemo, useState } from 'react';
import { bareJack, portLive, portsInUse, spareOn, spareWords } from '../../../shared/live.ts';
import { sideToPlug } from '../../../shared/joins.ts';
import { portLight } from '../../../shared/light.ts';
import { endKey, isPanel, lookup, portName, portsOf, templateOf } from '../../../shared/lookup.ts';
import type { Device } from '../../../shared/schema.ts';
import { farEnd, wholeRun } from '../../../shared/trace.ts';
import { count, isPowerPort, speedText, wattsText } from '../../../shared/words.ts';
import { sameTarget } from '../../app/where.ts';
import { useSite } from '../../app/site.tsx';
import { plugOf } from '../../draw/lead.ts';
import { Socket } from '../../draw/Socket.tsx';
import { Button, Tape } from '../../ui/index.ts';
import s from './inspect.module.css';
import { PickPort } from './pick-port.ts';

export function PortList({ d, power = false }: { d: Device; /** List the power outlets instead of the network ports. */ power?: boolean }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const select = useSite((x) => x.select);
  const joining = useContext(PickPort);
  const [open, setOpen] = useState<boolean | null>(null);
  const all = open ?? joining !== null; // a free port is what somebody with a cable in their hand is after
  const rows = useMemo(() => {
    const l = lookup(site);
    const panel = isPanel(d);
    const using = new Set(portsInUse(site, live, d).used.map((p) => p.id));
    return [...portsOf(templateOf(site, d)).values()].filter((p) => (power ? p.kind === 'outlet' : !isPowerPort(p.kind))).map((p) => {
      const cable = l.cableAt.get(endKey(d.id, p.id)) ?? (panel ? l.cableAt.get(endKey(d.id, p.id, 'back')) : undefined);
      const far = panel ? bothEnds(d.id, p.id) : farEnd(site, { deviceId: d.id, portId: p.id });
      const now = portLive(site, live, d.id, p.id);
      const bare = cable ? null : bareJack(site, live, { deviceId: d.id, portId: p.id });
      return {
        id: p.id, name: portName(site, d.id, p.id), kind: p.kind, cable, used: !!cable || using.has(p.id),
        title: far.title || bare?.title, detail: far.detail || (bare?.state === 'seen' ? 'No cable is recorded' : ''),
        light: panel || power ? null : portLight(site, live, d.id, p.id),
        speed: now.state === 'up' ? speedText(now.port?.speed ?? null) : '', watts: now.powering ? wattsText(now.port?.watts ?? null) : '',
      };
    });
    /** A panel jack has a lead on each side, so both ends are worth saying. */
    function bothEnds(deviceId: string, portId: string): { title: string; detail: string } {
      const run = wholeRun(site, { deviceId, portId });
      const first = run.steps[0];
      const from = first?.type === 'port' && first.deviceId !== deviceId ? `${l.device.get(first.deviceId)?.name} port ${portName(site, first.deviceId, first.portId)}` : '';
      const back = farEnd(site, { deviceId, portId, side: 'back' });
      const front = farEnd(site, { deviceId, portId, side: 'front' });
      return { title: back.title || front.title, detail: from && back.title ? `from ${from}` : '' };
    }
  }, [site, live, d, power]);
  const used = rows.filter((r) => r.used);
  const left = rows.length - used.length;
  const free = power ? count(left, 'free outlet') : spareWords(spareOn(site, live, d)) || count(left, 'unused port');
  const shown = all || !used.length ? rows : used;
  return (
    <>
      <ul className={s.ports}>
        {shown.map((r) => {
          const at = { type: 'port', deviceId: d.id, portId: r.id } as const;
          const on = joining ? joining.from?.deviceId === d.id && joining.from.portId === r.id : sameTarget(selected, at);
          return (
            <li key={r.id}>
              <button type="button" className={s.port} data-on={on || undefined} data-free={!r.used || undefined} aria-current={on || undefined} onClick={() => (joining ? joining.pick({ ...at, side: sideToPlug(site, at) }) : select(at))}>
                <Socket kind={r.kind} plug={plugOf(r.cable)} light={r.light?.light} />
                <Tape>{r.name}</Tape>
                <span className={s.rowText}><span className={s.rowTitle}>{r.title}</span>{r.detail && <span className={s.rowDetail}>{r.detail}</span>}{r.light && <span className="only-read-aloud">{r.light.words}</span>}</span>
                {(r.speed || r.watts) && <span className={`${s.rowEnd} num`}>{r.speed}{r.watts && <span>{r.watts}</span>}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {left > 0 && used.length > 0 && (
        <div className={s.free}>
          <span className="quiet">{free}</span>
          <Button size="small" look="plain" onClick={() => setOpen(!all)}>{all ? 'Hide' : 'Show'} {left === 1 ? 'it' : 'them'}</Button>
        </div>
      )}
    </>
  );
}
