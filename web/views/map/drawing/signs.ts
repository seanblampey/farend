// Which words are on the map once it is too far out to name every thing. They keep their size on screen, so there are fewer of them.
import type { Light } from '../../../../shared/light.ts';
import { count } from '../../../../shared/words.ts';
import type { Box, PlacedArea, Plan } from '../plan/flat.ts';
import { sizeOf, type Thing, type Wiring } from '../plan/wiring.ts';
import { farOf, globeLine, globeSize, lampSize, panelName, smallBox, whereItComesIn } from './panels.ts';
import { shorten, typefaceNow, widthOf } from './words.ts';

export type SignKind = 'hub' | 'plate' | 'group' | 'room' | 'section' | 'internet';
export type Sign = {
  kind: SignKind;
  /** The panel, thing, list or heading it names. */
  id: string;
  /** The left end of the words and the middle of their first line, on the map. */
  x: number;
  y: number;
  text: string;
  /** '7 things', under the name, after it, or beside the lights. */
  detail: string;
  detailX: number;
  detailY: number;
  /** How much more would fit after the detail, on screen. */
  spare: number;
  /** The things it speaks for. */
  of: string[];
};
/** Size on screen and weight. */
export const SIGN_TYPE: Record<SignKind, [size: number, weight: number]> = { hub: [13, 660], plate: [12.5, 660], group: [13, 660], room: [14.5, 640], section: [17, 640], internet: [12.5, 660] };
export const DETAIL = 12.5;
const LINE = 16;
/** Between a name and what comes after it on the same line. */
const SPACE = 8;
const ONE_LINE = { detail: '', detailX: 0, detailY: 0, spare: 0, of: [] };
/** On a phone's map nothing stands to the right of anything, so words can run on past its edge, this far from its left side on screen. */
const TALL_ROOM = 330;

type Lights = (id: string) => Light;
type Maker = {
  plan: Plan;
  w: Wiring;
  k: number;
  light: Lights;
  /** How far to the right words may go, on the map. */
  right: number;
  /** Puts a sign up whatever is there already. */
  put: (sign: Sign) => void;
  /** Puts it up only where nothing else is written. */
  putIfClear: (sign: Sign) => void;
  /** Keeps a place free of words. */
  keepOff: (box: Box) => void;
};

/** Everything worth reading at this distance. What matters most goes up first, and nothing is written over it. */
export function signsOf(plan: Plan, w: Wiring, level: 'mid' | 'far', k: number, light: Lights = () => 'off'): Sign[] {
  const out: Sign[] = [];
  const taken: Box[] = [];
  const near = 2 / k; // letters don't fill the whole height of their line
  const put = (sign: Sign): void => { if (!sign.text && !sign.detail) return; out.push(sign); taken.push(boxOf(sign, k)); };
  const putIfClear = (sign: Sign): void => { const b = boxOf(sign, k); if (!taken.some((t) => b.x < t.x + t.w - near && t.x < b.x + b.w - near && b.y < t.y + t.h - near && t.y < b.y + b.h - near)) put(sign); };
  const tall = plan.shape === 'tall';
  const m: Maker = { plan, w, k, light, right: tall ? Math.max(plan.w, TALL_ROOM / k) : plan.w, put, putIfClear, keepOff: (box) => taken.push(box) };
  for (const h of plan.headings) {
    if (h.level === 3 || (level === 'far' && h.level === 2)) continue;
    const kind = h.level === 2 ? 'room' : 'section';
    put({ kind, id: h.id, x: h.x, y: h.y + 15, text: fits(m, h.text, kind, h.level === 1 ? m.right - h.x : h.w), ...ONE_LINE });
  }
  if (level === 'mid') middling(m); else if (tall) farTall(m); else farWide(m);
  return out;
}

const thing = (m: Maker, id: string): Thing => m.w.things.get(id) as Thing;
const things = (n: number): string => count(n, 'thing');
const nameSize = (text: string, kind: SignKind): number => widthOf(text, SIGN_TYPE[kind][1], SIGN_TYPE[kind][0]);
const fits = (m: Maker, text: string, kind: SignKind, room: number): string => shorten(text, SIGN_TYPE[kind][1], SIGN_TYPE[kind][0], room * m.k);

/** On a plate too small for both, the name goes before the light, unless the light has something to say. */
export const showsLamp = (at: Box, name: string, light: Light, k: number): boolean => at.w * k > 96 && (light === 'bad' || light === 'slow' || nameSize(name, 'plate') <= at.w * k - 28);

/** A name with its count after it on the same line. */
function inLine(m: Maker, kind: SignKind, id: string, x: number, y: number, name: string, of: string[]): Sign {
  const detail = of.length ? things(of.length) : '';
  const long = detail ? widthOf(detail, 480, DETAIL) : 0;
  const text = name && fits(m, name, kind, m.right - x - (detail ? long + SPACE : 0) / m.k);
  const from = text ? nameSize(text, kind) + SPACE : 0;
  return { kind, id, x, y, text, detail, detailX: x + from / m.k, detailY: y, spare: (m.right - x) * m.k - from - long, of };
}

