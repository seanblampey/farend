// A whole rack, flat on. Used on paper, on machines without 3D, on the shared page, and wherever a small picture helps.
import { useMemo } from 'react';
import type { Target } from '../../shared/live.ts';
import { deviceLive } from '../../shared/live.ts';
import { deviceLight, portLight } from '../../shared/light.ts';
import { endKey, lookup, unitAt, unitsHigh } from '../../shared/lookup.ts';
import { RACK_UNIT, RACK_WIDTH } from '../../shared/make.ts';
import type { Device, Site, SiteLive, Template } from '../../shared/schema.ts';
import { DEVICE_KINDS, capital, isRackBit } from '../../shared/words.ts';
import s from './draw.module.css';
import { Face, type Jack } from './Face.tsx';
import { boxesOf, type Side } from './flat.ts';
import { plugOf } from './lead.ts';
import { inView, type InView } from './side.ts';
import { spreadOut } from './spread.ts';

type RackDrawingProps = {
  site: Site;
  rackId: string;
  live?: SiteLive | null;
  side?: Side;
  selected?: Target | null;
  /** Cables to pick out. Everything else goes quiet. */
  followed?: string[] | null;
  /** Makes it clickable. Devices can also be reached and chosen from the keyboard. */
  onPick?: (t: Target | null) => void;
  /** Names of the gear down the right-hand side. */
  names?: boolean;
  className?: string;
};

/** What the drawing puts around the units, in millimetres: a post on each side, and the top and bottom of the frame. */
export const FRAME = { side: 22, end: 14 };
const { side: POST, end: TOP } = FRAME;

/** What to call it out loud. Adds what it is, unless its name already says so. */
const spoken = (d: Device): string => {
  const kind = DEVICE_KINDS[d.kind].one.toLowerCase();
  return d.name.toLowerCase().includes(kind) ? d.name : `${d.name}, ${kind}`;
};

/** Where a device sits in the drawing, in millimetres from the rack's top-left corner. */
function boxOf({ d, t, face }: InView, units: number, inside: number) {
  const u = d.place.type === 'rack' ? d.place.u : 1;
  const offset = d.place.type === 'rack' ? d.place.offset : 0;
  const bottom = (units - u + 1) * RACK_UNIT;
  const full = t.form === 'rack';
  // Small gear stands on the shelf plate, 4 mm up.
  const y = full ? bottom - unitsHigh(t) * RACK_UNIT + 0.4 : bottom - 4 - t.height;
  return { x: full ? (inside - t.width) / 2 : face === 'front' ? offset : inside - offset - t.width, y };
}

/** The line around what is chosen, and around where the keyboard is. Rack gear is drawn right up against whatever is above and below it, so there it goes just inside the edges. */
function frameOf(t: Template) {
  const inset = t.form === 'rack' ? 1.7 : -2.6;
  return { x: inset, y: inset, width: t.width - 2 * inset, height: t.height - 2 * inset };
}

