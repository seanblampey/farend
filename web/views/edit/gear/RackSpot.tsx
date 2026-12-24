// Choose a place in a rack. Units it fits in are lit, the rest are not, and the equipment shows where it will go before it goes there.
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { GENERIC } from '../../../../shared/library/generic.ts';
import { lookup, templateOf, unitsHigh } from '../../../../shared/lookup.ts';
import { RACK_UNIT } from '../../../../shared/make.ts';
import type { Site, Template } from '../../../../shared/schema.ts';
import { Face } from '../../../draw/Face.tsx';
import { IconButton } from '../../../ui/index.ts';
import { RackNames, SlimRack, cornerOf, drawingOf } from './SlimRack.tsx';
import s from './spot.module.css';
import { besideWords, inRackPlace, sameSpot, spotAt, spotsIn, stepSpot, unitWords, whyNowhere, type RackSide, type Spot } from './spots.ts';

type Where = Pick<Spot, 'u' | 'offset'>;
type RackSpotProps = {
  site: Site;
  rackId: string;
  template: Template;
  side?: RackSide;
  /** null when it has no place yet. */
  value: Where | null;
  onChange: (at: Spot) => void;
  /** Written on the front of it while choosing. */
  name?: string;
  /** The device being moved, so it doesn't block itself. */
  self?: string;
  /** Draws a shelf under small gear that would have none. */
  shelf?: boolean;
  /** The id of the words that say what is wrong with this place, if something is. */
  wrong?: string;
};

const SHELF = GENERIC.find((t) => t.kind === 'shelf') as Template;

export function RackSpot({ site, rackId, template: t, side = 'front', value, onChange, name = '', self = '', shelf = false, wrong }: RackSpotProps) {
  const rack = lookup(site).rack.get(rackId);
  const [over, setOver] = useState<{ unit: number; spot: Spot | null } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const spots = useMemo(() => spotsIn(site, rackId, t, side, self), [site, rackId, t, side, self]);
  const high = unitsHigh(t);
  const open = useMemo(() => new Set(spots.flatMap((x) => Array.from({ length: high }, (_, i) => x.u + i))), [spots, high]);
  const u = value?.u;
  // A tall rack scrolls, so keep the chosen unit where it can be seen. On a phone the style sheet moves the drawing instead.
  useEffect(() => {
    const [box, pic] = [stage.current, svg.current];
    if (!box || !pic || !rack || u == null || box.scrollHeight <= box.clientHeight + 2) return;
    const d = drawingOf(rack);
    const middle = ((d.top + (rack.units - u + 1 - high / 2) * RACK_UNIT) / d.height) * pic.getBoundingClientRect().height;
    if (middle < box.scrollTop + 60 || middle > box.scrollTop + box.clientHeight - 60) box.scrollTop = middle - box.clientHeight / 2;
  }, [rack, u, high]);
  if (!rack) return null;

  const { inside, tall, height, top } = drawingOf(rack);
  const now = spots.find((x) => sameSpot(x, value)) ?? null;
  const at = now ?? value;
  const above = stepSpot(spots, at, -1);
  const below = stepSpot(spots, at, 1);
  const seen = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const unit = Math.min(rack.units, Math.max(1, rack.units - Math.floor((p.y - top) / RACK_UNIT)));
    const x = p.x - drawingOf(rack).left;
    return { unit, spot: spotAt(spots, t, unit, x) };
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const to = { ArrowUp: above, ArrowRight: below, ArrowDown: below, ArrowLeft: above, Home: spots[0], End: spots.at(-1) }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to) onChange(to);
  };

  const beside = at ? besideWords(site, inRackPlace(rackId, at, side), t, self) : '';
  const taken = over && !over.spot ? (lookup(site).inRack.get(rackId) ?? []).find((d) => d.id !== self && d.place.type === 'rack' && d.place.side === side && over.unit >= d.place.u && over.unit < d.place.u + unitsHigh(templateOf(site, d))) : null;
  const said = at ? `${unitWords(at.u, high)}${beside ? `, ${beside}` : ''}` : '';
  const ghost = (x: Where, look: string, withShelf: boolean) => {
    const c = cornerOf(rack, t, x);
    return (
      <g className={look}>
        {withShelf && <g transform={`translate(${(inside - Math.min(inside, SHELF.width)) / 2} ${(rack.units - x.u) * RACK_UNIT + 0.4})`}><Face template={SHELF.width > inside + 1 ? { ...SHELF, width: inside } : SHELF} /></g>}
        <g transform={`translate(${c.x} ${c.y})`}>
          <Face template={t} name={name || undefined} />
          {[s.ringEdge, s.ring].map((look) => <rect key={look} x={-2} y={-2} width={t.width + 4} height={t.height + 4} rx={4} className={look} />)}
        </g>
      </g>
    );
  };
  const middle = at ? (top + (rack.units - at.u + 1 - high / 2) * RACK_UNIT) / height : 0;
  return (
    <div className={s.spot} style={{ '--units': rack.units, '--middle': middle } as CSSProperties}>
      <div ref={stage} className={s.stage} data-kind={rack.kind}>
        <div className={s.slider} role="slider" tabIndex={spots.length ? 0 : -1} aria-label={`Unit in ${rack.name}`} aria-orientation="vertical" aria-valuemin={1} aria-valuemax={rack.units} aria-valuenow={at?.u ?? 1} aria-valuetext={said || 'Nowhere yet'} aria-disabled={!spots.length || undefined} aria-invalid={(!!wrong && spots.length > 0) || undefined} aria-describedby={wrong}
          onKeyDown={onKeyDown} onPointerMove={(e) => { if (e.pointerType === 'mouse') setOver(seen(e)); }} onPointerLeave={() => setOver(null)} onClick={(e) => { const p = seen(e as unknown as PointerEvent); if (p?.spot) onChange(p.spot); }} data-over={over?.spot ? 'open' : over ? 'taken' : undefined}>
          <SlimRack ref={svg} site={site} rack={rack} side={side} open={open} without={self}>
            {over?.spot && !sameSpot(over.spot, at) && ghost(over.spot, s.maybe, false)}
            {at && ghost(at, s.chosen, shelf && !!now?.bare)}
            <rect x={0} y={0} width={inside} height={tall} fill="transparent" />
          </SlimRack>
          <RackNames site={site} rack={rack} side={side} without={self} chosen={at && { name: name || t.model, u: at.u, high }} />
        </div>
      </div>
      <div className={s.say}>
        <p className={s.words}>
          {taken ? <><b>Unit {over?.unit}</b> <span>has {taken.name} in it</span></>
            : at ? <><b>{unitWords(at.u, high)}</b> <span>{beside}</span></>
              : <span className={s.nowhere} role="status">{whyNowhere(site, rack, t, side, self)}</span>}
        </p>
        <div className={s.steps}>
          <IconButton icon={<ChevronUp size={19} />} label="Next place up" look="line" disabled={!above} onClick={() => above && onChange(above)} />
          <IconButton icon={<ChevronDown size={19} />} label="Next place down" look="line" disabled={!below} onClick={() => below && onChange(below)} />
        </div>
      </div>
    </div>
  );
}
