// Builds one piece of equipment out of its template: case, face, jacks, lights, bays and printing.
import type { PortBox } from '../../../shared/faceplate.ts';
import type { PortKind } from '../../../shared/schema.ts';
import { isPowerPort } from '../../../shared/words.ts';
import { fitTape, jackPrint, jackRect, layFace, tall, wide, wordsRoom, type Face, type Measure, type Rect } from '../../draw/faces.ts';
import { LIP, PANEL_BACK, RING_ROD, isBrush, lugOf, ringsOn, shortOf, type DeviceSpot } from '../layout.ts';
import { FINISH, STEEL, TAPE_INK, isPale, toned } from '../palette.ts';
import { PORT_SIZE } from '../../../shared/faceplate.ts';
import { add, mul, sub, unit, type V3 } from '../vec.ts';
import type { Parts } from './parts.ts';
import type { Paint } from './solid.ts';

const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, y0: r.y0 + by, x1: r.x1 - by, y1: r.y1 - by });
/** A path with every corner rounded off, for bars that are bent rather than welded. */
function bent(corners: V3[], radius: number): V3[] {
  return corners.flatMap((b, i) => {
    const [a, c] = [corners[i - 1], corners[i + 1]];
    if (!a || !c) return [b];
    const [u, w] = [mul(unit(sub(a, b)), radius), mul(unit(sub(c, b)), radius)];
    return Array.from({ length: 7 }, (_, k): V3 => { const t = (k / 6) * (Math.PI / 2); return add(b, add(mul(u, 1 - Math.sin(t)), mul(w, 1 - Math.cos(t)))); });
  });
}

type Job = { out: Parts; d: DeviceSpot; object: number; measure: Measure };

/** Label tape: a thin white sticker with the words on it. */
export function stick(out: Parts, tape: { rect: Rect; lines: string[]; size: number }, z: number, paint: Paint = STEEL.tape): void {
  const { rect, lines, size } = tape;
  out.solid.coat(paint).roundBox(rect, z, z + 0.22, { radius: 0.7, bevel: 0.08, back: false, lines: 0.25 });
  const step = size * 1.12;
  const mid = (rect.y0 + rect.y1) / 2;
  lines.forEach((text, i) => out.ink.write({ text, style: 'tape', size, color: TAPE_INK, align: 'center' }, (rect.x0 + rect.x1) / 2, mid + ((lines.length - 1) / 2 - i) * step, z + 0.3));
}

