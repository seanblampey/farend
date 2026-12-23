// Every port on a device and what is on its far end. Free ports are counted, and listed when asked for.
import { useMemo, useState } from 'react';
import { portLive } from '../../../shared/live.ts';
import { portLight } from '../../../shared/light.ts';
import { endKey, isPanel, lookup, portName, portsOf, templateOf } from '../../../shared/lookup.ts';
import type { Device } from '../../../shared/schema.ts';
import { farEnd, wholeRun } from '../../../shared/trace.ts';
import { count, isPowerPort, speedText, wattsText } from '../../../shared/words.ts';
import { sameTarget } from '../../app/where.ts';
import { useSite } from '../../app/site.tsx';
import { Button, Tape } from '../../ui/index.ts';
import s from './inspect.module.css';
import { Jack } from './RunView.tsx';

export function PortList({ d, power = false }: { d: Device; /** List the power outlets instead of the network ports. */ power?: boolean }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const select = useSite((x) => x.select);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const l = lookup(site);
    const panel = isPanel(d);
    return [...portsOf(templateOf(site, d)).values()].filter((p) => (power ? p.kind === 'outlet' : !isPowerPort(p.kind))).map((p) => {
      const cable = l.cableAt.get(endKey(d.id, p.id)) ?? (panel ? l.cableAt.get(endKey(d.id, p.id, 'back')) : undefined);
      const far = panel ? bothEnds(d.id, p.id) : farEnd(site, { deviceId: d.id, portId: p.id });
      const now = portLive(site, live, d.id, p.id);
      const unknown = !cable && now.state === 'up';
      return {
        id: p.id, name: portName(site, d.id, p.id), poe: p.group.poe !== 'none', cable, used: !!cable || unknown,
        title: far.title || (unknown ? now.seen[0]?.name || 'Something not in the record' : 'Free'),
        detail: far.detail || (unknown ? 'The switch can see it, but nobody has written it down' : ''),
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
  const free = rows.length - used.length;
  const freePoe = rows.filter((r) => !r.used && r.poe).length;
  const shown = all || !used.length ? rows : used;
  return (
    <>
      <ul className={s.ports}>
        {shown.map((r) => {
          const at = { type: 'port', deviceId: d.id, portId: r.id } as const;
          const on = sameTarget(selected, at);
          return (
            <li key={r.id}>
              <button type="button" className={s.port} data-on={on || undefined} data-free={!r.used || undefined} aria-current={on || undefined} onClick={() => select(at)}>
                <Jack plug={r.cable?.color ?? null} light={r.light?.light} />
                <Tape>{r.name}</Tape>
                <span className={s.rowText}><span className={s.rowTitle}>{r.title}</span>{r.detail && <span className={s.rowDetail}>{r.detail}</span>}{r.light && <span className="only-read-aloud">{r.light.words}</span>}</span>
                {(r.speed || r.watts) && <span className={`${s.rowEnd} num`}>{r.speed}{r.watts && <span>{r.watts}</span>}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {free > 0 && used.length > 0 && (
        <div className={s.free}>
          <span className="quiet">{count(free, power ? 'free outlet' : 'free port')}{freePoe > 0 && `, ${freePoe === free ? 'all' : freePoe} with PoE`}</span>
          <Button size="small" look="plain" onClick={() => setAll((x) => !x)}>{all ? 'Hide them' : 'Show them'}</Button>
        </div>
      )}
    </>
  );
}
