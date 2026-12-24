// Several people at one site over a bad network: requests and answers go missing, live updates drop out, copies arrive late.
// Whatever happens, everybody ends up with the server's record, and nothing is lost without a word or done twice.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { emptyLive, makeCable, makeDevice, portEnd } from '../../shared/make.ts';
import { OpError, applyOps } from '../../shared/ops.ts';
import type { Op, Site, SiteEvent } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';
import { same } from './same.ts';
import { createSiteStore, type SiteStore } from './site-store.ts';

const said = vi.hoisted(() => [] as string[]);
vi.mock('../ui/Toast.tsx', () => ({ say: (text: string) => { said.push(text); }, unsay: () => {} }));

/** The same numbers every time for the same seed. */
function dice(seed: number) {
  const next = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { next, chance: (p: number) => next() < p, below: (n: number) => Math.floor(next() * n), of: <T>(list: T[]): T => list[Math.floor(next() * list.length)] };
}
type Dice = ReturnType<typeof dice>;

/** How bad it is out there, from 0 (perfect) to 1. */
function world(d: Dice, first: Site) {
  let site = first;
  let bad = 1;
  /** Everything that was made, by name, and the names of what was refused. */
  const made = new Map<string, { version: number; ops: Op[] }>();
  const refused = new Set<string>();
  const links = new Set<{ isUp: boolean; hear: (e: SiteEvent) => void; tell: (up: boolean) => void; clear: number; round: number }>();
  const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const away = () => new BackendError('offline', 'Farend isn’t answering.');
  const delay = () => (d.chance(0.15 * bad) ? 200 + d.below(3000) : 1 + d.below(80));

  const connect = (): Backend => {
    const link = { isUp: true, hear: (_: SiteEvent) => {}, tell: (_: boolean) => {}, clear: 0, round: 0 };
    links.add(link);
    return {
      mode: 'server',
      site: async () => {
        await later(delay());
        if (d.chance(0.25 * bad)) throw away();
        const copy = site;
        await later(delay());
        return { site: copy, live: emptyLive(copy.id), share: { on: false, made: false, url: '', details: false, views: 0 } };
      },
      change: async (_: string, ops: Op[], id: string) => {
        await later(delay());
        if (d.chance(0.2 * bad)) { await later(500); throw away(); } // it never got there
        if (d.chance(0.1 * bad)) throw new BackendError('slow-down', 'Wait a moment.');
        const had = made.get(id);
        if (!had) {
          try { site = applyOps(site, ops).site; } catch (e) {
            refused.add(id);
            if (!(e instanceof OpError)) throw e;
            const { problem, message } = e;
            await later(delay());
            throw new BackendError(problem, message);
          }
          made.set(id, { version: site.version, ops });
          tellAll({ type: 'ops', version: site.version, ops, who: 'Somebody', from: id });
        }
        await later(delay());
        if (d.chance(0.2 * bad)) throw away(); // it was made, but the answer never gets back
        return { version: made.get(id)!.version };
      },
      listen: (_: string, hear: (e: SiteEvent) => void, tell?: (up: boolean) => void) => { link.hear = hear; link.tell = tell ?? link.tell; return () => { links.delete(link); }; },
    } as unknown as Backend;
  };
  /** Live updates come in order, each after its own delay. What is on its way when a link drops is gone, and now and then one goes missing for no reason. */
  const tellAll = (e: SiteEvent): void => {
    for (const link of links) {
      if (!link.isUp || d.chance(0.03 * bad)) continue;
      const { round } = link;
      link.clear = Math.max(Date.now() + delay(), link.clear + 1);
      setTimeout(() => { if (link.round === round) link.hear(e); }, link.clear - Date.now());
    }
  };
  const flip = (link: typeof links extends Set<infer L> ? L : never): void => {
    link.isUp = !link.isUp;
    link.round++;
    link.clear = 0;
    link.tell(link.isUp);
  };
  return {
    connect, made, refused,
    record: () => site,
    drop: () => { const all = [...links]; if (all.length) flip(d.of(all)); },
    calm: () => { bad = 0; for (const link of links) if (!link.isUp) flip(link); },
  };
}

/** Something somebody might do. They all go for the same few things, so they get in each other's way. */
function deed(d: Dice, site: Site, mark: string): Op[] {
  const spare = site.devices.filter((x) => x.id !== 'core');
  const one = d.of(spare);
  const rename: Op = { op: 'device.update', id: one.id, patch: { name: mark } };
  switch (d.below(8)) {
    case 0: return [rename];
    case 1: return [{ op: 'device.update', id: d.of(spare.slice(0, 4)).id, patch: { notes: mark } }, { op: 'device.update', id: d.of(spare.slice(0, 4)).id, patch: { serial: mark } }];
    case 2: return [{ op: 'device.add', device: makeDevice({ id: mark, name: mark, templateId: 'gen-camera', kind: 'camera', place: { type: 'room', roomId: d.of(site.rooms).id, spot: '' } }) }];
    case 3: return spare.length > 25 ? [{ op: 'device.remove', id: one.id }] : [rename];
    case 4: return [{ op: 'cable.add', cable: makeCable({ id: mark, a: portEnd('core', `lan-${30 + d.below(6)}`), b: portEnd('storage', `lan-${1 + d.below(2)}`) }) }];
    case 5: return site.cables.length > 20 ? [{ op: 'cable.remove', id: d.of(site.cables).id }] : [rename];
    case 6: return [{ op: 'device.update', id: one.id, patch: { place: { type: 'rack', rackId: 'rack-main', u: 5 + d.below(4), side: 'front', offset: 0 }, notes: mark } }];
    default: return [{ op: 'device.update', id: one.id, patch: { place: { type: 'room', roomId: d.of(site.rooms).id, spot: mark } } }];
  }
}
/** Where two records differ, such as 'devices core'. The page and the server each note the time by their own clock. */
function differences(a: Site, b: Site): string[] {
  return (Object.keys(a) as (keyof Site)[]).filter((k) => k !== 'updatedAt' && !same(a[k], b[k])).flatMap((k) => {
    const [x, y] = [a[k], b[k]];
    if (!Array.isArray(x) || !Array.isArray(y)) return [`${k} ${JSON.stringify(x)} not ${JSON.stringify(y)}`.slice(0, 200)];
    const [m, n] = [x, y].map((l) => new Map((l as { id: string }[]).map((e) => [e.id, e])));
    return [...new Set([...m.keys(), ...n.keys()])].filter((id) => !same(m.get(id), n.get(id))).map((id) => `${k} ${id}`).concat(m.size === n.size ? `${k} in another order` : []);
  });
}

