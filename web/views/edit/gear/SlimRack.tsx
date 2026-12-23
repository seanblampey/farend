// A rack drawn small and plain, straight on. Says at a glance what kind it is, what is in it and which units are open.
import { useMemo, type CSSProperties, type ReactNode, type Ref } from 'react';
import { endKey, lookup, templateOf, unitsHigh } from '../../../../shared/lookup.ts';
import { RACK_UNIT, RACK_WIDTH } from '../../../../shared/make.ts';
import type { DeviceKind, Rack, Site, Template } from '../../../../shared/schema.ts';
import { Face } from '../../../draw/Face.tsx';
import s from './slim.module.css';
import type { RackSide } from './spots.ts';

/** Millimetres around the inside of the rack: the posts down each side, the rails above and below, and room for feet and brackets. */
export const POST = 40;
export const TOP = 14;
const ROOM = 22;

export const drawingOf = (rack: Pick<Rack, 'units' | 'inches'>) => {
  const inside = RACK_WIDTH[rack.inches];
  const tall = rack.units * RACK_UNIT;
  const [width, height] = [inside + 2 * POST + 2 * ROOM, tall + 2 * TOP + 2 * ROOM];
  return { inside, tall, width, height, left: ROOM + POST, top: ROOM + TOP };
};

/** Top-left corner of a piece of equipment, in millimetres from the top-left of the inside of the rack. */
export function cornerOf(rack: Pick<Rack, 'units' | 'inches'>, t: Template, at: { u: number; offset: number }, side: RackSide): { x: number; y: number } {
  const inside = RACK_WIDTH[rack.inches];
  const bottom = (rack.units - at.u + 1) * RACK_UNIT;
  if (t.form === 'rack') return { x: (inside - t.width) / 2, y: bottom - unitsHigh(t) * RACK_UNIT + 0.4 };
  return { x: side === 'front' ? at.offset : inside - at.offset - t.width, y: bottom - 4 - t.height };
}

/** What the drawing has to show. While someone tries a size that is too small some gear sticks out, and that is worth seeing. */
function extentOf(site: Site, rack: Rack, side: RackSide): { x: number; y: number; w: number; h: number } {
  const { width, height, left, top } = drawingOf(rack);
  const boxes = (lookup(site).inRack.get(rack.id) ?? []).flatMap((d) => {
    const t = templateOf(site, d);
    return d.place.type === 'rack' ? [{ ...cornerOf(rack, t, d.place, side), w: t.width }] : [];
  });
  const [x, y] = [Math.min(0, ...boxes.map((b) => left + b.x)), Math.min(0, ...boxes.map((b) => top + b.y))];
  return { x, y, w: Math.max(width, ...boxes.map((b) => left + b.x + b.w)) - x, h: height - y };
}

type SlimRackProps = {
  site: Site;
  /** Need not be in the site yet. */
  rack: Rack;
  side?: RackSide;
  /** Units to show as open. Leave out to show every empty one the same. */
  open?: Set<number>;
  /** A device to leave out, because it is being moved. */
  without?: string;
  /** Drawn over the top, in millimetres from the top-left of the inside. */
  children?: ReactNode;
  ref?: Ref<SVGSVGElement>;
  className?: string;
  label?: string;
};

export function SlimRack({ site, rack, side = 'front', open, without = '', children, ref, className, label }: SlimRackProps) {
  const { inside, tall, left, top } = drawingOf(rack);
  const all = useMemo(() => extentOf(site, rack, side), [site, rack, side]);
  // Redrawing every port each time the mouse moves would be slow, so the gear is kept between draws.
  const gear = useMemo(() => {
    const l = lookup(site);
    const here = (l.inRack.get(rack.id) ?? []).filter((d) => d.id !== without && d.place.type === 'rack');
    const jackSide = side === 'front' ? 'front' : 'back';
    return [...here].sort((a, b) => Number(b.kind === 'shelf') - Number(a.kind === 'shelf')).map((d) => {
      const t = templateOf(site, d);
      if (d.place.type !== 'rack') return null;
      const { x, y } = cornerOf(rack, t, d.place, side);
      // Bolted to the other side of the rack: it is not in the way, but it is good to know it is there.
      if (d.place.side !== side) return <rect key={d.id} x={x + 1} y={y + 1} width={t.width - 2} height={t.height - 2} rx={2} className={s.behind} />;
      const panel = d.kind === 'patch-panel';
      return (
        <g key={d.id} transform={`translate(${x} ${y})`} className={s.gear}>
          <Face template={t} name={d.name} jack={(portId) => ({ plug: l.cableAt.get(endKey(d.id, portId, panel ? jackSide : 'front'))?.color ?? null, light: null })} />
        </g>
      );
    });
  }, [site, rack, side, without]);
  const boards = useMemo(() => boardsOf(site, rack), [site, rack]);
  return (
    <svg ref={ref} viewBox={`${all.x} ${all.y} ${all.w} ${all.h}`} style={{ '--shape': all.w / all.h } as CSSProperties} className={`${s.slim} ${className ?? ''}`} data-kind={rack.kind} data-choosing={open ? true : undefined} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <Frame rack={rack} />
      <g transform={`translate(${left} ${top})`}>
        {Array.from({ length: rack.units }, (_, i) => {
          const u = rack.units - i;
          const isOpen = !open || open.has(u);
          return (
            <g key={u} data-open={isOpen || undefined}>
              {isOpen && open && <rect x={0} y={i * RACK_UNIT} width={inside} height={RACK_UNIT} className={s.open} />}
              {i > 0 && <path d={`M0 ${i * RACK_UNIT}h${inside}`} className={s.line} />}
              <text x={-POST / 2} y={(i + 0.5) * RACK_UNIT + 8.8} className={s.unit}>{u}</text>
            </g>
          );
        })}
        {rack.kind === 'shelf' && boards.map((u) => <rect key={u} x={-POST / 2} y={(rack.units - u + 1) * RACK_UNIT - 3.6} width={inside + POST} height={4.4} className={s.board} />)}
        {gear}
        {children}
        <rect x={0} y={0} width={inside} height={tall} className={s.edge} />
      </g>
    </svg>
  );
}

