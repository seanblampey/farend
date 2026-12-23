// The map itself, in layers: frames, leads, running light, things, and on top whatever is being followed.
import { memo, useMemo, type CSSProperties, type ReactNode, type Ref } from 'react';
import type { Light } from '../../../../shared/light.ts';
import { templateOf } from '../../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../../shared/schema.ts';
import { FINISH } from '../../../draw/finish.ts';
import type { Follow, Stops } from '../follow.ts';
import type { Sight } from '../move/sight.ts';
import { touches } from '../move/view.ts';
import type { Box, PlacedTape, PlacedThing, Plan } from '../plan/flat.ts';
import type { Lead, Thing, Wiring } from '../plan/wiring.ts';
import { freeWords } from '../tell.ts';
import { Cables, Followed } from './Cables.tsx';
import s from './drawing.module.css';
import { Chip, HubPanel, Lamps, SignText, SmallMarker, SmallPlate } from './Far.tsx';
import { jacksOf } from './jacks.ts';
import { dashesAt, outside, shapesOf, thickness, type Hit } from './lines.ts';
import { farOf } from './panels.ts';
import { furtherOut, type Further, type Sign } from './signs.ts';
import { Behind, Heading, Marker, Plate, roundMarker, roundRow, Row, TapeLabel, type Paint } from './Things.tsx';

/** Everything about the site the drawing needs, worked out once for each version of it. */
export type Scene = { site: Site; live: SiteLive; w: Wiring; plan: Plan; light: (id: string) => Light; /** Counts up when words have to be measured again. */ type: number };

type LayerProps = { world: Ref<SVGGElement>; className?: string; quiet?: 'soft' | 'quiet'; children: ReactNode };
/** One sheet the size of the screen. The group inside it is what gets moved about. */
const Layer = ({ world, className = '', quiet, children }: LayerProps) => <svg className={`${s.layer} ${className}`} data-quiet={quiet}><g ref={world}>{children}</g></svg>;

type DrawingProps = {
  scene: Scene;
  sight: Sight;
  lights: boolean;
  world: Ref<SVGGElement>;
  /** What stands out, and what it is about. */
  follow: Follow | null;
  /** Leave the rest readable: something is chosen, and nobody is pointing at anything. */
  soft: boolean;
  hit: Hit | null;
  chosen: Hit | null;
  /** Where the keyboard is. */
  ring: string | null;
  stops: Stops | null;
  running: ReactNode;
};
export const Drawing = memo(function Drawing({ scene, sight, lights, world, follow, soft, hit, chosen, ring, stops, running }: DrawingProps) {
  const { plan, w } = scene;
  const { level, k, seen } = sight;
  const corner = plan.shape === 'tall' ? 4 : 6;
  // While asking what stops, the answer is what stands out. The rest carries on as it was, because it does.
  const quiet = follow === null || stops ? undefined : soft ? 'soft' : 'quiet';
  const style = linesAt(plan, k, sight.type);
  const cables = useMemo(() => (level === 'far' ? withoutInside(plan, w) : plan), [level, plan, w]);
  const further = useMemo(() => (level === 'near' ? null : furtherOut(plan, w, level, k, scene.light)), [scene, level, k]);
  return (
    <div className={s.stage} data-lights={lights ? 'on' : 'off'} data-level={level} style={style} aria-hidden="true">
      <Layer world={world}>
        {level !== 'far' && plan.areas.map((a) => a.kind === 'room' && <rect key={a.id} className={s.room} x={a.x} y={a.y} width={a.w} height={a.h} rx={10} />)}
        {plan.rules.map((r) => <path key={r.y} className={s.rule} d={`M${r.x} ${r.y}h${r.w}`} />)}
        {level === 'far' && farOf(plan).hubs.map((h) => <HubPanel key={h.id} at={h} k={k} />)}
      </Layer>
      <Layer world={world} className={`${s.fades} ${s.leads}`} quiet={quiet}>
        <Cables plan={cables} w={w} seen={seen} k={k} corner={corner} dead={stops?.leads ?? null} dark={!lights} plain={level === 'far'} />
        {level === 'near' && <path className={s.underTape} d={underTapes(plan)} />}
      </Layer>
      {follow && !stops && <Layer world={world}><Followed plan={plan} w={w} leads={follow.leads} k={k} corner={corner} /></Layer>}
      {running}
      <Layer world={world} className={s.fades} quiet={quiet}>{further ? <FarOut scene={scene} sight={sight} stops={stops} further={further} /> : <Near scene={scene} sight={sight} stops={stops} />}</Layer>
      <Layer world={world}><Front scene={scene} sight={sight} follow={stops ? null : follow} hit={hit} chosen={chosen} ring={ring} stops={stops} further={further} /></Layer>
    </div>
  );
});