beforeEach(() => { vi.useFakeTimers(); said.length = 0; });
afterEach(() => { vi.useRealTimers(); });

/** ROUNDS=2000 plays more stories. SEED=1661 plays one again. */
const SEEDS = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: Number(process.env.ROUNDS ?? 40) }, (_, i) => i + 1);
it(`always ends with one record (${SEEDS.length} stories)`, async () => {
  let kept = 0;
  let undone = 0;
  for (const seed of SEEDS) {
    const d = dice(seed);
    const first = demoSite();
    const w = world(d, first);
    const people = Array.from({ length: 2 + (seed % 2) }, (_, i) => {
      const store: SiteStore = createSiteStore(w.connect(), { site: first, live: emptyLive(first.id), share: { on: false, made: false, url: '', details: false, views: 0 } });
      return { i, store, tally: 0 };
    });
    /** Everybody keeps a tally on a port of their own. Nobody else touches it, so no page may ever show one going backwards. */
    const shown = (site: Site, i: number): number => Number(site.devices.find((x) => x.id === 'core')?.ports[`lan-${i + 1}`]?.label || 0);
    const tick = (p: (typeof people)[number]) => p.store.getState().change([{ op: 'port.update', deviceId: 'core', portId: `lan-${p.i + 1}`, patch: { label: String(p.tally) } }]);
    for (const p of people) {
      const seen = people.map(() => 0);
      p.store.subscribe(({ site }) => {
        for (const q of people) {
          const n = shown(site, q.i);
          if (n < seen[q.i]) throw new Error(`Seed ${seed}: person ${p.i} saw the tally of ${q.i} go from ${seen[q.i]} to ${n}`);
          if (q === p && n !== p.tally) throw new Error(`Seed ${seed}: person ${p.i} no longer sees their own ${p.tally}, but ${n}`);
          seen[q.i] = n;
        }
      });
    }
    const promises: Promise<unknown>[] = [];
    const saidYes = new Set<string>();
    for (let step = 0; step < 90; step++) {
      const p = d.of(people);
      const now = p.store.getState();
      const r = d.next();
      const mark = `s${seed}-${step}`;
      if (r < 0.45) {
        const done = now.change(deed(d, now.site, mark));
        const mine = p.store.getState().undos.at(-1);
        const id = mine === now.undos.at(-1) ? null : mine!.parts[0].id; // it may not even fit here
        promises.push(done.then((ok) => { if (ok && id) saidYes.add(id); }));
      }
      else if (r < 0.6) { p.tally++; promises.push(tick(p)); }
      else if (r < 0.72 && now.undos.at(-1)?.label && !isTally(now.undos.at(-1)!.parts[0].ops)) { undone++; promises.push(now.undo()); }
      else if (r < 0.78 && now.redos.length) promises.push(now.redo());
      else if (r < 0.85) w.drop();
      else if (r < 0.88) promises.push(now.reload().catch(() => {}));
      await vi.advanceTimersByTimeAsync(d.chance(0.3) ? d.below(1500) : d.below(60));
    }
    w.calm();
    await vi.advanceTimersByTimeAsync(60_000);
    // One more change by everybody shows the others if they missed something.
    for (const p of people) { p.tally++; promises.push(tick(p)); }
    await vi.advanceTimersByTimeAsync(60_000);
    await Promise.all(promises);
    for (const p of people) {
      const s = p.store.getState();
      expect(differences(s.site, w.record()), `seed ${seed}, person ${p.i}`).toEqual([]);
      expect({ saving: s.saving, stuck: s.stuck, linked: s.linked }, `seed ${seed}, person ${p.i}`).toEqual({ saving: 0, stuck: false, linked: true });
      expect(shown(s.site, p.i)).toBe(p.tally);
      p.store.close();
    }
    // Whatever somebody was told is safe either got into the record, or was refused later on (and then they were told that too).
    for (const id of saidYes) if (w.made.has(id)) kept++; else expect(w.refused.has(id), `seed ${seed}: ${id} went missing`).toBe(true);
    // Each version belongs to one change, so none was made twice.
    expect(new Set([...w.made.values()].map((m) => m.version)).size).toBe(w.made.size);
    expect(w.record().version).toBe(first.version + w.made.size);
  }
  expect(kept).toBeGreaterThan(SEEDS.length * 10);
  expect(undone).toBeGreaterThan(SEEDS.length * 3);
}, 600_000);

const isTally = (ops: Op[]): boolean => ops[0]?.op === 'port.update';
