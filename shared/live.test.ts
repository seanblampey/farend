import { describe, expect, it } from 'vitest';
import { demoLive } from './demo/live.ts';
import { demoSite } from './demo/site.ts';
import { deviceLive, handover, matchHosts, matchPorts, mergeScan, portLive, suggestions, switchFor, type Suggestion, type Target } from './live.ts';
import { dice, muddle, repatch } from './live/muddle.ts';
import { recordedFarEnd } from './live/paths.ts';
import { looseEnd } from './live/suggest/leads.ts';
import { AT, sayYes } from './live/test-kit.ts';
import { lookup, portsOf, templateOf } from './lookup.ts';
import { hostKey } from './make.ts';
import { applyOps } from './ops.ts';
import { lossWithout } from './power.ts';
import type { Cable, Device, Op, Site, SiteLive } from './schema.ts';
import { DEVICE_KINDS } from './words.ts';

const brewery = demoSite();
const network = demoLive(AT);
/** Each is the sample brewery with up to a dozen things wrong in the record and up to a dozen odd things on the network. For a longer look: MUDDLES=5000 npx vitest run shared/live.test.ts --testTimeout 600000 */
const CASES = Array.from({ length: Number(process.env.MUDDLES ?? 100) }, (_, seed) => ({ seed, ...muddle(brewery, network, seed) }));
/** Runs a check over all of them, and says which one failed. */
function forAll(check: (site: Site, live: SiteLive) => void): void {
  for (const { seed, site, live } of CASES) try { check(site, live); } catch (e) { throw new Error(`Muddle ${seed}: ${e instanceof Error ? e.message : String(e)}`, { cause: e }); }
}

