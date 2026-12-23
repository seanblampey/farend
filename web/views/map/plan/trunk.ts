// The line the internet comes in on: internet box, router or firewall, main switch. Side by side along the top on a wide screen,
// one above the other on a phone, with everything else in a field underneath.
import { comingIn, everything, farSide, goingOut, kidBlocks, leadOf, PLATE_EDGE, plateHeight, plateWidth, tapeText, thing, under, type Making, type More } from './blocks.ts';
import { layField, passing, type Laid, type Top } from './field.ts';
import { pack } from './pack.ts';
import { at, type Block, type Part, type Point } from './parts.ts';
import { NAME_GROWS, nameWidth, pitchFor, TAPE_GAP, tapeWidth } from './sizes.ts';
import { sizeOf } from './wiring.ts';

/** Another way in: an internet cable of its own, perhaps through a modem of its own, joining the main line part way along. */
type Spare = { way: string | null; chain: string[]; lead: string; joins: string };

/** Follows the main line outwards for as long as one thing carries more than everything beside it put together. */
function mainLine(m: Making, root: string): string[] {
  const { w, z } = m;
  const was = m.keep[`line/${root}`]?.[0] ?? [];
  const line = [root];
  while (line.length < z.trunk) {
    const last = line[line.length - 1];
    const kids = thing(w, last).kids;
    const next = m.kidsOf(last);
    if (z.shape === 'tall') { if (kids.length === 1 && next.length === 1 && thing(w, next[0]).plate) line.push(next[0]); else break; continue; }
    const sizes = next.map((k) => ({ k, n: thing(w, k).plate ? sizeOf(w, k) : 0 })).sort((a, b) => b.n - a.n);
    const most = sizes[0];
    const rest = kids.reduce((sum, k) => sum + sizeOf(w, k), 0) - (most?.n ?? 0);
    // A line that was already drawn this way stays, until it is clearly wrong.
    if (!most?.n || !(most.n > rest || (was[line.length] === most.k && most.n > rest * 0.6))) break;
    line.push(most.k);
  }
  m.now[`line/${root}`] = [line];
  return line;
}

/** Internet connections that do nothing but back up another one are drawn beside it. */
function findSpares(m: Making, root: string, line: string[], drawn: Set<string>): Spare[] {
  const { w } = m;
  const spares: Spare[] = [];
  for (const id of line) for (const x of comingIn(m, id)) if (thing(w, leadOf(w, x).from.thing).kind === 'internet' && !(id === root && x === mainWay(m, root))) spares.push({ way: x, chain: [], lead: x, joins: id });
  for (const other of w.roots) {
    if (other === root || drawn.has(other)) continue;
    if (m.byRoom && thing(w, other).room !== thing(w, root).room) continue;
    const all = everything(m, other);
    if (all.length > 3 || all.some((id) => thing(w, id).kids.length > 1 || thing(w, id).kids.length !== m.kidsOf(id).length || !thing(w, id).plate)) continue;
    const end = all[all.length - 1];
    const across = all.flatMap((id) => comingIn(m, id).filter((x) => thing(w, leadOf(w, x).from.thing).kind !== 'internet' && !all.includes(leadOf(w, x).from.thing === id ? leadOf(w, x).to.thing : leadOf(w, x).from.thing)));
    const lead = across.length === 1 ? leadOf(w, across[0]) : null;
    const joins = lead && (lead.from.thing === end ? lead.to.thing : lead.to.thing === end ? lead.from.thing : null);
    const way = mainWay(m, other);
    if (!lead || !joins || !line.includes(joins) || (w.leadsOf.get(other) ?? []).filter((x) => thing(w, leadOf(w, x).from.thing).kind === 'internet').length !== 1) continue;
    spares.push({ way, chain: all, lead: lead.id, joins });
  }
  return spares;
}

const mainWay = (m: Making, root: string): string | null => (m.w.leadsOf.get(root) ?? []).find((x) => thing(m.w, leadOf(m.w, x).from.thing).kind === 'internet') ?? null;