/** How thick everything is drawn `k` times its natural size: thin enough that leads side by side don't run together, and never so thin that they are lost from further out. */
export function linesAt(plan: Plan, k: number, type: number): CSSProperties {
  const thick = thickness(plan);
  return {
    '--type': type, '--lead': Math.max(thick, Math.min(1.3 / k, Math.max(plan.pitch, 0.8 / k))), '--edge-wide': Math.max(thick + Math.min(1.6, plan.pitch * 0.24), 2 / k), '--follow': Math.max(thick + 0.8, 2.8 / k), '--follow-edge': Math.max(thick + 3.4, 5 / k),
    '--broken': dashesAt(plan, k).join(' '),
  } as CSSProperties;
}

/** A lead that is a second way round has a tape at each end. */
export const tapeKey = (t: PlacedTape): string => `${t.leads[0]} ${t.x} ${t.y}`;

/** Paper under every tape, so that no lead shows through one while the rest of the map is quiet. */
export const underTapes = (plan: Plan): string => plan.tapes.map((t) => `M${t.x} ${t.y}h${t.w}v${t.h}h${-t.w}z`).join('');

/** Far out, leads stop at the edge of a panel, and the ones between things that share a panel are left out: the panel already says it. */
function withoutInside(plan: Plan, w: Wiring): Plan {
  const { inside, hubs } = farOf(plan);
  if (!inside.size) return plan;
  const box = new Map(hubs.map((h) => [h.id, h]));
  const leads = [...plan.leads.values()].flatMap((lead) => {
    const k = w.leads.get(lead.id) as Lead;
    const ends = [inside.get(k.from.thing), inside.get(k.to.thing)];
    if (ends[0] && ends[0] === ends[1]) return [];
    return [{ ...lead, points: ends.reduce((points, id) => (id ? outside(points, box.get(id) as Box) : points), lead.points) }];
  });
  return { ...plan, leads: new Map(leads.map((x) => [x.id, x])) };
}

const nameOf = (w: Wiring, id: string): string => w.things.get(id)?.name ?? '';
function paintOf(site: Site, t: Thing): Paint {
  const p = t.device && templateOf(site, t.device);
  return { finish: p ? p.finish : 'white', rack: p?.form === 'rack' };
}

type InnerProps = { scene: Scene; sight: Sight; stops: Stops | null };

/** One thing, near enough to read. */
export function Whole({ scene, at, type, stopped, paper }: { scene: Scene; at: PlacedThing; type: number; stopped?: boolean; paper?: boolean }) {
  const { site, live, w, plan, light } = scene;
  const t = w.things.get(at.id);
  if (!t) return null;
  const common = { at, name: t.name, kind: t.kind, light: paper ? null : light(at.id), type, stopped };
  if (at.look === 'row') return <Row {...common} mid={at.h / 2} />;
  if (at.look === 'marker') return <Marker {...common} />;
  return <Plate {...common} {...paintOf(site, t)} below={freeWords(site, live, t)} jacks={jacksOf(plan, w).get(at.id) ?? NO_JACKS} />;
}
const NO_JACKS: never[] = [];