/** Shelves have a board under whatever stands on them, and at the bottom. Empty ones get a few, so they still look like shelves. */
function boardsOf(site: Site, rack: Rack): number[] {
  const held = (lookup(site).inRack.get(rack.id) ?? []).flatMap((d) => (d.place.type === 'rack' ? [d.place.u] : []));
  return [...new Set([1, ...(held.length ? held : Array.from({ length: Math.floor(rack.units / 4) }, (_, i) => (i + 1) * 4 + 1).filter((u) => u <= rack.units))])];
}

const PLAIN = new Set<DeviceKind>(['cable-manager', 'shelf', 'blank']);

/** The names of what is in a rack, level with each thing. Goes to the right of a SlimRack in a row, and takes its height from it. */
export function RackNames({ site, rack, side = 'front', without = '', chosen }: Pick<SlimRackProps, 'site' | 'rack' | 'side' | 'without'> & { chosen?: { name: string; u: number; high: number } | null }) {
  const { top } = drawingOf(rack);
  const all = useMemo(() => extentOf(site, rack, side), [site, rack, side]);
  const rows = useMemo(() => {
    const at = new Map<string, { u: number; high: number; names: string[] }>();
    for (const d of lookup(site).inRack.get(rack.id) ?? []) {
      if (d.id === without || d.place.type !== 'rack' || d.place.side !== side || PLAIN.has(d.kind)) continue;
      const high = unitsHigh(templateOf(site, d));
      const key = `${d.place.u}/${high}`;
      const row = at.get(key) ?? { u: d.place.u, high, names: [] };
      at.set(key, { ...row, names: [...row.names, d.name] });
    }
    return [...at.values()];
  }, [site, rack.id, side, without]);
  const level = (u: number, high: number) => ({ '--at': `${((top - all.y + (rack.units - u + 1 - high / 2) * RACK_UNIT) / all.h) * 100}%` }) as CSSProperties;
  if (!rows.length && !chosen) return null;
  const shared = chosen && rows.find((r) => r.u === chosen.u && r.high === chosen.high);
  return (
    <ul className={s.names} aria-hidden="true">
      {rows.map((r) => (
        <li key={`${r.u}/${r.high}`} style={level(r.u, r.high)} data-chosen={(chosen && r === shared) || undefined}>
          <span className="clip">{chosen && r === shared && <><b>{chosen.name}</b>, </>}{r.names.join(', ')}</span>
        </li>
      ))}
      {chosen && !shared && <li style={level(chosen.u, chosen.high)} data-chosen><b className="clip">{chosen.name}</b></li>}
    </ul>
  );
}

/** What tells a floor rack from a wall cabinet, an open frame or a few shelves. */
function Frame({ rack }: { rack: Rack }) {
  const { inside, tall, width, height } = drawingOf(rack);
  const out = { x: ROOM, y: ROOM, w: inside + 2 * POST, h: tall + 2 * TOP };
  if (rack.kind === 'open') return (
    <g className={s.metal}>
      <rect x={out.x} y={out.y} width={POST} height={out.h + ROOM - 4} rx={2} /><rect x={out.x + out.w - POST} y={out.y} width={POST} height={out.h + ROOM - 4} rx={2} />
      <rect x={out.x} y={out.y} width={out.w} height={8} rx={2} /><rect x={1} y={height - 14} width={width - 2} height={14} rx={2} />
    </g>
  );
  if (rack.kind === 'shelf') return (
    <g className={s.wood}>
      {[out.x + POST / 2 - 5, out.x + out.w - POST / 2 - 5].map((x) => <rect key={x} x={x} y={out.y} width={10} height={out.h + ROOM} rx={1.5} />)}
    </g>
  );
  return (
    <g className={s.metal}>
      {rack.kind === 'floor'
        ? [out.x + 30, out.x + out.w - 78].map((x) => <rect key={x} x={x} y={out.y + out.h - 2} width={48} height={ROOM + 2} rx={2} className={s.foot} />)
        : [out.x + 46, out.x + out.w - 96].map((x) => <g key={x}><rect x={x} y={5} width={50} height={ROOM} rx={3} className={s.foot} /><circle cx={x + 25} cy={13} r={3.6} className={s.bolt} /></g>)}
      <rect x={out.x} y={out.y} width={out.w} height={out.h} rx={rack.kind === 'floor' ? 5 : 8} />
      <rect x={out.x + POST} y={out.y + TOP} width={inside} height={tall} className={s.back} />
    </g>
  );
}