/** About how wide an internet marker needs to be. */
const markerWidth = (name: string): number => Math.min(268, Math.max(118, Math.ceil(nameWidth(name, 12.5) * NAME_GROWS) + 32));

/** The main line and everything that hangs from it. Adds every way in that it draws to `drawn`, so nothing is drawn twice. */
export function systemBlock(m: Making, root: string, drawn: Set<string>, more?: More): Block {
  const line = mainLine(m, root);
  drawn.add(root);
  const spares = findSpares(m, root, line, drawn);
  for (const s of spares) if (s.chain.length) drawn.add(s.chain[0]);
  return (m.z.shape === 'tall' ? column : row)(m, root, line, spares, more);
}

type Column = { main: string | null; /** Whatever stands under it. */ spare: string[]; x: number; w: number };

function row(m: Making, root: string, line: string[], spares: Spare[], more?: More): Block {
  const { w, z } = m;
  const way = mainWay(m, root);
  const inLine = new Set(line);
  const beside = new Set([...(way ? [way] : []), ...spares.flatMap((s) => [s.lead, ...(s.way ? [s.way] : [])])]);
  line.forEach((id, i) => { for (const x of w.leadsOf.get(id) ?? []) { const lead = leadOf(w, x); const far = lead.from.thing === id ? lead.to.thing : lead.from.thing; if (far === line[i + 1] || far === line[i - 1]) beside.add(x); } });
  for (const s of spares) for (const id of s.chain) for (const x of w.leadsOf.get(id) ?? []) beside.add(x);
  const drops = new Map(line.map((id) => [id, (w.leadsOf.get(id) ?? []).filter((x) => !beside.has(x))]));

  // Columns. A backup sits under the main line where nothing has to drop past it, or in a column of its own.
  const cols: Column[] = line.map((id) => ({ main: id, spare: [], x: 0, w: 0 }));
  spares.forEach((s) => {
    let end = cols.findIndex((c) => c.main === s.joins);
    const n = s.chain.length;
    const free = end >= n && cols.slice(end - n, end).every((c) => !c.main || !drops.get(c.main)?.length);
    if (!free) { cols.splice(end, 0, ...s.chain.map((): Column => ({ main: null, spare: [], x: 0, w: 0 }))); end += n; }
    s.chain.forEach((id, i) => { cols[end - n + i].spare.push(id); });
  });

  /** Leads into the left side of a plate on the line, top to bottom. */
  const into = (id: string): string[] => {
    const i = line.indexOf(id);
    const direct = i ? [...beside].filter((x) => { const l = leadOf(w, x); return [l.from.thing, l.to.thing].includes(line[i - 1]) && [l.from.thing, l.to.thing].includes(id); }).sort((a, b) => (a === thing(w, id).up?.lead ? -1 : b === thing(w, id).up?.lead ? 1 : a.localeCompare(b))) : way ? [way] : [];
    return [...direct, ...spares.filter((s) => s.joins === id).map((s) => s.lead)];
  };
  const high = Math.max(...line.map((id) => plateHeight(z, into(id).length)));
  const rowY = (r: number): number => high + 24 + r * (z.plateHigh + 18);
  const h = spares.length ? rowY(spares.length - 1) + z.plateHigh : high;

  const markers = [way, ...spares.map((s) => s.way)].filter((x): x is string => !!x).map((x) => markerWidth(thing(w, leadOf(w, x).from.thing).name));
  let x = markers.length ? Math.max(...markers) + 24 + spares.filter((s) => s.joins === root).length * z.pitch : 0;
  cols.forEach((c, i) => {
    c.x = x;
    c.w = Math.max(c.main ? plateWidth(z, thing(w, c.main).name, (drops.get(c.main) as string[]).length) : z.plate, ...c.spare.map((id) => plateWidth(z, thing(w, id).name)));
    const next = cols[i + 1];
    const tapes = next?.main ? into(next.main).filter((k) => !spares.some((s) => s.lead === k)).map((k) => tapeWidth(tapeText(leadOf(w, k), next.main as string))) : [];
    x += c.w + Math.max(z.reach, ...tapes.map((t) => t + 28));
  });
  const last = cols[cols.length - 1];
  const width = last.x + last.w;

  // The field first, as it says where the last plate should stand.
  const pitch = pitchFor(z, Math.max(...line.map((id) => (drops.get(id) as string[]).length)));
  const kids = line.map((id) => kidBlocks(m, id, m.kidsOf(id).filter((k) => !inLine.has(k))));
  const end = kids.pop() as { lists: Block[]; hubs: Block[] };
  const before = kids.flatMap((k) => [...k.lists, ...k.hubs]);
  const tops: Top[] = cols.filter((c) => c.main).map((c) => ({ from: c.x + PLATE_EDGE, to: c.x + c.w - PLATE_EDGE, y: high - h, leads: drops.get(c.main as string) as string[], give: c === last && cols.length > 1 ? 200 : 0 }));
  const key = `under/${root}`;
  const lay = (hubsFirst: boolean) => {
    const blocks = [...before, ...(hubsFirst ? [...end.hubs, ...end.lists] : [...end.lists, ...end.hubs]), ...(more?.blocks ?? [])];
    const stacks = pack(blocks, { gap: z.gap, gutter: z.gutter, pitch, aspect: z.aspect, above: h + 90 + (more?.below ?? 0), least: width, keep: m.keep[key] });
    return {
      hubsFirst, stacks,
      laid: layField({
        pitch, gap: z.gap, gutter: z.gutter, tops, stacks, indent: 0, under: { x: last.x + last.w / 2, most: width }, fit: { aspect: z.aspect, above: h + (more?.below ?? 0), was: m.keep[`shift/${key}`] },
        through: passing(stacks, more?.through ?? [], (lead) => stacks.findIndex((s) => s.some((b) => b.docks.length && [leadOf(w, lead).from.thing, leadOf(w, lead).to.thing].includes(b.from ?? '')))),
      }),
    };
  };
  // Switches with things of their own can stand before the lists or after them. Whichever comes out better, but not one way today and the other tomorrow.
  const was = m.keep[`order/${root}`]?.[0][0];
  const ways = (more?.through.length ? [false] : end.hubs.length && end.lists.length ? [true, false] : [true]).map(lay).sort((a, b) => a.laid.cost * (was === String(a.hubsFirst) ? 0.8 : 1) - b.laid.cost * (was === String(b.hubsFirst) ? 0.8 : 1));
  const { laid, stacks, hubsFirst } = ways[0];
  m.now[`order/${root}`] = [[String(hubsFirst)]];
  m.now[key] = stacks.map((s) => s.map((b) => b.key));
  m.now[`shift/${key}`] = laid.shifts;
  last.x += laid.moved;

  const parts: Part[] = [];
  const box = (id: string): Column => cols.find((c) => c.main === id || c.spare.includes(id)) as Column;
  const run = (lead: string, points: Point[], tape?: { x: number; y: number }): void => {
    parts.push({ type: 'run', lead, points });
    const l = leadOf(w, lead);
    const text = tapeText(l, l.to.thing);
    if (tape && text) { const tw = tapeWidth(text); parts.push({ type: 'tape', lead, x: tape.x - tw / 2, y: tape.y, w: tw }); }
  };
  const marker = (x: string, y: number, to: number): void => {
    const id = leadOf(w, x).from.thing;
    parts.push({ type: 'thing', id, look: 'marker', x: 0, y, w: markerWidth(thing(w, id).name), h: z.plateHigh });
    if (to > 0) parts.push({ type: 'run', lead: x, points: [[MARKER_EDGE, y + z.line], [to, y + z.line]] });
  };
  line.forEach((id, i) => {
    const c = box(id);
    parts.push({ type: 'thing', id, look: 'plate', x: c.x, y: 0, w: c.w, h: high });
    if (!i) { if (way) marker(way, 0, c.x); return; }
    const from = box(line[i - 1]);
    into(id).forEach((lead, k) => { if (!spares.some((s) => s.lead === lead)) { const y = z.line + k * z.dock; run(lead, [[from.x + from.w, y], [c.x, y]], { x: (from.x + from.w + c.x) / 2, y }); } });
  });
  spares.forEach((s, r) => {
    const y = rowY(r);
    const target = box(s.joins);
    const dock = z.line + into(s.joins).indexOf(s.lead) * z.dock;
    const turn = target.x - 16 - (spares.filter((o, i) => o.joins === s.joins && i > r).length) * z.pitch;
    s.chain.forEach((id, i) => {
      const c = box(id);
      parts.push({ type: 'thing', id, look: 'plate', x: c.x, y, w: c.w, h: z.plateHigh });
      if (i) { const from = box(s.chain[i - 1]); run(thing(w, id).up?.lead as string, [[from.x + from.w, y + z.line], [c.x, y + z.line]], { x: (from.x + from.w + c.x) / 2, y: y + z.line }); }
    });
    const lastBox = s.chain.length ? box(s.chain[s.chain.length - 1]) : null;
    if (s.way) marker(s.way, y, s.chain.length ? box(s.chain[0]).x : 0);
    const start = lastBox ? lastBox.x + lastBox.w : MARKER_EDGE;
    run(s.lead, [[start, y + z.line], [turn, y + z.line], [turn, dock], [target.x, dock]], lastBox ? { x: start + 26, y: y + z.line } : undefined);
  });
  return under({ key: `system/${root}`, w: last.x + last.w, h, docks: [], parts }, laid);
}