/** The name of a list, and how much is in it. */
function group(m: Maker, a: PlacedArea): void {
  const { plan, k } = m;
  const h = plan.headings.find((x) => x.level === 3 && x.id === a.id);
  const first = plan.things.get(a.of[0]);
  if (!first) return;
  const top = Math.min(...a.of.map((id) => plan.things.get(id)?.y ?? Infinity)) + first.h / 2;
  const beside = first.x + lampSize(first.h, k).w + SPACE / k;
  if (plan.shape === 'tall') { m.putIfClear(inLine(m, 'group', a.id, h ? first.x : beside, h ? h.y + 16 : top, h?.text ?? '', a.of)); return; }
  // A name may run on into the space between stacks, up to where the next leads come down.
  const name = h ? fits(m, h.text, 'group', a.x + a.w - first.x + 24) : '';
  const headAt = h ? h.y + 16 : top - LINE / k;
  const y = Math.max(top, headAt + LINE / k);
  const detail = y + 7 / k <= a.y + a.h + 5 / k && widthOf(things(a.of.length), 480, DETAIL) <= (a.x + a.w - beside) * k + 12 ? things(a.of.length) : '';
  m.putIfClear({ kind: 'group', id: a.id, x: first.x, y: name ? headAt : y, text: name, detail, detailX: beside, detailY: y, spare: (a.x + a.w - beside) * k - widthOf(detail, 480, DETAIL), of: a.of });
}

function middling(m: Maker): void {
  const { plan, k } = m;
  const globes = [...plan.things.values()].filter((t) => t.look === 'marker');
  for (const t of globes) m.keepOff(smallBox(t, k));
  for (const a of plan.areas) if (a.kind === 'group') group(m, a);
  for (const t of plan.things.values()) if (t.look === 'plate') { const { name } = thing(m, t.id); m.put({ kind: 'plate', id: t.id, x: t.x + 7 / k, y: t.y + t.h / 2, text: fits(m, name, 'plate', t.w - (showsLamp(t, name, m.light(t.id), k) ? 28 : 12) / k), ...ONE_LINE }); }
  for (const t of globes) {
    // Beside the globe if the whole word fits there, or else over it.
    const low = t.h < 50;
    const beside = low || nameSize('Internet', 'internet') <= (t.w + 8) * k - 13;
    m.putIfClear({ kind: 'internet', id: t.id, x: t.x + 10 + (beside ? 13 : -9.5) / k, y: globeLine(t) - (low ? 0 : beside ? 11 : 18) / k, text: 'Internet', ...ONE_LINE });
  }
}

const busiest = (m: Maker) => (a: string, b: string): number => Number(thing(m, b).kind === 'internet') - Number(thing(m, a).kind === 'internet') || thing(m, b).kids.length - thing(m, a).kids.length || sizeOf(m.w, b) - sizeOf(m.w, a);

/** The name of each panel and how much is in it, written inside. */
function onPanels(m: Maker): void {
  const { plan, w, k } = m;
  const entered = whereItComesIn(plan);
  for (const h of farOf(plan).hubs) {
    const room = (h.w - 14 / k) * k;
    const of = h.of.filter((id) => id !== h.id);
    const line = (text: string): string => (widthOf(text, 480, DETAIL) <= room ? text : '');
    const more = entered.has(h.id) ? line(`${things(of.length)}, and where the internet comes in`) : '';
    const detail = h.h * k >= 36 ? more || line(things(of.length)) : '';
    m.put({ kind: 'hub', id: h.id, x: h.x + 8 / k, y: h.y + 13 / k, text: fits(m, panelName(plan, w, h.id), 'hub', h.w - 14 / k), detail, detailX: h.x + 8 / k, detailY: h.y + 29 / k, spare: room - widthOf(detail, 480, DETAIL), of });
  }
}

function farWide(m: Maker): void {
  const { plan, k } = m;
  const { hubs, plates, groups } = farOf(plan);
  onPanels(m);
  for (const a of groups) group(m, a);
  // Names over the gear along the top, the busiest first, as far as there is room for them.
  for (const h of hubs) m.keepOff(h);
  for (const id of [...plates].sort(busiest(m))) {
    const t = plan.things.get(id) as Box;
    const internet = thing(m, id).kind === 'internet';
    m.putIfClear({ kind: internet ? 'internet' : 'plate', id, x: internet ? t.x + 10 - 8 / k : t.x, y: t.y - 11 / k, text: internet ? 'Internet' : thing(m, id).name, ...ONE_LINE });
  }
}

