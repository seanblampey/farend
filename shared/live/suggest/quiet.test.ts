import { describe, expect, it } from 'vitest';
import { demoSite } from '../../demo/site.ts';
import type { Device, Host, Site, SiteLive } from '../../schema.ts';
import { dependsOn } from '../../trace.ts';
import { AT, CORE, CORE_HOST, cord, device, host, hostsFor, live, mac, port, scanned, seenLink, siteOf, view } from '../test-kit.ts';
import { dice } from '../muddle.ts';
import type { Suggestion } from '../types.ts';
import { moment } from '../when.ts';
import { factsFor } from './facts.ts';
import { outages, quietFindings } from './quiet.ts';

const brewery = demoSite();
const QUIET_SINCE = '2026-12-23T01:30:00.000Z';
/** The brewery with these devices silent. */
const without = (ids: string[], p: Partial<SiteLive> = {}, site: Site = brewery): Suggestion[] => {
  const gone = new Set(ids.map((id) => site.devices.find((d) => d.id === id)?.mac));
  const hosts = hostsFor(site).map((h) => (gone.has(h.mac) ? { ...h, online: false, lastSeen: QUIET_SINCE } : h));
  return quietFindings(factsFor(site, live({ hosts, lastScan: scanned(), ...p })));
};
const unwatched = (...ids: string[]): Site => ({ ...brewery, devices: brewery.devices.map((d) => (ids.includes(d.id) ? { ...d, watch: false } : d)) });
const titles = (list: Suggestion[]): string[] => list.map((s) => s.title);

