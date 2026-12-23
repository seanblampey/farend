// What must be true of every map, whatever is on it. Used by the tests.
import type { Plan } from './plan.ts';
import type { Box } from './flat.ts';
import type { Wiring } from './wiring.ts';

type Seg = { lead: string; a: number; b: number; at: number };
const hit = (a: Box, b: Box, slack = 0): boolean => a.x < b.x + b.w - slack && b.x < a.x + a.w - slack && a.y < b.y + b.h - slack && b.y < a.y + a.h - slack;
const words = (text: string, size: number): number => text.length * size * 0.56;

/** Everything wrong with a plan, in words. Empty when it is fine. */
export function faults(plan: Plan, w: Wiring, most = 12): string[] {
  const out: string[] = [];
  const say = (text: string): void => { if (out.length < most) out.push(text); };
  for (const id of w.things.keys()) if (!plan.things.has(id)) say(`${id} is not on the map`);
  for (const id of w.leads.keys()) if (!plan.leads.has(id)) say(`lead ${id} is not on the map`);
  if (plan.things.size > w.things.size) say('something is on the map that is not in the record');

  const things = [...plan.things.values()].sort((a, b) => a.x - b.x);
  const titles = plan.headings.map((h) => ({ id: `heading ${h.text}`, x: h.x, y: h.y + 6, w: Math.min(h.w, words(h.text + h.detail, [22, 16, 14][h.level - 1])), h: [30, 22, 18][h.level - 1] }));
  const boxes = [...things, ...titles].sort((a, b) => a.x - b.x);
  boxes.forEach((a, i) => {
    for (let k = i + 1; k < boxes.length && boxes[k].x < a.x + a.w - 0.5; k++) if (hit(a, boxes[k], 0.5)) say(`${a.id} and ${boxes[k].id} overlap`);
    if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > plan.w + 0.5 || a.y + a.h > plan.h + 0.5) say(`${a.id} is outside the sheet`);
  });

  const across: Seg[] = [];
  const down: Seg[] = [];
  for (const { id, points } of plan.leads.values()) {
    const lead = w.leads.get(id);
    for (const [end, p] of [[lead?.from, points[0]], [lead?.to, points[points.length - 1]]] as const) {
      const box = end && plan.things.get(end.thing);
      if (!box || p[0] < box.x - 12 || p[0] > box.x + box.w + 12 || p[1] < box.y - 12 || p[1] > box.y + box.h + 12) say(`lead ${id} does not reach ${end?.thing}`);
    }
    for (let i = 1; i < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
      if (Math.abs(ax - bx) < 0.01) down.push({ lead: id, at: ax, a: Math.min(ay, by), b: Math.max(ay, by) });
      else if (Math.abs(ay - by) < 0.01) across.push({ lead: id, at: ay, a: Math.min(ax, bx), b: Math.max(ax, bx) });
      else say(`lead ${id} runs at an angle`);
    }
  }
  for (const list of [across, down]) {
    list.sort((a, b) => a.at - b.at);
    list.forEach((a, i) => { for (let k = i + 1; k < list.length && list[k].at - a.at < 2.4; k++) { const b = list[k]; if (b.lead !== a.lead && Math.min(a.b, b.b) - Math.max(a.a, b.a) > 1) say(`leads ${a.lead} and ${b.lead} lie on top of each other at ${Math.round(a.at)}`); } });
  }
  const crosses = (box: Box & { id: string }, own: (lead: string) => boolean): void => {
    for (const s of across) if (s.at > box.y + 1 && s.at < box.y + box.h - 1 && s.a < box.x + box.w - 2 && s.b > box.x + 2 && !own(s.lead)) say(`lead ${s.lead} runs across ${box.id}`);
    for (const s of down) if (s.at > box.x + 1 && s.at < box.x + box.w - 1 && s.a < box.y + box.h - 2 && s.b > box.y + 2 && !own(s.lead)) say(`lead ${s.lead} runs down through ${box.id}`);
  };
  const mine = new Map([...w.leadsOf].map(([id, leads]) => [id, new Set(leads)]));
  for (const box of things) crosses(box, (lead) => box.look !== 'plate' && !!mine.get(box.id)?.has(lead));
  for (const box of titles) crosses(box, () => false);
  const tapes = plan.tapes.map((t) => ({ ...t, id: `the tape on ${t.leads[0]}` })).sort((a, b) => a.x - b.x);
  for (const t of tapes) crosses({ ...t, y: t.y + 3, h: t.h - 6 }, (lead) => t.leads.includes(lead));
  tapes.forEach((a, i) => { for (let k = i + 1; k < tapes.length && tapes[k].x < a.x + a.w; k++) if (hit(a, tapes[k], 1)) say(`${a.id} covers ${tapes[k].id}`); });
  for (const a of tapes) for (const b of things) { if (b.x > a.x + a.w) break; if (hit(a, b, 1)) say(`${a.id} covers ${b.id}`); }
  return out;
}

/** How many times leads cross each other. */
export function crossingsIn(plan: Plan): number {
  let n = 0;
  const across: Seg[] = [];
  const down: Seg[] = [];
  for (const { id, points } of plan.leads.values()) for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    if (ax === bx) down.push({ lead: id, at: ax, a: Math.min(ay, by), b: Math.max(ay, by) }); else across.push({ lead: id, at: ay, a: Math.min(ax, bx), b: Math.max(ax, bx) });
  }
  for (const a of across) for (const d of down) if (a.lead !== d.lead && d.at > a.a + 0.5 && d.at < a.b - 0.5 && a.at > d.a + 0.5 && a.at < d.b - 0.5) n++;
  return n;
}