const Near = memo(function Near({ scene, sight, stops }: InnerProps) {
  const { plan, w } = scene;
  const { seen, type } = sight;
  const { target } = shapesOf(plan, w);
  const things = useMemo(() => [...plan.things.values()].filter((t) => touches(seen, target.get(t.id) ?? t)), [plan, seen, target]);
  const lost = (id: string): boolean => !!stops && (stops.things.has(id) || (stops.hit.type === 'thing' && stops.hit.id === id));
  return (
    <>
      {plan.headings.filter((h) => touches(seen, { x: h.x, y: h.y, w: h.w, h: 30 })).map((h) => <Heading key={h.id} at={h} type={type} />)}
      {stops && things.map((t) => t.look === 'row' && lost(t.id) && <Behind key={t.id} at={t} box={target.get(t.id) as Box} name={nameOf(w, t.id)} type={type} look="lost" />)}
      {things.map((t) => <Whole key={t.id} scene={scene} at={t} type={type} stopped={lost(t.id)} />)}
      {plan.tapes.filter((t) => touches(seen, t)).map((t) => <TapeLabel key={tapeKey(t)} tape={t} look={t.leads.some((id) => w.leads.get(id)?.look)} type={type} />)}
    </>
  );
});

const FarOut = memo(function FarOut({ scene, sight, stops, further }: InnerProps & { further: Further }) {
  const { plan, w, site, light } = scene;
  const { k, seen } = sight;
  const lost = (id: string): boolean => !!stops && (stops.things.has(id) || (stops.hit.type === 'thing' && stops.hit.id === id));
  const things = useMemo(() => [...plan.things.values()].filter((t) => further.drawn.has(t.id) && touches(seen, t)), [plan, seen, further]);
  return (
    <>
      <Lamps rows={things.filter((t) => t.look === 'row')} light={(id) => (lost(id) ? 'off' : light(id))} k={k} />
      {things.map((t) => (t.look === 'row' ? null : t.look === 'marker' ? <SmallMarker key={t.id} at={t} k={k} /> : <SmallPlate key={t.id} at={t} name={nameOf(w, t.id)} paint={paintOf(site, w.things.get(t.id) as Thing)} light={light(t.id)} k={k} stopped={lost(t.id)} />))}
      {further.signs.map((x) => <SignText key={`${x.kind}/${x.id}`} sign={x} ink={inkOf(scene, further, x)} lost={stops ? lostWords(x, stops) : quietWords(x, light)} instead={!!stops} />)}
    </>
  );
});
/** A name written on a plate takes the colour printed there. Far out, names are beside their plates. */
const inkOf = ({ site, w }: Scene, { level }: Further, x: Sign): string | undefined => (level === 'mid' && x.kind === 'plate' ? FINISH[paintOf(site, w.things.get(x.id) as Thing).finish].ink : undefined);
function lostWords(x: Sign, stops: Stops): string | undefined {
  if (!x.of.length) return undefined;
  const n = x.of.filter((id) => stops.things.has(id)).length;
  return !n ? undefined : n === x.of.length ? (n === 1 ? 'Loses it' : `All ${n} lose it`) : `${n} of ${x.of.length} lose it`;
}

const quietWords = (x: Sign, light: Scene['light']): string | undefined => { const n = x.of.filter((id) => light(id) === 'bad').length; return n ? `${n} gone quiet` : undefined; };