describe('devices that have stopped answering', () => {
  it('says so for a watched device, and when it last answered', () => {
    const [s, ...more] = without(['till-3']);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'quiet', tone: 'fault', title: 'Till 3 has stopped answering', confidence: 'certain', ops: [], action: '', about: { type: 'device', id: 'till-3' } });
    expect(s.detail).toBe(`It last answered on ${moment(QUIET_SINCE)}.`);
    expect(s.because).toEqual(['Nothing answers at 10.20.0.133']);
  });
  it('says nothing about devices nobody asked to watch, or things people carry about', () => {
    expect(without(['music', 'menu-screen', 'pc-front'])).toEqual([]);
    const site = siteOf([device('ipad', 'mobile', { mac: mac(1), watch: true }), device('lap', 'laptop', { mac: mac(2), watch: true }), device('odd', 'other', { mac: mac(3), watch: true }), device('till', 'till', { mac: mac(4), ip: '10.20.0.4', watch: true })]);
    const off = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), online: false, ...p });
    const now = live({ hosts: [off(1), off(2), off(3, { kind: 'mobile' }), off(4, { privateMac: true }), host({ mac: mac(9) })] });
    expect(quietFindings(factsFor(site, now))).toEqual([]);
  });
  it('says so for a virtual machine or a container on watch, whose address is made up too', () => {
    const page = { port: 3000, proto: 'tcp' as const, name: 'Web page', detail: 'Recipes' };
    const site = siteOf([device('box', 'server', { name: 'Files', mac: mac(1), watch: true }), device('odd', 'other', { name: 'Recipes', mac: mac(2), watch: true })]);
    const now = live({ hosts: [host({ mac: mac(1), online: false, kind: 'computer', privateMac: true }), host({ mac: mac(2), online: false, privateMac: true, services: [page] }), host({ mac: mac(9) })] });
    expect(titles(quietFindings(factsFor(site, now))).sort()).toEqual(['Files has stopped answering', 'Recipes has stopped answering']);
  });
  it('goes by what somebody wrote down when a scan takes a till for a tablet', () => {
    const now = live({ hosts: [host({ mac: mac(1), online: false, kind: 'mobile' }), host({ mac: mac(9) })] });
    expect(titles(quietFindings(factsFor(siteOf([device('t', 'till', { name: 'Till 7', mac: mac(1), watch: true })]), now)))).toEqual(['Till 7 has stopped answering']);
  });
  it('still says so for something hidden from the found list before anybody wrote it down', () => {
    const till = hostsFor(brewery).find((h) => h.ips[0] === '10.20.0.133')!;
    expect(titles(without(['till-3'], { hidden: [till.key] }))).toEqual(['Till 3 has stopped answering']);
  });
  it('is less sure when only a name says which device it is', () => {
    const now = live({ hosts: [host({ mac: mac(1), name: 'till-7', online: false }), host({ mac: mac(9) })] });
    expect(quietFindings(factsFor(siteOf([device('t', 'till', { name: 'Till 7', watch: true })]), now))[0].confidence).toBe('likely');
  });
  it('keeps the same id for as long as one outage lasts, and a new one for the next', () => {
    const at = (lastSeen: string) => quietFindings(factsFor(siteOf([device('t', 'till', { mac: mac(1), watch: true })]), live({ hosts: [host({ mac: mac(1), online: false, lastSeen }), host({ mac: mac(9) })] })))[0].id;
    expect(at(QUIET_SINCE)).toBe(at(QUIET_SINCE));
    expect(at(QUIET_SINCE)).not.toBe(at(AT));
  });
  it('says what the switch port shows, which tells a dead device from one that has crashed', () => {
    const site = siteOf([CORE, device('till', 'till', { mac: mac(1), watch: true })], { cables: [cord('sw/lan-3', 'till/lan-1')] });
    const say = (p: Parameters<typeof port>[1]): Suggestion => quietFindings(factsFor(site, live({ hosts: [CORE_HOST, host({ mac: mac(1), online: false }), host({ mac: mac(9), name: 'Till 9' })], switches: [view(CORE_HOST.key, [port(3, p)])] })))[0];
    expect(say({}).detail).toContain('Core switch port 3 has no link, so check its power and its cable.');
    expect(say({ up: true }).detail).toContain('Core switch port 3 still has a link, so it is plugged in and has power.');
    expect(say({ enabled: false }).detail).toContain('Core switch port 3 has been turned off on the switch.');
    expect(say({}).because).toContain('Core switch port 3 has no link');
    expect(say({ up: true, macs: [mac(1)] }).detail).toContain('Core switch port 3 still has a link');
    expect(say({ up: true, macs: [mac(9)] }).detail).toContain('Core switch port 3 sees Till 9 instead, so somebody may have moved its lead.');
  });
  it('says where its power comes from, when somebody has written that down', () => {
    const till = device('till', 'till', { mac: mac(1), watch: true });
    const say = (power: string[], hosts: Host[], port3?: Parameters<typeof port>[1], d = till): string => quietFindings(factsFor(
      siteOf([CORE, d, device('strip', 'pdu', { name: 'Power strip' })], { cables: [cord('sw/lan-3', `till/${d === till ? 'lan' : 'nic'}-1`), ...power.map((from, n) => cord(from, `till/${d === till ? 'dc' : 'psu'}-${n + 1}`))] }),
      live({ hosts: [CORE_HOST, host({ mac: mac(1), online: false }), ...hosts], switches: port3 ? [view(CORE_HOST.key, [port(3, port3)])] : [] }),
    ))[0].detail;
    const last = `It last answered on ${moment(AT)}.`;
    expect(say(['strip/out-3'], [], {})).toBe(`${last} Core switch port 3 has no link, so check its cable, and its power from Power strip outlet 3.`);
    expect(say(['strip/out-3'], [])).toBe(`${last} Its power comes from Power strip outlet 3.`);
    expect(say(['Wall socket behind the bar'], [])).toBe(`${last} Its power comes from Wall socket behind the bar.`);
    expect(say(['strip/out-3'], [], { up: true })).toBe(`${last} Core switch port 3 still has a link, so it is plugged in and has power. Try restarting it.`);
    expect(say(['strip/out-3', 'Wall socket 2'], [], {}, device('till', 'server', { mac: mac(1), watch: true, templateId: 'gen-server-2u' }))).toContain('so check its cable, and its power from Power strip outlet 3 and Wall socket 2.');
  });
});