export function RackDrawing({ site, rackId, live = null, side = 'front', selected = null, followed = null, onPick, names = false, className }: RackDrawingProps) {
  const l = lookup(site);
  const rack = l.rack.get(rackId);
  const chosen = useMemo(() => (followed ? new Set(followed) : null), [followed]);
  const gear = useMemo(() => {
    if (!rack) return [];
    return inView(site, rackId, side).map((x) => ({ ...x, ...boxOf(x, rack.units, RACK_WIDTH[rack.inches]) }));
  }, [rack, rackId, side, site]);
  if (!rack) return null;
  const inside = RACK_WIDTH[rack.inches];
  const tall = rack.units * RACK_UNIT;
  const namesWide = names ? 250 : 0;
  const total = inside + 2 * POST + namesWide;

  const jackOf = ({ d, face }: InView) => (portId: string): Jack => {
    const panel = d.kind === 'patch-panel';
    const cable = l.cableAt.get(endKey(d.id, portId, panel && face === 'rear' ? 'back' : 'front'));
    const isIt = selected?.type === 'port' && selected.deviceId === d.id && selected.portId === portId;
    const lit = !panel && DEVICE_KINDS[d.kind].steady && d.kind !== 'pdu' && d.kind !== 'ups';
    return {
      plug: plugOf(cable), light: lit ? portLight(site, live, d.id, portId).light : null,
      state: isIt ? 'selected' : chosen ? (cable && chosen.has(cable.id) ? 'followed' : 'dim') : null,
    };
  };
  const onPath = chosen && new Set([...chosen].flatMap((id) => { const c = l.cable.get(id); return c ? [c.a, c.b].flatMap((e) => (e.type === 'port' ? [e.deviceId] : [])) : []; }));

  /** Middle of a jack in the drawing, for the leads drawn over the top. A panel's lead only shows from the side it goes in. */
  const jackAt = ({ deviceId, portId, side: end }: { deviceId: string; portId: string; side: 'front' | 'back' }) => {
    const g = gear.find((x) => x.d.id === deviceId);
    if (!g || (g.d.kind === 'patch-panel' && end !== (g.face === 'front' ? 'front' : 'back'))) return null;
    const b = boxesOf(g.t, g.face).find((x) => x.id === portId);
    return b ? { x: POST + g.x + b.x + b.w / 2, y: TOP + g.y + b.y + b.h / 2 } : null;
  };
  const leads = [...(chosen ?? [])].flatMap((id) => {
    const c = l.cable.get(id);
    if (c?.a.type !== 'port' || c.b.type !== 'port') return [];
    const [a, b] = [jackAt(c.a), jackAt(c.b)];
    return a && b ? [{ id, d: leadPath(a, b) }] : [];
  });

  const named = names ? spreadOut(gear.filter((g) => !isRackBit(g.d.kind)).map((g) => ({ g, at: TOP + g.y + g.t.height / 2 })).sort((a, b) => a.at - b.at || a.g.x - b.g.x), 28, TOP + 10, TOP + tall - 6) : [];
  return (
    <svg viewBox={`0 0 ${total} ${tall + TOP * 2}`} className={`${s.rack} ${className ?? ''}`} role={onPick ? 'group' : 'img'} aria-label={`${rack.name}, ${side === 'front' ? 'from the front' : 'from behind'}`} onClick={onPick && (() => onPick(null))}>
      <rect x={0} y={0} width={inside + 2 * POST} height={tall + TOP * 2} rx={5} className={s.post} />
      <rect x={POST} y={TOP} width={inside} height={tall} className={s.back} />
      {Array.from({ length: rack.units }, (_, i) => (
        <g key={i}>
          {i > 0 && <path d={`M${POST} ${TOP + i * RACK_UNIT}h${inside}`} className={s.gap} />}
          <text x={POST / 2} y={TOP + (i + 0.5) * RACK_UNIT + 3.2} className={s.unit}>{rack.units - i}</text>
        </g>
      ))}
      {gear.map(({ d, t, face, x, y }) => (
        <g key={d.id} transform={`translate(${POST + x} ${TOP + y})`} className={s.device} data-click={onPick ? true : undefined} data-dim={(onPath && !onPath.has(d.id)) || undefined}
          data-on={(selected?.type === 'device' && selected.id === d.id) || undefined} role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined}
          aria-label={onPick ? spoken(d) : undefined}
          onClick={onPick && ((e) => { e.stopPropagation(); onPick({ type: 'device', id: d.id }); })}
          onKeyDown={onPick && ((e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick({ type: 'device', id: d.id }); } })}>
          <Face template={t} side={face} jack={jackOf({ d, t, face })} name={d.name} kind={d.kind} lamp={deviceLight(site, live, d.id).light} onPort={onPick && ((portId) => onPick({ type: 'port', deviceId: d.id, portId }))} />
          {onPick && [s.frameEdge, s.frame].map((look) => <rect key={look} {...frameOf(t)} rx={2.4} className={look} />)}
        </g>
      ))}
      {leads.map((k) => <g key={k.id} pointerEvents="none"><path d={k.d} className={s.leadEdge} strokeWidth={7.4} /><path d={k.d} className={s.lead} stroke="var(--jacket)" strokeWidth={5} /></g>)}
      {named.map(({ g, at, y }) => {
        const quiet = live && deviceLive(site, live, g.d.id).state === 'quiet';
        const left = inside + 2 * POST;
        return (
          <g key={g.d.id}>
            <path d={`M${left - POST + 2} ${at}H${left + 6}L${left + 16} ${y}`} className={s.pointer} />
            {quiet && <rect x={left + 21} y={y - 9} width={8} height={5} rx={1} className={s.watchBad} />}
            <text x={left + (quiet ? 34 : 21)} y={y - 1.5} className={s.names}>{clip(g.d.name, quiet ? 30 : 32)}</text>
            <text x={left + 21} y={y + 9.5} className={`${s.namesMore} num`}>{[capital(unitAt(site, g.d)), g.d.ip].filter(Boolean).join(', ')}</text>
          </g>
        );
      })}
    </svg>
  );
}

const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** A lead hanging between two jacks. */
function leadPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const sag = 16 + Math.min(40, Math.abs(a.x - b.x) * 0.12);
  const [p, q] = a.y <= b.y ? [a, b] : [b, a];
  return `M${p.x} ${p.y}C${p.x} ${p.y + sag} ${q.x} ${Math.max(p.y, q.y - sag * 1.6)} ${q.x} ${q.y}`;
}