const exists = (site: Site, live: SiteLive, t: Target): boolean => {
  const l = lookup(site);
  if (t.type === 'site') return true;
  if (t.type === 'host') return live.hosts.some((h) => h.key === t.key);
  if (t.type === 'port') { const d = l.device.get(t.deviceId); return d !== undefined && portsOf(templateOf(site, d)).has(t.portId); }
  return { rack: l.rack, device: l.device, cable: l.cable }[t.type].has(t.id);
};
const NONSENSE = /undefined|null|NaN|\[object| {2}|\.\.| [,.]|“”/;

describe('over hundreds of muddled-up copies of the sample', () => {
  it('pairs each device with one host at most, and each host with one device', () => {
    forAll((site, live) => {
      const m = matchHosts(site, live);
      expect(new Set([...m.host.values()].map((h) => h.key)).size).toBe(m.host.size);
      expect([...m.device].map(([key, id]) => m.host.get(id)?.key === key).every(Boolean)).toBe(true);
      expect(m.device.size).toBe(m.host.size);
    });
  });
  it('lines up each switch port with one printed port at most, and knows what every port is doing', () => {
    forAll((site, live) => {
      for (const d of site.devices) {
        const t = templateOf(site, d);
        const view = switchFor(site, live, d.id);
        if (view) {
          const ports = matchPorts(t, view);
          expect(new Set([...ports.values()].map((p) => p.index)).size).toBe(ports.size);
          expect([...ports.keys()].every((id) => portsOf(t).has(id))).toBe(true);
        }
        for (const id of portsOf(t).keys()) {
          const p = portLive(site, live, d.id, id);
          if (!['up', 'down', 'off', 'unknown'].includes(p.state) || (p.slow && p.state !== 'up') || (p.state !== 'unknown' && p.state !== 'off' && !p.port)) throw new Error(`${d.id} ${id} is ${JSON.stringify(p)}`);
        }
        const { state, host } = deviceLive(site, live, d.id);
        expect(state).toBe(!host ? 'unknown' : host.online ? 'up' : 'quiet');
      }
    });
  });
  it('makes suggestions that hang together, in order, in plain words', () => {
    forAll((site, live) => {
      const list = suggestions(site, live);
      const rank = (s: Suggestion): number => ['fault', 'look', 'tidy'].indexOf(s.tone) * 10 + ['certain', 'likely', 'guess'].indexOf(s.confidence);
      expect(list.map(rank)).toEqual(list.map(rank).sort((a, b) => a - b));
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      for (const s of list) {
        const words = [s.title, s.detail, ...s.because];
        if (s.id.length > 200 || !exists(site, live, s.about) || (s.action === '') !== (s.ops.length === 0) || !s.title || !s.detail || !s.because.length) throw new Error(JSON.stringify(s));
        if (words.some((w) => NONSENSE.test(w)) || !/[.”]$/.test(s.detail) || /\.$/.test(s.title)) throw new Error(words.join(' | '));
      }
    });
  });
  it('makes suggestions that can really be said yes to, one at a time or all at once', () => { forAll((site, live) => { sayYes(site, suggestions(site, live)); }); });
  it('settles after a few rounds of saying yes, rather than changing its mind for ever', () => {
    forAll((site, live) => {
      const toDo = (s: Site): Suggestion[] => suggestions(s, live).filter((x) => x.ops.length);
      let s = site;
      for (let round = 0; round < 6 && toDo(s).length; round++) s = sayYes(s, toDo(s));
      expect(toDo(s).map((x) => x.title)).toEqual([]);
    });
  });
  it('only calls something quiet when somebody is watching it, and never a phone, a laptop or anything else that hides its address and may have gone home', () => {
    forAll((site, live) => {
      for (const s of suggestions(site, live)) {
        if (s.kind !== 'quiet' || s.about.type !== 'device') continue;
        const d = lookup(site).device.get(s.about.id) as Device;
        const { host } = matchHosts(site, live);
        const h = host.get(d.id);
        if (s.title.startsWith('Everything on ')) {
          const { off, cut } = lossWithout(site, { deviceId: d.id });
          if (off.some((id) => host.get(id)?.online) || ![...off, ...cut].some((id) => lookup(site).device.get(id)?.watch && host.get(id)?.online === false)) throw new Error(s.title);
          continue;
        }
        const kind = d.kind === 'other' ? h?.kind ?? 'other' : d.kind;
        // A camera stays where it was put, whatever it does with its address.
        const mayHaveLeft = kind === 'mobile' || kind === 'laptop' || (h?.privateMac && !DEVICE_KINDS[kind].steady && kind !== 'other');
        if (!d.watch || !h || h.online || mayHaveLeft) throw new Error(s.title);
      }
      const nobodyWatching = { ...site, devices: site.devices.map((d) => ({ ...d, watch: false })) };
      expect(suggestions(nobodyWatching, live).filter((s) => s.kind === 'quiet' && s.about.type !== 'site')).toEqual([]);
    });
  });
  it('never offers to add a visitor’s phone, or something hidden or already recorded', () => {
    forAll((site, live) => {
      const { device } = matchHosts(site, live);
      for (const s of suggestions(site, live)) {
        if (s.about.type !== 'host') continue;
        const { key } = s.about;
        const h = live.hosts.find((x) => x.key === key);
        if (!h?.online || (h.privateMac && ['mobile', 'laptop', 'other'].includes(h.kind)) || live.hidden.includes(key) || device.has(key)) throw new Error(s.title);
      }
    });
  });
  it('moves leads at the switch end only, and leaves cables in the wall where they are', () => {
    const FEEDS = ['switch', 'router', 'firewall', 'modem'];
    forAll((site, live) => {
      const l = lookup(site);
      const moved = suggestions(site, live).filter((s) => s.kind === 'moved');
      const changes = moved.flatMap((s) => s.ops).filter((o): o is Extract<Op, { op: 'cable.update' }> => o.op === 'cable.update');
      const inWall = (c: Cable): boolean => { const ends = [c.a, c.b].map((e) => (e.type === 'port' ? l.device.get(e.deviceId)?.kind ?? '' : '')); return ends.includes('patch-panel') && !ends.some((k) => FEEDS.includes(k)); };
      for (const o of changes) if (inWall(l.cable.get(o.id) as Cable)) throw new Error(`Moves ${o.id}`);
    });
  });
  it('writes a note of two to six sentences, with links that go somewhere', () => {
    forAll((site, live) => {
      const lines = handover(site, live, AT);
      if (lines.length < 2 || lines.length > 6) throw new Error(`${lines.length} lines`);
      for (const { parts } of lines) {
        const text = parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
        if (NONSENSE.test(text) || !/^[“A-Z0-9]|^\p{L}/u.test(text) || !/[.”]$/.test(text)) throw new Error(text);
        for (const p of parts) if (typeof p !== 'string' && (!p.text || !('to' in p ? exists(site, live, p.to) : site[p.list].some((x) => x.status === 'to-confirm')))) throw new Error(`${p.text} goes nowhere`);
      }
    });
  });
  it('gives findings the same ids after another scan that sees the same things', () => {
    forAll((site, live) => {
      if (!live.lastScan) return;
      const { hosts, switches, links, lastScan } = live;
      const report = { ...lastScan, hosts: hosts.filter((h) => h.online).map((h) => ({ ...h, firstSeen: AT, lastSeen: AT })), switches, links };
      const once = mergeScan(live, { ...report, id: 'one' });
      const twice = mergeScan(once, { ...report, id: 'two' });
      expect(suggestions(site, twice).map((s) => s.id)).toEqual(suggestions(site, once).map((s) => s.id));
    });
  });
  it('never changes what it was given', () => {
    for (const { seed } of CASES.slice(0, 40)) {
      const { site, live } = muddle(brewery, network, seed);
      const before = JSON.stringify([site, live]);
      suggestions(site, live);
      handover(site, live, AT);
      expect(JSON.stringify([site, live])).toBe(before);
    }
  });
});

describe('when somebody re-patches the rack', () => {
  it('puts the record right again, however many leads were moved', () => {
    // Without the storyline: everything answers, and is where the record says to begin with. And without the server's second lead, or leads that
    // stop at a patch panel, because then there really is no telling from the switch what was moved.
    const known = sayYes(brewery, suggestions(brewery, network).filter((s) => s.kind === 'moved'));
    const isUnclear = (c: Cable): boolean => [c.a, c.b].some((e) => e.type === 'port' && lookup(known).device.get(e.deviceId)?.kind === 'switch' && ((e.deviceId === 'core' && e.portId === 'lan-42') || looseEnd(known, e) !== null));
    const start = applyOps(known, known.cables.filter(isUnclear).map((c): Op => ({ op: 'cable.remove', id: c.id }))).site;
    const l = lookup(start);
    const till = l.device.get('till-3') as Device;
    const core = switchFor(start, network, 'core')!;
    const calm: SiteLive = {
      ...network, hosts: network.hosts.map((h) => ({ ...h, online: true })),
      links: [...network.links, { switchKey: core.hostKey, portIndex: core.ports.find((p) => p.number === 3)!.index, hostKey: hostKey(till.mac, ''), farPort: '', confidence: 'likely', because: 'It is the only thing heard there' }],
      switches: network.switches.map((v) => (v.hostKey === core.hostKey ? { ...v, ports: v.ports.map((p) => (p.number === 3 ? { ...p, up: true, speed: 1000, macs: [till.mac] } : p)) } : v)),
    };
    let moves = 0;
    for (let seed = 0; seed < Number(process.env.MUDDLES ?? 150); seed++) {
      const d = dice(seed);
      let live = calm;
      for (let n = 1 + d.under(4); n > 0; n--) live = repatch(live, d);
      let after = start;
      for (let round = 0; round < 6; round++) { const list = suggestions(after, live).filter((s) => ['moved', 'different-far-end', 'new-cable'].includes(s.kind) && s.ops.length); moves += list.length; after = sayYes(after, list); }
      const byMac = new Map(start.devices.filter((x) => x.mac).map((x) => [x.mac, x]));
      for (const sw of start.devices.filter((x) => x.kind === 'switch')) for (const [portId, port] of matchPorts(templateOf(start, sw), switchFor(start, live, sw.id)!)) {
        const there = port.up && port.macs.length === 1 ? byMac.get(port.macs[0]) : undefined;
        if (!there) continue;
        const far = recordedFarEnd(after, { deviceId: sw.id, portId });
        if (far?.deviceId !== there.id) throw new Error(`Seed ${seed}: ${sw.name} ${portId} should go to ${there.name}, not ${far?.deviceId}. ${suggestions(after, live).map((s) => `${s.title} (${s.detail})`).join('; ')}`);
      }
    }
    expect(moves).toBeGreaterThan(200);
  });
});

describe('starting from nothing', () => {
  it('can build the record from one scan by saying yes, with every cable in the port the switch sees it on', () => {
    let site: Site = { ...brewery, devices: [], cables: [], templates: {} };
    const rounds: number[] = [];
    for (let list = suggestions(site, network); list.some((s) => s.ops.length); list = suggestions(site, network)) {
      rounds.push(list.length);
      if (rounds.length > 6) throw new Error(`Still going after ${rounds.join(', ')} suggestions`);
      site = sayYes(site, list);
    }
    // Everything that answers is in, once, apart from the visitor's phone.
    const { host } = matchHosts(site, network);
    const wanted = network.hosts.filter((h) => h.online && !h.privateMac);
    expect(site.devices.map((d) => host.get(d.id)?.key).sort()).toEqual(wanted.map((h) => h.key).sort());
    let cables = 0;
    for (const view of network.switches) {
      const sw = site.devices.find((d) => host.get(d.id)?.key === view.hostKey) as Device;
      for (const [portId, port] of matchPorts(templateOf(site, sw), view)) {
        const link = network.links.find((k) => k.switchKey === view.hostKey && k.portIndex === port.index && k.confidence !== 'guess');
        if (!link || !port.up) continue;
        cables++;
        const far = recordedFarEnd(site, { deviceId: sw.id, portId });
        expect(far && host.get(far.deviceId)?.key, `${sw.name} ${portId}`).toBe(link.hostKey);
      }
    }
    expect(cables).toBeGreaterThan(30);
    expect(site.cables).toHaveLength(new Set(site.cables.flatMap((c) => [c.a, c.b]).map((e) => JSON.stringify(e))).size / 2);
  });
});
