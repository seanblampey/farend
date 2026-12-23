// What stands out on the map when something is chosen: its way back to the internet, and what stops if it stops.
import type { Target } from '../../../shared/live.ts';
import { lookup } from '../../../shared/lookup.ts';
import type { Site } from '../../../shared/schema.ts';
import { dependsOn, dependsOnCable, networkMap } from '../../../shared/trace.ts';
import type { Hit } from './drawing/lines.ts';
import type { Lead, Thing, Wiring } from './plan/wiring.ts';

/** Things and leads to pick out, the chosen one first. */
export type Follow = { things: string[]; leads: string[] };

/** From something back to where the internet comes in. */
export function wayBack(w: Wiring, hit: Hit): Follow {
  const out: Follow = { things: [], leads: [] };
  let id: string | null = hit.id;
  if (hit.type === 'lead') {
    const lead = w.leads.get(hit.id);
    if (!lead) return out;
    // When nothing gets out this way, it is just the lead and what is on each end of it.
    if (w.things.get(lead.to.thing)?.up?.lead !== lead.id) return { things: [lead.to.thing, lead.from.thing], leads: [lead.id] };
    id = lead.to.thing;
  }
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    const t: Thing | undefined = w.things.get(id);
    if (!t) break;
    seen.add(id);
    out.things.push(id);
    if (!t.up) {
      const way = (w.leadsOf.get(id) ?? []).map((x) => w.leads.get(x) as Lead).find((k) => w.things.get(k.from.thing)?.kind === 'internet' && k.role === 'feed') ?? null;
      if (way) { out.leads.push(way.id); out.things.push(way.from.thing === id ? way.to.thing : way.from.thing); }
      break;
    }
    out.leads.push(t.up.lead);
    // A recorder does not pass the internet on, so nothing behind it has a way out past it.
    if (w.leads.get(t.up.lead)?.role === 'aside' && w.things.get(t.up.id)?.up) { out.things.push(t.up.id); break; }
    id = t.up.id;
  }
  return out;
}

/** What a selected thing is on the map. Panels and racks are not drawn, so what runs through them or stands in them is picked out instead. */
export function followTarget(site: Site, w: Wiring, t: Target | null): Follow & { hit: Hit | null } {
  const none = { things: [], leads: [], hit: null };
  if (!t) return none;
  const as = (hit: Hit): Follow & { hit: Hit } => ({ ...wayBack(w, hit), hit });
  const through = (cable: (id: string) => boolean): string[] => [...w.leads.values()].filter((k) => k.cables.some(cable)).map((k) => k.id);
  if (t.type === 'device' && w.things.has(t.id)) return as({ type: 'thing', id: t.id });
  if (t.type === 'cable') { const [lead] = through((id) => id === t.id); return lead ? as({ type: 'lead', id: lead }) : none; }
  if (t.type === 'port' || t.type === 'device') {
    const at = new Set((lookup(site).cablesOf.get(t.type === 'port' ? t.deviceId : t.id) ?? []).filter((c) => t.type === 'device' || [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === t.deviceId && e.portId === t.portId)).map((c) => c.id));
    const leads = through((id) => at.has(id));
    if (t.type === 'port' && leads.length === 1) return as({ type: 'lead', id: leads[0] });
    if (t.type === 'port' && w.things.has(t.deviceId)) return as({ type: 'thing', id: t.deviceId });
    return { things: [...new Set(leads.flatMap((id) => { const k = w.leads.get(id) as Lead; return [k.to.thing, k.from.thing]; }))], leads, hit: null };
  }
  if (t.type === 'rack') return { things: [...w.things.values()].filter((x) => x.device?.place.type === 'rack' && x.device.place.rackId === t.id).map((x) => x.id), leads: [], hit: null };
  return none;
}

/** What the side panel shows for something on the map. The internet and wall jacks are the ends of a cable, so that is what opens. */
export function targetOf(w: Wiring, hit: Hit): Target | null {
  if (hit.type === 'lead') { const cable = w.leads.get(hit.id)?.cables[0]; return cable ? { type: 'cable', id: cable } : null; }
  const t = w.things.get(hit.id);
  if (!t) return null;
  return t.device ? { type: 'device', id: t.id } : { type: 'cable', id: t.cableId as string };
}

export type Stops = {
  /** The one that stops: a thing, or a lead that comes out. */
  hit: Hit;
  /** Everything that loses the internet with it. */
  things: Set<string>;
  /** Every lead with nothing left to carry. */
  leads: Set<string>;
  /** The answer in a sentence. */
  words: string;
};

const isStreet = (w: Wiring, lead: Lead): boolean => w.things.get(lead.from.thing)?.kind === 'internet';
/** Is this one of two internet cables into the same box? Then the other one carries on. The rest of Farend only keeps count of one for each box. */
function oneOfTwo(w: Wiring, cable: string): boolean {
  const lead = [...w.leads.values()].find((k) => isStreet(w, k) && k.cables.includes(cable));
  return !!lead && (w.leadsOf.get(lead.to.thing) ?? []).some((id) => id !== lead.id && isStreet(w, w.leads.get(id) as Lead));
}

/** What stops if this stops. */
export function whatStops(site: Site, w: Wiring, hit: Hit): Stops {
  const t = hit.type === 'thing' ? w.things.get(hit.id) : undefined;
  const cable = hit.type === 'lead' ? w.leads.get(hit.id)?.cables[0] : t?.cableId;
  const lost = new Set((t?.device ? dependsOn(site, t.id) : cable && !oneOfTwo(w, cable) ? dependsOnCable(site, cable) : []).filter((id) => w.things.has(id)));
  const off = new Set(t ? [...lost, t.id] : lost);
  const leads = new Set([...w.leads.values()].filter((k) => k.id === hit.id || off.has(k.from.thing) || off.has(k.to.thing)).map((k) => k.id));
  return { hit, things: lost, leads, words: sentence(site, w, t, lost.size) };
}

function sentence(site: Site, w: Wiring, t: Thing | undefined, n: number): string {
  const who = !t ? 'this cable comes out' : t.device ? `${t.name} stops` : t.kind === 'internet' ? `the internet stops coming in on ${t.name}` : `the cable to ${t.name} comes out`;
  if (n) return `If ${who}, ${n === 1 ? `one ${t?.device ? 'other ' : ''}thing loses` : `${n} ${t?.device ? 'other ' : ''}things lose`} the internet.`;
  if (t?.device && !networkMap(site).parent.has(t.id)) return `${t.name} has no way to the internet recorded, so nothing else loses it.`;
  const carries = !t || t.kind === 'internet' || t.kids.some((k) => w.leads.get(w.things.get(k)?.up?.lead ?? '')?.role === 'feed');
  return `If ${who}, nothing ${t?.device ? 'else ' : ''}loses the internet.${carries && t?.kind !== 'place' ? ' There is another way out.' : ''}`;
}