describe('when something that carries traffic goes quiet', () => {
  it('gives one finding for a switch and everything behind it', () => {
    const behind = dependsOn(brewery, 'office-switch');
    const list = without(['office-switch', ...behind]);
    expect(titles(list)).toEqual(['Office switch has stopped answering']);
    expect(list[0].detail).toContain(`${behind.length} things behind it have gone quiet too.`);
    expect(without(['pack-switch', 'cam-packaging'])[0].detail).toContain('1 thing behind it has gone quiet too: Packaging camera.');
  });
  it('blames the first thing that went, however far down the rest are', () => {
    const list = without(['core', ...dependsOn(brewery, 'core')]);
    expect(titles(list)).toEqual(['Core switch has stopped answering']);
    expect(list[0].detail).toContain('33 things behind it have gone quiet too.');
  });
  it('does not blame something when what is in between still answers', () => {
    expect(titles(without(['firewall', 'till-3'])).sort()).toEqual(['Firewall has stopped answering', 'Till 3 has stopped answering']);
  });
  it('does not take what is behind a quiet switch for something else in its port', () => {
    const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(1), watch: true }), device('till', 'till', { mac: mac(2) })], { cables: [cord('sw/lan-3', 'shed/lan-8'), cord('shed/lan-1', 'till/lan-1')] });
    const [s] = quietFindings(factsFor(site, live({ hosts: [CORE_HOST, host({ mac: mac(1), online: false }), host({ mac: mac(2) })], switches: [view(CORE_HOST.key, [port(3, { up: true, macs: [mac(2)] })])] })));
    expect(s.detail).toContain('Core switch port 3 still has a link');
    expect(s.detail).not.toContain('instead');
  });
  it('points out that a switch must still be passing traffic when things behind it answer', () => {
    expect(without(['office-switch'])[0].detail).toContain('7 things behind it still answer, so it is still passing traffic along.');
    expect(without(['firewall'])[0].detail).not.toContain('still answer');
  });
  it('is about the watched things when nobody is watching the switch itself', () => {
    const site = unwatched('pack-switch');
    const [s, ...more] = without(['pack-switch', ...dependsOn(site, 'pack-switch')], {}, site);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ title: '4 things behind Packaging switch have stopped answering', about: { type: 'device', id: 'line-control' } });
    expect(s.detail).toContain('It has gone quiet as well, so start there.');
    const one = without(['office-switch', 'ap-office'], {}, unwatched('office-switch'));
    expect(titles(one)).toEqual(['Office access point has stopped answering']);
    expect(one[0].detail).toContain('Office switch, which it relies on, has gone quiet as well, so start there.');
  });
  it('suspects a simple switch with no address when everything on it goes at once', () => {
    const site = siteOf([
      { ...CORE, watch: true }, device('mini', 'switch', { name: 'Bar switch', templateId: 'gen-switch-5' }),
      ...[1, 2, 3].map((n) => device(`till${n}`, 'till', { name: `Till ${n}`, mac: mac(n), watch: true })),
    ], { cables: [cord('Internet: fibre', 'sw/lan-48'), cord('sw/lan-1', 'mini/lan-5'), ...[1, 2, 3].map((n) => cord(`mini/lan-${n}`, `till${n}/lan-1`))] });
    const say = (...off: number[]) => quietFindings(factsFor(site, live({ hosts: [CORE_HOST, ...[1, 2, 3].map((n) => host({ mac: mac(n), online: !off.includes(n) }))] })));
    expect(titles(say(1, 2, 3))).toEqual(['3 things behind Bar switch have stopped answering']);
    expect(say(1, 2, 3)[0].detail).toContain('It never answers for itself, so start there');
    expect(titles(say(1, 2))).toEqual(['Till 1 has stopped answering', 'Till 2 has stopped answering']);
  });
  it('works from what the network said last when no cables are recorded', () => {
    const [ap, phone] = [host({ mac: mac(11), online: false }), host({ mac: mac(12), online: false, wifiVia: '' })];
    const site = siteOf([{ ...CORE, watch: true }, device('ap', 'access-point', { mac: mac(11), watch: true }), device('clock', 'iot', { mac: mac(12), watch: true })]);
    const now = live({ hosts: [{ ...CORE_HOST, online: false }, ap, { ...phone, wifiVia: ap.key }, host({ mac: mac(99) })], links: [seenLink(CORE_HOST.key, 7, ap.key)] });
    const list = quietFindings(factsFor(site, now));
    expect(titles(list)).toEqual(['Core switch has stopped answering']);
    expect(list[0].detail).toContain('2 things behind it have gone quiet too: ap and clock.');
  });
  it('lists a device by itself when it had another way round', () => {
    const site = siteOf([
      device('fw', 'firewall', { mac: mac(20) }), device('a', 'switch', { mac: mac(21), watch: true }), device('b', 'switch', { mac: mac(22) }), device('c', 'switch', { mac: mac(23), watch: true }),
    ], { cables: [cord('Internet: fibre', 'fw/wan-1'), cord('fw/lan-1', 'a/lan-1'), cord('fw/lan-2', 'b/lan-1'), cord('a/lan-2', 'c/lan-1'), cord('b/lan-2', 'c/lan-2')] });
    const now = live({ hosts: [20, 21, 22, 23].map((n) => host({ mac: mac(n), online: n === 20 || n === 22 })) });
    expect(titles(quietFindings(factsFor(site, now)))).toEqual(['a has stopped answering', 'c has stopped answering']);
  });
});