/** A panel this wide on screen has room for its own name. */
const ROOMY = 112;
/** The name of a panel taller than this on screen goes at its top, where it is seen first. The others have it in the middle. */
const LONG = 240;
/** A phone's map is one long strip, so far out it reads like the index of a book: everything named to the right of it, on one line each. */
function farTall(m: Maker): void {
  const { plan, w, k } = m;
  const { hubs, plates, groups } = farOf(plan);
  const entered = whereItComesIn(plan);
  if (hubs.length && hubs.every((h) => h.w * k >= ROOMY)) onPanels(m);
  else for (const h of [...hubs].sort((a, b) => b.h - a.h)) {
    const two = entered.has(h.id) && h.h * k >= 2 * LINE;
    const [x, y] = [h.x + h.w + SPACE / k, h.h * k > LONG ? h.y + LINE / k : h.y + h.h / 2 - (two ? LINE / 2 / k : 0)];
    m.putIfClear(inLine(m, 'hub', h.id, x, y, panelName(plan, w, h.id), h.of.filter((id) => id !== h.id)));
    if (two) m.putIfClear({ kind: 'internet', id: h.id, x, y: y + LINE / k, text: '', detail: 'Where the internet comes in', detailX: x, detailY: y + LINE / k, spare: 0, of: [] });
  }
  for (const id of [...plates].sort(busiest(m))) {
    const t = plan.things.get(id) as Box;
    // The word goes a little up from the globe at the very top, and a little down from one under its own modem, to stay clear of the next name.
    if (thing(m, id).kind === 'internet') m.putIfClear({ kind: 'internet', id, x: t.x + 10 + (globeSize(t, k) + 6) / k, y: globeLine(t) + (t.y ? 2 : -4) / k, text: 'Internet', ...ONE_LINE });
    else m.putIfClear({ kind: 'plate', id, x: t.x + t.w + SPACE / k, y: t.y + t.h / 2, text: fits(m, thing(m, id).name, 'plate', m.right - t.x - t.w - SPACE / k), ...ONE_LINE });
  }
  for (const a of [...groups].sort((x, y) => y.of.length - x.of.length)) {
    const rows = a.of.map((id) => plan.things.get(id)).filter((t) => t !== undefined);
    if (!rows.length) continue;
    const x = Math.max(...rows.map((t) => t.x + lampSize(t.h, k).w)) + SPACE / k;
    const y = (Math.min(...rows.map((t) => t.y)) + Math.max(...rows.map((t) => t.y + t.h))) / 2;
    m.putIfClear(inLine(m, 'group', a.id, x, y, plan.headings.find((h) => h.level === 3 && h.id === a.id)?.text ?? '', a.of));
  }
}

/** The things drawn from far out. Lights go round the words of their panel, and gear goes under them. */
export function uncovered(plan: Plan, signs: Sign[], k: number): Set<string> {
  const { hubs, inside, showsGear } = farOf(plan);
  const words = new Map(signs.filter((x) => x.kind === 'hub').map((x) => [x.id, boxOf(x, k)]));
  const edge = new Map(hubs.map((h) => [h.id, h.x + 1.5 / k]));
  const drawn = [...plan.things.values()].filter((t) => {
    const panel = inside.get(t.id);
    if (!panel) return true;
    const row = t.look === 'row';
    const b = smallBox(t, k);
    // The globe keeps most of its size, so in the end it no longer fits in the corner of its room.
    if (!row && (!showsGear || b.x < (edge.get(panel) as number))) return false;
    const sign = words.get(panel);
    return !sign || b.x + b.w < sign.x || b.y > sign.y + sign.h + 2 / k || (row && b.x > sign.x + sign.w + 3 / k);
  });
  return new Set(drawn.map((t) => t.id));
}

export type Further = { level: 'mid' | 'far'; k: number; signs: Sign[]; /** The things drawn around them. */ drawn: Set<string> };
let last: { plan: Plan; light: Lights; face: number; out: Further } | null = null;
/** The words from further out, and what is drawn around them. The drawing and the mouse ask for the same ones over and over, so the last are kept. */
export function furtherOut(plan: Plan, w: Wiring, level: 'mid' | 'far', k: number, light: Lights): Further {
  const face = typefaceNow();
  if (last && last.plan === plan && last.light === light && last.face === face && last.out.level === level && last.out.k === k) return last.out;
  const signs = signsOf(plan, w, level, k, light);
  const out: Further = { level, k, signs, drawn: level === 'far' ? uncovered(plan, signs, k) : new Set(plan.things.keys()) };
  last = { plan, light, face, out };
  return out;
}

/** The space a sign takes up on the map at this zoom. */
export function boxOf(s: Sign, k: number): Box {
  const size = SIGN_TYPE[s.kind][0];
  const [a, b] = [s.text ? nameSize(s.text, s.kind) : 0, s.detail ? widthOf(s.detail, 480, DETAIL) : 0];
  const right = Math.max(s.text ? s.x + a / k : -Infinity, s.detail ? s.detailX + b / k : -Infinity);
  const x = Math.min(s.text ? s.x : Infinity, s.detail ? s.detailX : Infinity);
  const top = (s.text ? s.y : s.detailY) - size / 2 / k;
  const bottom = Math.max(s.text ? s.y + size / 2 / k : -Infinity, s.detail ? s.detailY + DETAIL / 2 / k : -Infinity);
  return { x, y: top, w: right - x, h: bottom - top };
}