type FrontProps = InnerProps & { follow: Follow | null; hit: Hit | null; chosen: Hit | null; ring: string | null; further: Further | null };
type Mark = 'chosen' | 'hit' | 'stops';
/** What is being followed, drawn again at full strength over the rest. */
const Front = memo(function Front({ scene, sight, follow, hit, chosen, ring, stops, further }: FrontProps) {
  const { plan, w, light, site } = scene;
  const { k, type } = sight;
  const { target } = shapesOf(plan, w);
  const idOf = (x: Hit | null | undefined): string | null => (x?.type === 'thing' ? x.id : null);
  const mark = (id: string): Mark | undefined => (idOf(stops?.hit) === id ? 'stops' : idOf(chosen) === id ? 'chosen' : idOf(hit) === id ? 'hit' : undefined);
  const about = [idOf(chosen), idOf(hit)].filter((id) => id !== null);
  const followed = [...new Set([...(follow?.things ?? []), ...about])].map((id) => plan.things.get(id)).filter((t) => t !== undefined);
  const stopped = (id: string): boolean => !!stops && (stops.things.has(id) || idOf(stops.hit) === id);
  if (further) {
    const names = [...new Set([...about, ...(ring ? [ring] : [])])];
    return (
      <>
        <Lamps rows={followed.filter((t) => t.look === 'row')} light={(id) => (stopped(id) ? 'off' : light(id))} k={k} picked />
        {followed.map((t) => (t.look === 'row' || !further.drawn.has(t.id) ? null : t.look === 'marker' ? <SmallMarker key={t.id} at={t} k={k} /> : <SmallPlate key={t.id} at={t} name={nameOf(w, t.id)} paint={paintOf(site, w.things.get(t.id) as Thing)} light={light(t.id)} k={k} stopped={stopped(t.id)} />))}
        {further.signs.map((x) => (x.kind === 'plate' || x.kind === 'internet') && !names.includes(x.id) && followed.some((t) => t.id === x.id) && <SignText key={`${x.kind}/${x.id}`} sign={x} ink={inkOf(scene, further, x)} instead={false} />)}
        {names.map((id) => { const t = plan.things.get(id); return t && <Chip key={id} at={t} name={nameOf(w, id)} light={stopped(id) ? 'off' : light(id)} k={k} chosen={idOf(chosen) === id} />; })}
      </>
    );
  }
  const leads = new Set(follow?.leads ?? []);
  const rows = followed.filter((t) => t.look === 'row' && mark(t.id)).map((t) => target.get(t.id) as Box);
  const ringed = (at: PlacedThing): Box => { const name = nameOf(w, at.id); return at.look === 'row' ? grown(roundRow({ at, box: target.get(at.id) as Box, name, type }), 3) : at.look === 'marker' ? grown(roundMarker(at, name, type), 6) : grown(at, idOf(chosen) === at.id ? 8 : 6); };
  const at = ring ? plan.things.get(ring) : undefined;
  const ringAt = at && ringed(at);
  return (
    <>
      {followed.map((t) => (
        <g key={t.id} className={s.picked} data-mark={mark(t.id)}>
          {t.look === 'row' && mark(t.id) && <Behind at={t} box={target.get(t.id) as Box} name={nameOf(w, t.id)} type={type} />}
          {t.look === 'plate' && mark(t.id) && <rect className={s.pickedPlate} x={t.x - 3} y={t.y - 3} width={t.w + 6} height={t.h + 6} rx={7} />}
          <Whole scene={scene} at={t} type={type} stopped={stopped(t.id)} />
        </g>
      ))}
      {plan.tapes.filter((x) => x.leads.some((id) => leads.has(id)) || rows.some((box) => beside(x, box))).map((x) => <TapeLabel key={tapeKey(x)} tape={x} look={x.leads.some((id) => w.leads.get(id)?.look)} type={type} />)}
      {ringAt && <rect className={s.ring} x={ringAt.x} y={ringAt.y} width={ringAt.w} height={ringAt.h} rx={9} />}
    </>
  );
});
const grown = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });
const beside = (tape: Box, box: Box): boolean => tape.x >= box.x - 1 && tape.x <= box.x + box.w && tape.y < box.y + box.h && tape.y + tape.h > box.y;