/** Where the cable leaves the round socket at the start of an internet marker. */
export const MARKER_EDGE = 20;

/** For narrow screens: every piece of gear on the main line straight above the next, with any backups tucked in under what they join. */
function column(m: Making, root: string, line: string[], spares: Spare[], more?: More): Block {
  const { w, z } = m;
  const way = mainWay(m, root);
  const parts: Part[] = [];
  const docks: Block['docks'] = [];
  const mine = new Set(spares.flatMap((s) => [s.lead, s.way]));
  const between = (a: string, b: string): string[] => goingOut(m, a).filter((x) => farSide(leadOf(w, x), a) === b);
  let y = 0;
  /** Where the leads into the next plate are, and how far down they have come. */
  let coming = new Map<string, number>();
  let from = 0;
  let laid: Laid | null = null;
  let width = 0;
  if (way) {
    const id = leadOf(w, way).from.thing;
    parts.push({ type: 'thing', id, look: 'marker', x: DOWN - z.pitch - MARKER_EDGE / 2, y: 0, w: markerWidth(thing(w, id).name), h: 40 });
    coming.set(way, DOWN - z.pitch); // straight over the main line
    from = 20 + MARKER_EDGE / 2;
    y = 40 + 16;
    width = DOWN - z.pitch - MARKER_EDGE / 2 + markerWidth(thing(w, id).name);
  }
  line.forEach((id, i) => {
    const last = i === line.length - 1;
    const next = last ? goingOut(m, id) : between(id, line[i + 1]);
    const here = spares.filter((s) => s.joins === id);
    const outside = comingIn(m, id).filter((x) => !coming.has(x) && !mine.has(x));
    const pitch = pitchFor(z, next.length);
    const box = { w: plateWidth(z, thing(w, id).name, next.length + here.length), h: plateHeight(z, outside.length) };
    for (const [lead, x] of coming) parts.push({ type: 'run', lead, points: [[x, from], [x, y]] });
    const taped = [...coming].filter(([lead]) => tapeText(leadOf(w, lead), id));
    if (taped.length) {
      // Leads that run side by side share one piece of tape.
      const wide = tapeWidth(taped.map(([lead]) => tapeText(leadOf(w, lead), id)).join(', '));
      const middle = (taped[0][1] + taped[taped.length - 1][1]) / 2;
      parts.push({ type: 'tape', lead: taped[0][0], with: taped.slice(1).map(([lead]) => lead), x: Math.max(0, middle - wide / 2), y: y - z.reach / 2, w: wide });
    }
    parts.push({ type: 'thing', id, look: 'plate', x: 0, y, w: box.w, h: box.h });
    outside.forEach((lead, k) => docks.push({ lead, y: y + z.line + k * z.dock }));
    width = Math.max(width, box.w);
    from = y + box.h;
    const own = last ? kidBlocks(m, id) : { lists: [], hubs: [] };
    const blocks = [...here.map((s) => spareBlock(m, s)), ...own.lists, ...own.hubs, ...(last ? more?.blocks ?? [] : [])];
    const field = layField({
      pitch, gap: z.gap, gutter: z.gutter, indent: DOWN - pitch, stacks: blocks.length ? [blocks] : [],
      tops: [{ from: PLATE_EDGE, to: box.w - PLATE_EDGE, y: 0, leads: [...next, ...here.map((s) => s.lead)] }],
      through: passing([], last ? more?.through ?? [] : next, () => 0),
    });
    if (last) { laid = field; return; }
    parts.push(at({ key: '', w: field.w, h: field.h, docks: [], parts: field.parts }, 0, from));
    coming = field.through;
    width = Math.max(width, field.w);
    from += field.h;
    y = from + z.reach;
  });
  return under({ key: `system/${root}`, w: width, h: from, docks, parts }, laid as unknown as Laid);
}
/** How far in the first lead comes down on a narrow screen. */
const DOWN = 30;