/** Holes, housings, jacks, printing and everything else that sits on a flat face. The current frame is the face itself. */
function furnish(job: Job, face: Face, ports: PortBox[], z: number, body: Paint, o: V3, turn: 1 | -1): void {
  const { out, d, object } = job;
  const { solid, ink } = out;
  const { ink: dark, quiet } = FINISH[d.template.finish];
  const panel = d.device.kind === 'patch-panel';

  for (const b of face.blocks) {
    const cells = ports.map((j) => jackRect(j, d.template)).filter((r) => r.x0 > b.x0 - 1 && r.x1 < b.x1 + 1 && r.y0 > b.y0 - 1 && r.y1 < b.y1 + 1);
    solid.coat(STEEL.plastic).well(b, z, z - 0.7, { deep: 0.8, back: false }).sheet(b, z - 0.7, 1, cells.map((r) => inset(r, 0.3)));
  }
  for (const v of face.vents) {
    const [px, py] = v.pattern === 'slots' ? [34, 5.4] : [3.4, 5.889];
    const [w, h] = [Math.floor(wide(v.rect) / px) * px, Math.floor(tall(v.rect) / py) * py];
    const [cx, cy] = [(v.rect.x0 + v.rect.x1) / 2, (v.rect.y0 + v.rect.y1) / 2];
    solid.coat(body).sheet(v.rect, z, 1, [{ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }]);
    solid.paint({ pattern: v.pattern }).quad([cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z], [0, 0, 1], [0, 0, w, h]);
  }
  for (const b of face.bays) driveBay(job, b, z, body);
  if (face.screen) {
    const s = face.screen;
    solid.coat(toned(body, 0.7)).well(s, z, z - 1, { deep: 0.6, back: false });
    solid.coat(STEEL.glassy).sheet(s, z - 1).outline(s, z, 0.7);
    if (d.device.kind === 'ups') {
      ink.stamp('battery', Math.min(15, tall(s) * 0.5), '#bfe3d8', (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, z - 0.8, true);
      for (let i = 0; i < 3; i++) solid.coat({ ...toned(body, isPale(body) ? 0.8 : 1.3), rough: 0.35 }).box([s.x1 + 6, s.y0 + 2 + (i * (tall(s) - 4)) / 3, z - 1], [s.x1 + 12, s.y0 + 2 + ((i + 0.7) * (tall(s) - 4)) / 3, z + 1], { bevel: 0.6, skip: ['back'], lines: 0.3 });
    }
  }
  for (const w of face.words) ink.write({ text: w.text, style: w.style, size: w.size, color: w.style === 'maker' ? dark : quiet }, w.x, w.y, z + 0.1);
  if (face.tape) stick(out, face.tape, z);
  if (face.lamp) out.lamps.push({ at: [o[0] + turn * face.lamp.x, o[1] + face.lamp.y, o[2] + turn * (z + 0.3)], turn, w: 2, h: 2, object, deviceId: d.device.id, portId: null });

  for (const j of ports) {
    const r = jackRect(j, d.template);
    const size = PORT_SIZE[j.kind];
    out.repeat(`jack:${j.kind}`, { at: [o[0] + turn * (r.x0 + r.x1) / 2, o[1] + (r.y0 + r.y1) / 2, o[2] + turn * z], turn, flip: j.flip, sx: j.w / size.w, sy: j.h / size.h, object });
    printJack(job, j, ports, face, z, panel, dark, o, turn);
  }
}

function printJack({ out, d, object, measure }: Job, j: PortBox, ports: PortBox[], face: Face, z: number, panel: boolean, color: string, o: V3, turn: 1 | -1): void {
  const width = (text: string): number => out.ink.width(text, 'number');
  const { number, light } = jackPrint(j, d.template, width, panel);
  if (number) out.ink.write({ text: j.label, style: 'number', size: number.size, color, align: 'center' }, number.x, number.y, z + 0.1);
  if (light) out.lamps.push({ at: [o[0] + turn * light.x, o[1] + light.y, o[2] + turn * (z + 0.3)], turn, w: 2.6, h: 1.5, object, deviceId: d.device.id, portId: j.id });
  const written = d.device.ports[j.id]?.label;
  if (!written || !panel) return;
  // Somebody's own words for this jack, on a strip of tape.
  const room = wordsRoom(j, ports, d.template, width, face.tape ? [face.tape.rect] : []);
  const strip = room && fitTape(written, room, measure, { most: 3.4, least: 1.3, at: 'middle' });
  if (strip) stick(out, strip, z);
}

/** One drive tray: a dark slot, a perforated front and a latch. */
function driveBay({ out }: Job, b: Rect, z: number, body: Paint): void {
  const s = out.solid;
  const tray = inset(b, 0.7);
  const upright = tall(b) > wide(b);
  const pale = isPale(body);
  const metal = { ...toned(body, pale ? 0.86 : 1.25), rough: 0.5 };
  s.coat(STEEL.hole).well(b, z, z - 4, { deep: 0.1 });
  s.coat(metal).roundBox(tray, z - 4, z + 0.9, { radius: 1, bevel: 0.5, back: false, lines: 0.45 });
  const grip = upright ? { x0: tray.x0 + 3, y0: tray.y0 + 4, x1: tray.x1 - 3, y1: tray.y0 + 22 } : { x0: tray.x0 + 2.6, y0: tray.y0 + 2.6, x1: tray.x0 + Math.min(20, wide(tray) * 0.2), y1: tray.y1 - 2.6 };
  const grille = upright ? { x0: tray.x0 + 3.4, y0: grip.y1 + 4, x1: tray.x1 - 3.4, y1: tray.y1 - 5 } : { x0: grip.x1 + 3, y0: tray.y0 + 2.8, x1: tray.x1 - 4, y1: tray.y1 - 2.8 };
  s.coat({ ...toned(body, pale ? 0.5 : 1.7), rough: 0.36 }).box([grip.x0, grip.y0, z + 0.5], [grip.x1, grip.y1, z + 2.1], { bevel: 0.6, skip: ['back'] });
  s.coat({ ...metal, pattern: 'dots' }).quad([grille.x0, grille.y0, z + 0.95], [grille.x1, grille.y0, z + 0.95], [grille.x1, grille.y1, z + 0.95], [grille.x0, grille.y1, z + 0.95], [0, 0, 1], [0, 0, wide(grille), tall(grille)]);
}

/** Mounting ears with their bolts. Narrow gear in a wide rack gets a plate each side that reaches the rails. */
function ears({ out, d, object }: Job, body: Paint, thick = 2.2): void {
  const { width: W, height: H, at, face } = d;
  const [lug, short] = [lugOf(d), shortOf(d)];
  const ys = H < 60 ? [6.35, H - 6] : [6.35, ...(H > 140 ? [H / 2] : []), H - 6];
  for (const side of [-1, 1]) {
    const plate = (from: number, to: number, paint: Paint, z0: number, z1: number, over = 0): void => {
      const [a, b] = [side * from, side * to];
      out.solid.coat(paint).box([Math.min(a, b), -over, z0], [Math.max(a, b), H + over, z1], { bevel: 0.6, lines: 0.5 });
    };
    plate(W / 2 - lug - 1, W / 2, body, 0, thick);
    // Just tall enough to meet the units above and below, so no daylight shows between them.
    if (short) { plate(W / 2 + 0.4, W / 2 + short, STEEL.rail, 0, thick, 0.4); plate(W / 2 - lug, W / 2 + lug, STEEL.rail, -2, 0, 0.4); }
    for (const edge of short ? [W / 2, W / 2 + short] : [W / 2]) for (const y of ys) {
      out.repeat('bolt', { at: [at[0] + face * side * (edge - 8.8), at[1] + y, at[2] + face * thick], turn: face, object });
    }
  }
}

/** A strip behind the top and bottom of a face that reaches the next unit's, so no daylight shows through the crack between the two. */
function lips({ out, d }: Job, body: Paint): void {
  // The ends are buried in the steel of the rails, or there would be a gap between the two.
  const [x, H] = [d.width / 2 - lugOf(d) + 2.2, d.height];
  out.solid.coat({ ...toned(body, 0.5), glass: 0 }).box([-x, -0.5, -2.6], [x, 0.9, -1.6], { bevel: 0 }).box([-x, H - 0.9, -1.4], [x, H + 0.5, -0.4], { bevel: 0 });
}

function rackGear(job: Job): void {
  const { out, d, measure } = job;
  const { solid } = out;
  const { template: t, width: W, height: H, depth: D, proud, at, face, device } = d;
  const body = FINISH[t.finish].body;
  const lug = lugOf(d);
  const front = layFace(device, t, d.plate, 'front', measure);
  solid.from(at, face); out.ink.from(at, face);
  ears(job, body); lips(job, body);
  const loose = (ports: PortBox[]): Rect[] => ports.filter((j) => j.kind === 'coax' || j.kind === 'usb').map((j) => inset(jackRect(j, t), 0.4));
  const holes = (f: Face, ports: PortBox[]): Rect[] => [...f.blocks, ...f.vents.map((v) => v.rect), ...f.bays, ...(f.screen ? [f.screen] : []), ...loose(ports)];
  solid.coat(body).roundBox({ x0: lug - W / 2, y0: 0, x1: W / 2 - lug, y1: H }, -1, proud, { radius: 1.4, bevel: 0.7, front: holes(front, d.plate.front), back: D < 20 ? [] : false, lines: 1 });
  furnish(job, front, d.plate.front, proud, body, at, face);
  if (D < 20) return;

  const w = W / 2 - lug - 3;
  const shell = toned(body, 0.92);
  solid.coat(shell).box([-w, 0.7, -D], [w, H - 0.7, -0.5], { bevel: 0.8, skip: ['front', 'back'], lines: 0.8 });
  if (D > 170 && t.kind !== 'patch-panel') for (const side of [-1, 1]) {
    // Vents down each side, just off the surface so the two never fight.
    const [x, z0, z1, h] = [side * (w + 0.06), -34, -Math.min(D - 30, 230), H - 12];
    const wdt = Math.abs(z1 - z0);
    solid.coat({ ...shell, pattern: 'mesh' });
    if (side > 0) solid.quad([x, 6, z0], [x, 6, z1], [x, 6 + h, z1], [x, 6 + h, z0], [1, 0, 0], [0, 0, wdt, h]); else solid.quad([x, 6, z1], [x, 6, z0], [x, 6 + h, z0], [x, 6 + h, z1], [-1, 0, 0], [0, 0, wdt, h]);
  }
  const rear: V3 = [at[0], at[1], at[2] - face * D];
  const away = face === 1 ? -1 : 1;
  const back = layFace(device, t, d.plate, 'rear', measure);
  solid.from(rear, away); out.ink.from(rear, away);
  if (device.kind === 'patch-panel') {
    solid.coat(shell).sheet({ x0: -w, y0: 0.7, x1: w, y1: H - 0.7 }, 0);
    return;
  }
  solid.coat(shell).sheet({ x0: -w + 0.6, y0: 1.3, x1: w - 0.6, y1: H - 1.3 }, 0, 1, holes(back, d.plate.rear));
  furnish(job, back, d.plate.rear, 0, shell, rear, away);
}

/** A thin plate with jacks through it: the punched-down backs show from behind. */
function patchPanel(job: Job): void {
  const { out, d, measure, object } = job;
  const { template: t, width: W, height: H, proud, at, face, device } = d;
  const body = FINISH[t.finish].body;
  const lug = lugOf(d);
  const front = layFace(device, t, d.plate, 'front', measure);
  out.solid.from(at, face); out.ink.from(at, face);
  ears(job, body); lips(job, body);
  out.solid.coat(body).roundBox({ x0: lug - W / 2, y0: 0, x1: W / 2 - lug, y1: H }, 0, proud, { radius: 1.2, bevel: 0.6, front: front.blocks, back: front.blocks, lines: 1 });
  furnish(job, front, d.plate.front, proud, body, at, face);
  // A lip along the top and bottom keeps the plate stiff, and a bar at the back holds the cables up.
  for (const y of [0.4, H - 1.8]) out.solid.coat(body).box([lug - W / 2, y, -16], [W / 2 - lug, y + 1.4, 0.4], { bevel: 0.3, skip: ['front'], lines: 0.4 });
  const reach = Math.min(d.depth, 96);
  if (reach > 60) {
    const x = W / 2 - lug - 6;
    out.solid.coat(STEEL.rack).bar(bent([[-x, 5, 0], [-x, 5, -reach], [x, 5, -reach], [x, 5, 0]], 12), 2.2, 10);
  }
  for (const j of d.plate.front) {
    const r = jackRect(j, t);
    out.repeat('punched', { at: [at[0] + face * (r.x0 + r.x1) / 2, at[1] + (r.y0 + r.y1) / 2, at[2] - face * Math.min(PANEL_BACK, d.depth)], turn: face === 1 ? -1 : 1, object });
  }
}

function cableTidy(job: Job): void {
  const { out, d, measure } = job;
  const { template: t, width: W, height: H, proud, at, face, device } = d;
  const body = FINISH[t.finish].body;
  const lug = lugOf(d);
  out.solid.from(at, face); out.ink.from(at, face);
  ears(job, body); lips(job, body);
  const front = layFace(device, t, d.plate, 'front', measure);
  const brush = isBrush(d);
  const slot = { x0: lug - W / 2 + 14, y0: H / 2 - 9, x1: W / 2 - lug - 14, y1: H / 2 + 9 };
  out.solid.coat(body).roundBox({ x0: lug - W / 2, y0: 0, x1: W / 2 - lug, y1: H }, 0, proud, { radius: 1.2, bevel: 0.6, front: brush ? [slot] : [], back: brush ? [slot] : [], lines: 1 });
  if (brush) { out.solid.coat(STEEL.bristle).sheet(slot, proud - 0.8).sheet(slot, 0.8, -1); return; }
  for (const ring of ringsOn(d)) {
    out.solid.coat({ ...STEEL.plastic, color: '#1a1e20', rough: 0.36, glass: 0.7 }).bar(bent(ring, 9), RING_ROD, 24);
    for (const [i, p] of ring.slice(1).entries()) out.solid.edge(ring[i], p, 0.5);
  }
  if (front.tape) stick(out, front.tape, proud);
}

/** A tray that small gear stands on. */
function tray(job: Job): void {
  const { out, d, measure } = job;
  const { template: t, width: W, height: H, depth: D, proud, at, face, device } = d;
  const body = FINISH[t.finish].body;
  const lug = lugOf(d);
  const x = W / 2 - lug - 2;
  out.solid.from(at, face); out.ink.from(at, face);
  ears(job, body);
  out.solid.coat(body).box([-x, 0, 0], [x, LIP, proud], { bevel: 0.7, lines: 0.8 }).box([-x, 1, -D], [x, 2.8, 0.2], { bevel: 0.4, lines: 0.5 });
  for (const side of [-1, 1]) {
    const [a, b] = [side * x, side * (x - 1.8)];
    const [x0, x1] = [Math.min(a, b), Math.max(a, b)];
    const back = Math.max(-D, -260);
    out.solid.quad([x1, 2, 0], [x1, 2, back], [x1, 12, back], [x1, H - 1, 0], [1, 0, 0]).quad([x0, 2, back], [x0, 2, 0], [x0, H - 1, 0], [x0, 12, back], [-1, 0, 0]);
    out.solid.edge([a, H - 1, 0], [a, 12, back], 0.4);
  }
  const front = layFace(device, t, d.plate, 'front', measure);
  if (!front.tape) return;
  const small = fitTape(device.name, { x0: -x + 6, y0: 1, x1: x - 6, y1: 9.8 }, measure, { least: 2.6 });
  if (small) stick(out, small, proud);
}

function blank(job: Job): void {
  const { out, d, measure } = job;
  const { template: t, width: W, height: H, proud, at, face, device } = d;
  const body = FINISH[t.finish].body;
  const lug = lugOf(d);
  out.solid.from(at, face); out.ink.from(at, face);
  ears(job, body); lips(job, body);
  out.solid.coat(body).roundBox({ x0: lug - W / 2, y0: 0, x1: W / 2 - lug, y1: H }, 0, proud, { radius: 1.2, bevel: 0.7, back: [], lines: 1 });
  const x = W / 2 - lug - 9;
  for (const y of [H * 0.24, H * 0.76]) out.solid.box([-x, y - 1.6, proud - 0.4], [x, y + 1.6, proud + 0.9], { bevel: 0.8, skip: ['back'] });
  const front = layFace(device, t, d.plate, 'front', measure);
  if (front.tape) stick(out, { ...front.tape }, proud + 0.95);
}

/** Small gear with rounded corners and rubber feet. */
function desktopGear(job: Job, lift: number): void {
  const { out, d, measure } = job;
  const { template: t, width: W, height: H, depth: D, at, face, device } = d;
  const { solid } = out;
  const body = FINISH[t.finish].body;
  const front = layFace(device, t, d.plate, 'front', measure);
  const back = layFace(device, t, d.plate, 'rear', measure);
  const loose = (ports: PortBox[]): Rect[] => ports.filter((j) => j.kind === 'coax' || j.kind === 'usb').map((j) => inset(jackRect(j, t), 0.4));
  const holes = (f: Face, ports: PortBox[]): Rect[] => [...f.blocks, ...f.vents.map((v) => v.rect), ...f.bays, ...(f.screen ? [f.screen] : []), ...loose(ports)];
  const mirror = (r: Rect): Rect => ({ ...r, x0: -r.x1, x1: -r.x0 });
  solid.from(at, face); out.ink.from(at, face);
  const radius = Math.min(4, H * 0.12, W * 0.06);
  solid.coat(body).roundBox({ x0: -W / 2, y0: 0, x1: W / 2, y1: H }, -D, 0, { radius, bevel: Math.min(1.3, radius * 0.6), front: holes(front, d.plate.front), back: holes(back, d.plate.rear).map(mirror), lines: 1 });
  furnish(job, front, d.plate.front, 0, body, at, face);
  solid.from(at, face);
  if (lift > 1) for (const [sx, sz] of [[-1, -14], [1, -14], [-1, 14 - D], [1, 14 - D]]) solid.coat({ ...STEEL.hole, glass: 0 }).box([sx * (W / 2 - 14) - 5, -lift, sz - 5], [sx * (W / 2 - 14) + 5, 0.2, sz + 5], { bevel: 0.8 });
  if (H < 90 && D > 70 && W > 80) {
    // Vents in the lid, towards the back.
    const [w, h] = [Math.floor((W - 36) / 34) * 34, Math.floor((D * 0.42) / 5.4) * 5.4];
    const [y, z] = [H + 0.06, -D * 0.72];
    solid.coat({ ...body, pattern: 'slots' }).quad([-w / 2, y, z + h / 2], [w / 2, y, z + h / 2], [w / 2, y, z - h / 2], [-w / 2, y, z - h / 2], [0, 1, 0], [0, 0, w, h]);
  }
  if (!front.tape) nameOnTop(job, W, H, D);
  const rear: V3 = [at[0], at[1], at[2] - face * D];
  const away = face === 1 ? -1 : 1;
  solid.from(rear, away); out.ink.from(rear, away);
  furnish(job, back, d.plate.rear, 0, body, rear, away);
}

/** When the front is all jacks, the name goes on the front edge of the lid. */
function nameOnTop({ out, d, measure }: Job, W: number, H: number, D: number): void {
  const tape = fitTape(d.device.name, { x0: 6 - W / 2, y0: 0, x1: W / 2 - 6, y1: Math.min(12, D * 0.2) }, measure, { at: 'middle' });
  if (!tape) return;
  const { rect: r, size, lines } = tape;
  out.solid.coat(STEEL.tape).box([r.x0, H, -8 - r.y1], [r.x1, H + 0.25, -8 - r.y0], { bevel: 0.1, skip: ['bottom'], lines: 0.25 });
  lines.forEach((text, i) => out.ink.write({ text, style: 'tape', size, color: TAPE_INK, align: 'center' }, (r.x0 + r.x1) / 2, 8 + (r.y0 + r.y1) / 2 + ((lines.length - 1) / 2 - i) * size * 1.12, H + 0.35, true));
}

/** Adds one device to the parts being collected. */
export function addDevice(out: Parts, d: DeviceSpot, object: number, measure: Measure, lift = 3.2): void {
  const job: Job = { out, d, object, measure };
  out.solid.of(object); out.ink.of(object);
  if (d.template.form !== 'rack') desktopGear(job, lift);
  else if (d.device.kind === 'patch-panel') patchPanel(job);
  else if (d.device.kind === 'cable-manager') cableTidy(job);
  else if (d.device.kind === 'shelf') tray(job);
  else if (d.device.kind === 'blank') blank(job);
  else rackGear(job);
}
