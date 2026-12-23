// The map from further out: port lights in columns, gear as small plates, and a few words that keep their size on screen.
import { memo, type CSSProperties, type ReactNode } from 'react';
import type { Light } from '../../../../shared/light.ts';
import { FINISH } from '../../../draw/finish.ts';
import type { Box, PlacedArea, PlacedThing } from '../plan/flat.ts';
import s from './drawing.module.css';
import { globeLine, globeSize, lampSize } from './panels.ts';
import { DETAIL, showsLamp, SIGN_TYPE, type Sign } from './signs.ts';
import { KindIcon, PlateBody, type Paint } from './Things.tsx';
import { widthOf } from './words.ts';

/** Keeps whatever is in it the same size on screen, with its own corner at (x, y) on the map. */
export const Fixed = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => <g transform={`translate(${x} ${y})`}><g className={s.fixed}>{children}</g></g>;

const LIGHTS: Light[] = ['off', 'good', 'slow', 'bad'];
/** Every light at the end of a lead. One shape for each colour, as there can be a thousand of them. */
export const Lamps = memo(function Lamps({ rows, light, k, picked }: { rows: PlacedThing[]; light: (id: string) => Light; k: number; /** Bigger, for the ones that stand out. */ picked?: boolean }) {
  const paths = new Map<Light, string>();
  for (const t of rows) {
    const { w, h } = lampSize(t.h, k);
    const more = picked ? 1.6 / k : 0;
    const state = light(t.id);
    paths.set(state, `${paths.get(state) ?? ''}M${r(t.x - more)} ${r(t.y + t.h / 2 - h / 2 - more)}h${r(w + 2 * more)}v${r(h + 2 * more)}h${r(-w - 2 * more)}z`);
  }
  return LIGHTS.map((state) => paths.has(state) && <path key={state} className={s.lamps} data-light={state} data-picked={picked || undefined} d={paths.get(state)} />);
});
const r = (n: number): number => Math.round(n * 100) / 100;

export const SmallPlate = memo(function SmallPlate({ at, name, paint, light, k, stopped }: { at: PlacedThing; name: string; paint: Paint; light: Light; k: number; stopped?: boolean }) {
  const f = FINISH[paint.finish];
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={s.plate} data-stopped={stopped || undefined} style={{ '--body': f.body, '--edge': f.edge, '--print': f.ink } as CSSProperties}>
      <PlateBody w={at.w} h={at.h} rack={false} />
      {showsLamp(at, name, light, k) && <rect className={s.led} data-light={stopped ? 'off' : light} x={at.w - 16.5 / k} y={at.h / 2 - 2.8 / k} width={9 / k} height={5.6 / k} rx={1.2 / k} />}
    </g>
  );
});

export const SmallMarker = memo(function SmallMarker({ at, k }: { at: PlacedThing; k: number }) {
  const size = globeSize(at, k);
  const icon = size * 1.37;
  return <Fixed x={at.x + 10} y={globeLine(at)}><circle className={s.socket} r={size} /><g className={s.icon} transform={`translate(${-icon / 2} ${-icon / 2})`}><KindIcon kind="internet" size={icon} /></g></Fixed>;
});

export const HubPanel = memo(function HubPanel({ at, k }: { at: PlacedArea; k: number }) {
  return <rect className={s.hub} x={at.x} y={at.y} width={at.w} height={at.h} rx={8 / k} />;
});

type SignProps = {
  sign: Sign;
  /** The colour printed on a plate. */
  ink?: string;
  /** What is wrong here: '1 gone quiet', or '3 of 7 lose it' while something is unplugged to see what stops. */
  lost?: string;
  /** The bad news takes the place of the rest of the line. */
  instead: boolean;
};
export const SignText = memo(function SignText({ sign, ink, lost, instead }: SignProps) {
  const [size, weight] = SIGN_TYPE[sign.kind];
  const both = !instead && lost && sign.detail && widthOf(`, ${lost}`, 620, DETAIL) <= sign.spare;
  return (
    <>
      {sign.text && <Fixed x={sign.x} y={sign.y}><text className={s.sign} data-kind={sign.kind} dy="0.35em" style={{ fontSize: size, fontWeight: weight, fill: ink }}>{sign.text}</text></Fixed>}
      {(lost || sign.detail) && <Fixed x={sign.detailX} y={sign.detailY}><text className={s.signMore} dy="0.35em" style={{ fontSize: DETAIL }}>{(!lost || both) && sign.detail}{both && ', '}{lost && <tspan className={s.lost}>{lost}</tspan>}</text></Fixed>}
    </>
  );
});

/** A name beside one light, for the thing that is picked out while the names are off the map. */
export const Chip = memo(function Chip({ at, name, light, k, chosen }: { at: Box; name: string; light: Light; k: number; chosen: boolean }) {
  const lamp = lampSize(27, k);
  const w = widthOf(name, 620, 12.5) + 34;
  return (
    <Fixed x={at.x + (lamp.w / 2)} y={at.y + at.h / 2}>
      <g className={s.chip} data-chosen={chosen || undefined}>
        <rect x={-12} y={-12} width={w} height={24} rx={5} />
        <rect className={s.led} data-light={light} x={-5} y={-3.5} width={11} height={7} rx={1.5} />
        <text x={13} dy="0.35em">{name}</text>
      </g>
    </Fixed>
  );
});