/** Another way in, hanging under the gear it backs up. */
function spareBlock(m: Making, s: Spare): Block {
  const { w, z } = m;
  const parts: Part[] = [];
  let width = 0;
  const marker = (x: number, y: number): void => {
    if (!s.way) return;
    const id = leadOf(w, s.way).from.thing;
    const wide = markerWidth(thing(w, id).name);
    parts.push({ type: 'thing', id, look: 'marker', x, y, w: wide, h: 40 });
    width = Math.max(width, x + wide);
  };
  if (!s.chain.length) { marker(0, 0); return { key: `spare/${s.lead}`, w: width, h: 40, docks: [{ lead: s.lead, y: 20 }], parts }; }
  const [tape, chain] = [tapeWidth(tapeText(leadOf(w, s.lead), s.joins === leadOf(w, s.lead).from.thing ? leadOf(w, s.lead).to.thing : leadOf(w, s.lead).from.thing)), [...s.chain].reverse()];
  const x = tape + TAPE_GAP + 2;
  let y = 0;
  parts.push({ type: 'run', lead: s.lead, points: [[0, z.line], [x, z.line]] }, { type: 'tape', lead: s.lead, x: 0, y: z.line, w: tape });
  chain.forEach((id, i) => {
    const wide = plateWidth(z, thing(w, id).name);
    parts.push({ type: 'thing', id, look: 'plate', x, y, w: wide, h: z.plateHigh });
    width = Math.max(width, x + wide);
    const up = i + 1 < chain.length ? thing(w, id).up?.lead : s.way;
    const bottom = y + z.plateHigh;
    y = bottom + z.reach;
    if (up) parts.push({ type: 'run', lead: up, points: [[x + DOWN, bottom], [x + DOWN, i + 1 < chain.length ? y : bottom + 14 + 20 - MARKER_EDGE / 2]] });
    if (i + 1 === chain.length) { marker(x + DOWN - MARKER_EDGE / 2, bottom + 14); y = bottom + 14 + 40; }
  });
  return { key: `spare/${s.lead}`, w: width, h: y, docks: [{ lead: s.lead, y: z.line }], parts };
}