describe('when it is the power that went', () => {
  const WENT = '2026-12-23T01:30:00.000Z';
  const small = (id: string, n: number, name: string, kind: Device['kind'], templateId: string, p: Partial<Device> = {}): Device => device(id, kind, { name, templateId, mac: mac(n), watch: true, ...p });
  /** The shed has a switch, a file store and a camera's little switch, each with its own way to the router in the house, and all on one power strip. */
  const devices = [
    small('fw', 50, 'Router', 'router', 'gen-router'), device('strip', 'pdu', { name: 'Shed strip' }), device('ups', 'ups', { name: 'Shed battery', mac: mac(60) }),
    small('s1', 51, 'Shed switch', 'switch', 'gen-switch-8'), small('s2', 52, 'Loft switch', 'switch', 'gen-switch-8', { watch: false }), small('nas', 53, 'File store', 'storage', 'gen-storage'),
    small('till', 54, 'Till 1', 'till', 'gen-till', { watch: false }), small('door', 55, 'Door', 'till', 'gen-till', { watch: false }),
  ];
  const cables = [
    cord('Internet: fibre', 'fw/wan-1'), cord('fw/lan-1', 's1/lan-8'), cord('fw/lan-2', 's2/lan-8'), cord('fw/lan-3', 'nas/lan-1'), cord('s1/lan-1', 'till/lan-1'), cord('s1/lan-2', 'door/lan-1'),
    cord('strip/out-1', 's1/dc-1'), cord('strip/out-2', 's2/dc-1'), cord('strip/out-3', 'nas/dc-1'),
  ];
  const shed = (p: Partial<Site> = {}): Site => siteOf(devices, { cables, ...p });
  const ALL = ['s1', 's2', 'nas', 'till', 'door'];
  /** These are silent, all since then unless told otherwise. The battery is only on the network when it is asked for. */
  const say = (off: string[], o: { site?: Site; since?: Record<string, string>; battery?: boolean } = {}): Suggestion[] => {
    const site = o.site ?? shed();
    const hosts = hostsFor(site).filter((h) => o.battery || h.mac !== mac(60)).map((h) => {
      const { id } = site.devices.find((d) => d.mac === h.mac)!;
      return off.includes(id) ? { ...h, online: false, lastSeen: o.since?.[id] ?? WENT } : h;
    });
    return quietFindings(factsFor(site, live({ hosts, lastScan: scanned() })));
  };

  it('gives one finding for everything on the strip and what was behind it, and says to start with the strip', () => {
    const [s, ...more] = say(ALL);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'quiet', tone: 'fault', title: 'Everything on Shed strip has stopped answering', confidence: 'likely', ops: [], action: '', about: { type: 'device', id: 'strip' } });
    expect(s.detail).toBe(`File store, Loft switch and Shed switch all get their power from Shed strip. 2 things behind them have gone quiet too. Start with Shed strip: check that it is on and has power. They last answered on ${moment(WENT)}.`);
    expect(s.because).toEqual(['Nothing on Shed strip answers', 'They went quiet at about the same time']);
  });
  it('says where the strip gets its own power', () => {
    expect(say(ALL, { site: shed({ cables: [...cables, cord('Wall socket by the door', 'strip/in-1')] }) })[0].detail).toContain('check that it is on and has power from Wall socket by the door.');
  });
  it('does not blame a strip that something still runs from', () => {
    expect(titles(say(['s1', 's2', 'till', 'door'])).sort()).toEqual(['Shed switch has stopped answering']);
    expect(titles(say(['s1', 'nas', 'till', 'door'])).sort()).toEqual(['File store has stopped answering', 'Shed switch has stopped answering']);
  });
  it('does not put things together that went at different times', () => {
    expect(titles(say(ALL, { since: { nas: '2026-12-22T01:30:00.000Z', s2: '2026-12-20T01:30:00.000Z' } })).sort()).toEqual(['File store has stopped answering', 'Shed switch has stopped answering']);
    // One that has been dead for days doesn't hide that the rest went together.
    expect(titles(say(ALL, { since: { nas: '2026-12-20T01:30:00.000Z' } })).sort()).toEqual(['Everything on Shed strip has stopped answering', 'File store has stopped answering']);
  });
  it('knows that a second supply from somewhere else would have kept it on', () => {
    const server = small('nas', 53, 'File store', 'server', 'gen-server-2u');
    const both = shed({ devices: devices.map((d) => (d.id === 'nas' ? server : d)), cables: [...cables.filter((c) => c.id !== 'strip-out-3--nas-dc-1' && c.id !== 'fw-lan-3--nas-lan-1'), cord('fw/lan-3', 'nas/nic-1'), cord('strip/out-3', 'nas/psu-1'), cord('Wall socket', 'nas/psu-2')] });
    expect(titles(say(['s1', 'nas', 'till', 'door'], { site: both })).sort()).toEqual(['File store has stopped answering', 'Shed switch has stopped answering']);
  });
  it('blames the battery backup the strip is plugged into when that has gone quiet too, and the strip when it hasn’t', () => {
    const site = shed({ cables: [...cables, cord('ups/out-1', 'strip/in-1'), cord('fw/lan-4', 'ups/net-1')] });
    const [s, ...more] = say([...ALL, 'ups'], { site, battery: true });
    expect(more).toEqual([]);
    expect(s).toMatchObject({ title: 'Everything on Shed battery has stopped answering', confidence: 'certain', about: { type: 'device', id: 'ups' } });
    expect(s.detail).toContain('Shed battery has gone quiet as well, so start there: check that it is on and has power.');
    expect(titles(say(ALL, { site, battery: true }))).toEqual(['Everything on Shed strip has stopped answering']);
    expect(titles(say(ALL, { site }))).toEqual(['Everything on Shed strip has stopped answering']); // nobody knows about the battery, so what they share is the strip
  });
  it('is enough to know about one thing on it, when it has gone quiet itself', () => {
    const site = siteOf(devices.filter((d) => ['fw', 'ups', 's1', 'till'].includes(d.id)), { cables: [cord('Internet: fibre', 'fw/wan-1'), cord('fw/lan-1', 's1/lan-8'), cord('fw/lan-4', 'ups/net-1'), cord('s1/lan-1', 'till/lan-1'), cord('ups/out-1', 's1/dc-1')] });
    const [s, ...more] = say(['s1', 'till', 'ups'], { site, battery: true });
    expect(more).toEqual([]);
    expect(s.title).toBe('Everything on Shed battery has stopped answering');
    expect(s.detail).toContain('Shed switch gets its power from Shed battery. 1 thing behind it has gone quiet too. Shed battery has gone quiet as well, so start there');
  });
  it('leaves it alone when nobody is watching any of them', () => {
    expect(say(ALL, { site: shed({ devices: devices.map((d) => ({ ...d, watch: false })) }) })).toEqual([]);
  });
  it('counts a simple switch that never answers for itself, when everything behind it went', () => {
    const plain = shed({ devices: devices.map((d) => (d.id === 's1' ? { ...d, mac: '' } : d)).filter((d) => d.id !== 'nas'), cables: cables.filter((c) => !c.id.includes('nas')) });
    const [s, ...more] = say(['s2', 'till', 'door'], { site: { ...plain, devices: plain.devices.map((d) => ({ ...d, watch: d.id === 'till' })) } });
    expect(more).toEqual([]);
    expect(s.title).toBe('Everything on Shed strip has stopped answering');
    expect(s.detail).toContain('Loft switch and Shed switch both get their power from Shed strip. 2 things behind them have gone quiet too.');
  });
  it('is right about made-up places where strips and battery backups give out', () => {
    let blamed = 0;
    for (let seed = 0; seed < 300; seed++) {
      const d = dice(9_000 + seed);
      const some = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
      const [ups, strips, switches, things] = [some(d.under(3)), some(1 + d.under(4)), some(1 + d.under(5)), some(2 + d.under(9))];
      const cords = [cord('Internet: fibre', 'fw/lan-48')];
      const out = new Map<string, number>();
      const plug = (id: string, from: string[]): string => {
        const by = d.pick(['', 'wall', ...from, ...from]);
        const n = (out.get(by) ?? 0) + 1;
        if (!by || (by !== 'wall' && n > 6)) return '';
        out.set(by, n);
        cords.push(cord(by === 'wall' ? 'Wall socket' : `${by}/out-${n}`, `${id}/${id.startsWith('strip') || id.startsWith('ups') ? 'in' : 'dc'}-1`));
        return by;
      };
      const up = new Map<string, string>();
      const ports = new Map<string, number>();
      const join = (id: string, mine: string, to: string[]): void => {
        const by = d.pick(to);
        ports.set(by, (ports.get(by) ?? 0) + 1);
        up.set(id, by);
        cords.push(cord(`${by}/lan-${ports.get(by)}`, `${id}/${mine}`));
      };
      const fedBy = new Map<string, string>();
      const [U, P, S, T] = [ups.map((n) => `ups${n}`), strips.map((n) => `strip${n}`), switches.map((n) => `sw${n}`), things.map((n) => `t${n}`)];
      for (const id of P) fedBy.set(id, plug(id, U));
      for (const id of [...S, ...T]) fedBy.set(id, plug(id, [...P, ...U]));
      S.forEach((id, i) => join(id, 'lan-24', ['fw', ...S.slice(0, i)]));
      for (const id of T) join(id, 'lan-1', ['fw', ...S]);

      // What really happens: some of them give out, and the network only gets as far as things that still have power.
      const dead = new Set([...U, ...P].filter(() => d.chance(0.3)));
      const isOff = (id: string): boolean => dead.has(id) || (!!fedBy.get(id) && fedBy.get(id) !== 'wall' && isOff(fedBy.get(id)!));
      const isUp = (id: string): boolean => id === 'fw' || (!isOff(id) && isUp(up.get(id)!));
      const site = siteOf([
        device('fw', 'router', { templateId: 'gen-switch-48', mac: mac(1) }), ...U.map((id) => device(id, 'ups')), ...P.map((id) => device(id, 'pdu')),
        ...[...S, ...T].map((id, i) => device(id, id.startsWith('sw') ? 'switch' : 'till', { templateId: id.startsWith('sw') ? 'test-switch' : 'gen-till', mac: mac(10 + i), watch: d.chance(0.6) })),
      ], { cables: cords });
      const sw = site.templates['gen-switch-24'];
      site.templates['test-switch'] = { ...sw, id: 'test-switch', groups: [...sw.groups.filter((g) => g.id === 'lan'), site.templates['gen-switch-8'].groups.find((g) => g.id === 'dc')!] };
      const f = factsFor(site, live({ hosts: hostsFor(site).map((h) => ({ ...h, online: isUp(site.devices.find((x) => x.mac === h.mac)!.id) })), lastScan: scanned() }));

      const found = outages(f);
      const told = found.flatMap((o) => [...(o.first ? [o.first] : []), ...o.others]).map((q) => q.device.id);
      expect(new Set(told).size, `seed ${seed}`).toBe(told.length);
      expect(site.devices.filter((x) => x.watch && !isUp(x.id) && !told.includes(x.id)).map((x) => x.id), `seed ${seed}`).toEqual([]);
      for (const { cause, power, others } of found) {
        if (!power) continue;
        blamed++;
        expect(power.fed.length + power.behind, `seed ${seed}`).toBe(others.length);
        // Two that give out at once look just like the one that feeds them both.
        const isOn = (id: string): boolean => !!fedBy.get(id) && (fedBy.get(id) === cause.id || isOn(fedBy.get(id)!));
        if ([...dead].filter(isOn).length < 2) expect(power.fed.filter((x) => !isOff(x.id)).map((x) => x.id), `seed ${seed}`).toEqual([]);
      }
      // One that feeds two things with nothing else wrong with them is never missed.
      for (const id of dead) {
        const roots = [...S, ...T].filter((x) => fedBy.get(x) === id && isUp(up.get(x)!));
        if (roots.length < 2 || !roots.some((x) => site.devices.find((y) => y.id === x)!.watch)) continue;
        expect(found.filter((o) => o.power && roots.every((x) => o.power!.fed.some((y) => y.id === x))).length, `seed ${seed} ${id}`).toBe(1);
      }
    }
    expect(blamed).toBeGreaterThan(50);
  });
  it('keeps the same id for as long as it lasts', () => {
    expect(say(ALL)[0].id).toBe(say(ALL)[0].id);
    expect(say(ALL)[0].id).not.toBe(say(ALL, { since: Object.fromEntries(ALL.map((id) => [id, AT])) })[0].id);
  });
});

describe('when the last scan saw nothing', () => {
  const silent = (p: Partial<SiteLive> = {}): SiteLive => live({ hosts: hostsFor(brewery).map((h) => ({ ...h, online: false })), lastScan: scanned(), ...p });
  it('says that once, and nothing about each device', () => {
    const list = quietFindings(factsFor(brewery, silent()));
    expect(list).toEqual([expect.objectContaining({ kind: 'quiet', tone: 'look', title: 'The last scan saw nothing at all', about: { type: 'site' }, ops: [], action: '' })]);
    expect(quietFindings(factsFor(brewery, live({ lastScan: scanned() })))).toHaveLength(1); // the very first scan
    expect(quietFindings(factsFor(brewery, live({})))).toEqual([]); // never scanned
  });
  it('does not count the computer that ran the scan as an answer', () => {
    const now = silent();
    const vantage = { machine: 'sbc-vm1', networks: [{ adapter: 'eth0', ip: '10.20.0.10', cidr: '10.20.0.0/24', gateway: '10.20.0.1' }], targets: ['10.20.0.0/24'] };
    const itself = { ...now, hosts: now.hosts.map((h) => ({ ...h, online: h.ips[0] === '10.20.0.10' })), lastScan: { ...scanned()!, vantage } };
    expect(titles(quietFindings(factsFor(brewery, itself)))).toEqual(['The last scan saw nothing at all']);
  });
  it('still reports what earlier scans found when the last one only looked somewhere else', () => {
    const hosts = hostsFor(brewery).map((h) => ({ ...h, online: h.ips[0] !== '10.20.0.133', lastSeen: '2026-12-01T00:00:00.000Z' }));
    expect(titles(quietFindings(factsFor(brewery, live({ hosts, lastScan: scanned(['10.99.0.0/24']) }))))).toEqual(['Till 3 has stopped answering']);
  });
});
