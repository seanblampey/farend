import { describe, expect, it } from 'vitest';
import { faceplate, portsOf, type PortBox } from '../faceplate.ts';
import { RACK_UNIT, RACK_WIDTH } from '../make.ts';
import { DeviceKind, Template } from '../schema.ts';
import { GENERIC } from './generic.ts';
import { LIBRARY, standIn } from './index.ts';

const real = LIBRARY.filter((t) => !GENERIC.includes(t));
const get = (id: string): Template => {
  const t = LIBRARY.find((x) => x.id === id);
  if (!t) throw new Error(`${id} is not in the library`);
  return t;
};
const apart = (a: { x: number; y: number; w: number; h: number }, b: PortBox): boolean =>
  a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;

/** Where each maker publishes its own specifications. A source anywhere else is not good enough. */
const MAKER_SITES: Record<string, string[]> = {
  Ubiquiti: ['techspecs.ui.com', 'dl.ui.com'],
  WatchGuard: ['www.watchguard.com'],
  Fortinet: ['www.fortinet.com'],
  Sophos: ['docs.sophos.com'],
  SonicWall: ['www.sonicwall.com', 'assets-cms.sonicwall.com'],
  'Cisco Meraki': ['documentation.meraki.com'],
  Cisco: ['www.cisco.com'],
  'HPE Aruba': ['support.hpe.com'],
  Juniper: ['www.juniper.net'],
  Ruckus: ['docs.ruckuswireless.com'],
  Netgear: ['www.downloads.netgear.com'],
  'TP-Link': ['www.tp-link.com', 'www.omadanetworks.com'],
  MikroTik: ['mikrotik.com'],
  'D-Link': ['www.dlink.com'],
  Dell: ['dl.dell.com'],
  Synology: ['global.download.synology.com'],
  QNAP: ['www.qnap.com'],
  HPE: ['support.hpe.com'],
  APC: ['download.se.com'],
  CyberPower: ['www.cyberpower.com'],
  Hikvision: ['assets.hikvision.com'],
  Dahua: ['material.dahuasecurity.com'],
  Yealink: ['www.yealink.com', 'support-cdn.yealink.com'],
  nbn: ['www.nbnco.com.au'],
};

describe('every model', () => {
  it('is a complete, valid equipment type with a unique, steady id', () => {
    for (const t of LIBRARY) {
      expect(Template.parse(t), t.id).toEqual(t);
      expect(t.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(t.custom, t.id).toBe(false);
      expect(new Set(t.groups.map((g) => g.id)).size, `${t.id} group ids`).toBe(t.groups.length);
    }
    expect(new Set(LIBRARY.map((t) => t.id)).size).toBe(LIBRARY.length);
    expect(LIBRARY.slice(0, GENERIC.length)).toEqual(GENERIC);
  });

  it('has every port inside the face and none overlapping', () => {
    for (const t of LIBRARY) {
      const f = faceplate(t);
      for (const side of [f.front, f.rear]) {
        for (const p of side) {
          expect(p.x, `${t.id} ${p.id}`).toBeGreaterThanOrEqual(-0.01);
          expect(p.x + p.w, `${t.id} ${p.id}`).toBeLessThanOrEqual(t.width + 0.01);
          expect(p.y, `${t.id} ${p.id}`).toBeGreaterThanOrEqual(0);
          expect(p.y + p.h, `${t.id} ${p.id}`).toBeLessThanOrEqual(t.height + 0.01);
        }
        for (let i = 0; i < side.length; i++) for (let j = i + 1; j < side.length; j++) {
          expect(apart(side[i], side[j]), `${t.id}: ${side[i].id} overlaps ${side[j].id}`).toBe(true);
        }
      }
    }
  });

  it('keeps ports close to life size, so a crowded face is never drawn squashed', () => {
    for (const t of LIBRARY) for (const p of [...faceplate(t).front, ...faceplate(t).rear]) {
      if (p.kind === 'rj45') expect(p.w, `${t.id} ${p.id}`).toBeGreaterThan(11.8);
    }
  });

  it('fits a rack exactly when it bolts to one', () => {
    for (const t of LIBRARY) {
      if (t.form !== 'rack') { expect(t.units, t.id).toBe(0); continue; }
      expect(t.units, t.id).toBeGreaterThan(0);
      expect(t.height, t.id).toBeCloseTo(t.units * RACK_UNIT - 0.8, 5);
      if (real.includes(t)) expect(t.width, t.id).toBe(RACK_WIDTH[19]);
    }
  });

  it('says which of its maker\'s own pages it was checked against', () => {
    for (const t of real) {
      const url = new URL(t.source);
      expect(url.protocol, t.id).toBe('https:');
      expect(MAKER_SITES[t.maker], `${t.id}: ${t.maker}`).toContain(url.hostname);
      expect(url.pathname.length, `${t.id} points at a page, not a home page`).toBeGreaterThan(1);
    }
  });

  it('names its ports so no two on the same kind of socket look alike', () => {
    for (const t of real) {
      const seen = new Set<string>();
      for (const p of portsOf(t).values()) {
        const name = `${p.kind} ${p.label}`;
        expect(seen.has(name), `${t.id} has two ports called ${name}`).toBe(false);
        seen.add(name);
      }
    }
  });
});

/** How many there are of each is held against the makers' pages in checked/. This is about which is which, and where. */
describe('ports on a face', () => {
  it('knows which ports on a mixed switch are faster or stronger', () => {
    const at = (id: string, label: string) => [...portsOf(get(id)).values()].find((p) => p.label === label)!.group;
    expect([1, 24, 25, 32, 33, 40, 41, 48].map((n) => { const g = at('ubnt-usw-pro-max-48-poe', `${n}`); return `${g.speed} ${g.poe}`; }))
      .toEqual(['1000 at', '1000 at', '1000 bt', '1000 bt', '2500 at', '2500 at', '2500 bt', '2500 bt']);
    expect([16, 17].map((n) => at('ubnt-usw-24-poe', `${n}`).poe)).toEqual(['at', 'none']);
    expect([22, 23].map((n) => at('ubnt-usw-pro-hd-24', `${n}`).speed)).toEqual([2500, 10_000]);
    expect([8, 9].map((n) => at('ubnt-usw-pro-xg-24', `${n}`).speed)).toEqual([2500, 10_000]);
    expect([16, 17].map((n) => at('ubnt-usw-pro-xg-48-poe', `${n}`).speed)).toEqual([2500, 10_000]);
    expect(['2', '3', '9 WAN', '12', '13 WAN'].map((n) => at('ubnt-udm-beast', n).speed)).toEqual([1000, 10_000, 10_000, 10_000, 25_000]);
    expect(['2', '3', '5 WAN'].map((n) => at('ubnt-ucg-industrial', n).poe)).toEqual(['at', 'bt', 'bt']);
  });

  it('puts port 1 above port 2 where the real thing does, and in one row where it does not', () => {
    const boxes = (id: string) => new Map(faceplate(get(id)).front.map((p) => [p.label, p]));
    const two = boxes('ubnt-usw-pro-24-poe');
    expect(two.get('1')!.x).toBeCloseTo(two.get('2')!.x);
    expect(two.get('1')!.y).toBeLessThan(two.get('2')!.y);
    expect(two.get('17')!.x).toBeGreaterThan(two.get('16')!.x);
    const one = boxes('ubnt-usw-pro-max-24-poe');
    expect(one.get('1')!.y).toBeCloseTo(one.get('24')!.y);
    expect(one.get('24')!.x).toBeGreaterThan(one.get('1')!.x);
  });

  it('keeps the printed numbers where a maker counts from right to left', () => {
    const left = (id: string) => faceplate(get(id)).rear.filter((p) => p.kind === 'rj45').sort((a, b) => a.x - b.x).map((p) => p.label);
    expect(left('qnap-ts-473a')).toEqual(['LAN 2', 'LAN 1']);
    expect(left('qnap-ts-464u')).toEqual(['LAN 2', 'LAN 1']);
    expect(left('synology-rs422-plus')).toEqual(['LAN 1', 'LAN 2']);
  });
});

describe('routers and firewalls', () => {
  it('are called what their makers call them', () => {
    const kindOf = (id: string) => LIBRARY.find((t) => t.id === id)?.kind;
    for (const id of ['mikrotik-hex', 'mikrotik-hex-s', 'mikrotik-rb4011', 'mikrotik-rb5009', 'tplink-er605', 'tplink-er7206', 'ubnt-udr', 'ubnt-udm']) expect([id, kindOf(id)]).toEqual([id, 'router']);
    for (const id of ['ubnt-udm-pro', 'ubnt-ucg-ultra', 'meraki-mx67', 'sonicwall-tz270']) expect([id, kindOf(id)]).toEqual([id, 'firewall']);
  });
});

describe('servers', () => {
  const servers = real.filter((t) => t.kind === 'server');

  it('have their network jacks and their power on the back', () => {
    expect(servers.length).toBeGreaterThan(10);
    for (const t of servers) {
      expect(t.groups.some((g) => g.kind === 'rj45' && g.role === 'lan'), t.id).toBe(true);
      expect(t.groups.every((g) => g.face === 'rear'), t.id).toBe(true);
      expect(t.groups.some((g) => g.kind === 'inlet'), t.id).toBe(t.form === 'rack');
    }
  });

  it('set the management jack apart, under the name the maker gave it', () => {
    const names = servers.flatMap((t) => t.groups.filter((g) => g.kind === 'rj45' && g.role === 'management').map((g) => `${t.maker} ${g.labels}`));
    expect([...new Set(names)].sort()).toEqual(['Dell iDRAC', 'HPE iLO']);
  });
});

describe('battery backups and power strips', () => {
  const power = real.filter((t) => t.kind === 'ups' || t.kind === 'pdu');

  it('take power in once and give it out, a battery backup always from the back', () => {
    expect(power.length).toBeGreaterThan(30);
    for (const t of power) {
      const count = (kind: string) => t.groups.reduce((n, g) => n + (g.kind === kind ? g.count : 0), 0);
      expect(count('inlet'), t.id).toBe(1);
      expect(count('outlet'), t.id).toBeGreaterThanOrEqual(4);
      if (t.kind === 'ups') expect(t.groups.every((g) => g.face === 'rear'), t.id).toBe(true);
    }
  });

  it('only show a network jack for looking after them, never one for everyday traffic', () => {
    for (const t of power) for (const g of t.groups) if (g.kind === 'rj45') expect(g.role, `${t.id} ${g.id}`).toBe('management');
  });

  it('keep the outlet numbers printed on the back', () => {
    const rows = (id: string) => {
      const all = faceplate(get(id)).rear.filter((p) => p.kind === 'outlet').sort((a, b) => a.y - b.y || a.x - b.x);
      return [...new Set(all.map((p) => p.y))].map((y) => all.filter((p) => p.y === y).map((p) => p.label).join(' '));
    };
    expect(rows('cyberpower-pr1500ert2uc')).toEqual(['1 2 3 4 5', '6 7 8 9 10']);
    expect(rows('cyberpower-pr2200ert2u')).toEqual(['1 2 3 4', '5 6 7 8']);
    expect(rows('cyberpower-ol1500ertxl2u')).toEqual(['5 6 7 8', '1 2 3 4']);
  });
});

describe('camera recorders, phones and nbn boxes', () => {
  /** What is printed beside each socket from left to right, one line per row. */
  const printed = (id: string, face: 'front' | 'rear', wanted: string[] = ['rj45', 'fiber']) => {
    const all = faceplate(get(id))[face].filter((p) => wanted.includes(p.kind)).sort((a, b) => a.y - b.y || a.x - b.x);
    return [...new Set(all.map((p) => p.y))].map((y) => all.filter((p) => p.y === y).map((p) => p.label).join(' '));
  };

  it('number the camera sockets the way each maker does, two rows deep', () => {
    expect(printed('hikvision-ds-7608ni-i2-8p', 'rear')).toEqual(['1 2 3 4', 'LAN', '5 6 7 8']);
    expect(printed('hikvision-ds-7604ni-k1-4p', 'rear')).toEqual(['1 2', 'LAN', '3 4']);
    expect(printed('dahua-nvr4208-8p-ei', 'rear')).toEqual(['1 3 5 7', 'LAN', '2 4 6 8']);
    expect(printed('hikvision-ds-7616ni-m2', 'rear')).toEqual(['LAN 2', 'LAN 1']);
  });

  it('keep the socket for the network apart from the ones that power cameras', () => {
    const recorders = real.filter((t) => t.maker === 'Hikvision' || t.maker === 'Dahua');
    expect(recorders.length).toBeGreaterThan(15);
    for (const t of recorders) {
      const copper = t.groups.filter((g) => g.kind === 'rj45');
      const out = copper.filter((g) => g.poe === 'none');
      expect(out.length, t.id).toBe(1);
      expect(out[0].role, t.id).toBe(copper.length > 1 ? 'uplink' : 'lan');
      expect(copper.every((g) => g.face === 'rear'), t.id).toBe(true);
    }
  });

  it('take a phone\'s power from the wall socket, never from the computer', () => {
    const phones = real.filter((t) => t.kind === 'phone');
    expect(phones.length).toBeGreaterThan(6);
    for (const t of phones) {
      const jacks = t.groups.filter((g) => g.kind === 'rj45'); // some have a socket for a plug pack as well
      const [wall, computer] = [jacks.filter((g) => g.poe !== 'none'), jacks.filter((g) => g.poe === 'none')];
      expect(wall.map((g) => g.labels[0]), t.id).toEqual([t.maker === 'Ubiquiti' ? 'PoE in' : 'LAN']);
      expect(computer.map((g) => g.labels[0]), t.id).toEqual(['PC']);
      expect(t.groups.every((g) => g.face === 'rear' && g.count === 1), t.id).toBe(true);
    }
    expect(printed('yealink-sip-t54w', 'rear')).toEqual(['PC LAN']);
    expect(printed('ubnt-utp-touch', 'rear')).toEqual(['PoE in PC']);
    expect(printed('ubnt-utp-g3-touch-pro', 'rear')).toEqual(['PC PoE in']); // the newer one has them the other way round
  });

  it('show an nbn box with its sockets in the order printed on it', () => {
    expect(printed('nbn-fibre-box-4-port', 'front')).toEqual(['Port 1 Port 2 Port 3 Port 4', 'Optical']);
    expect(printed('nbn-fibre-box-1-port', 'front')).toEqual(['Port', 'Optical']);
    for (const t of real.filter((x) => x.maker === 'nbn')) {
      const [left, right] = [faceplate(t).front.filter((p) => p.kind === 'rj45'), faceplate(t).front.filter((p) => p.kind === 'fiber')];
      expect(Math.min(...right.map((p) => p.x)), t.id).toBeGreaterThan(Math.max(...left.map((p) => p.x)));
      expect(t.groups.find((g) => g.kind === 'fiber')?.role, t.id).toBe('wan');
    }
  });
});

describe('standing in for an unknown model', () => {
  const ports = (t: Template) => [...portsOf(t).values()].filter((p) => p.kind === 'rj45').length;

  it('always finds something of the right kind to draw', () => {
    for (const kind of DeviceKind.options) {
      const t = standIn(kind);
      expect(t.id.startsWith('gen-'), kind).toBe(true);
      if (GENERIC.some((g) => g.kind === kind)) expect(t.kind).toBe(kind);
    }
  });

  it('picks the closest switch with room for every port, counting the fibre slots, and never says it has PoE', () => {
    const picked = [5, 8, 9, 16, 24, 26, 28, 29, 48, 52].map((n) => standIn('switch', n).id.replace('gen-switch-', ''));
    expect(picked).toEqual(['5', '8', '16', '16', '24', '24', '24', '48', '48', '48']);
    expect(standIn('switch', 500).id).toBe('gen-switch-48'); // the biggest there is
    expect(standIn('switch').id).toBe('gen-switch-8'); // nobody said, so a common one
  });

  it('gives other gear enough ports when it can', () => {
    expect(ports(standIn('server', 2))).toBeGreaterThanOrEqual(2);
    expect(ports(standIn('firewall', 8))).toBeGreaterThanOrEqual(8);
    expect(ports(standIn('patch-panel', 30))).toBeGreaterThanOrEqual(30);
  });

  it('does not take a server for a tower, or a panel for a narrow one, because few of its ports are known', () => {
    for (const n of [0, 1, 2, 12]) expect([standIn('server', n).id, standIn('patch-panel', n).id]).toEqual(['gen-server-1u', 'gen-panel-24']);
  });

  it('draws a phone or tablet without sockets, unless it is said to have one', () => {
    expect(standIn('mobile').groups).toEqual([]);
    expect(ports(standIn('mobile', 1))).toBeGreaterThanOrEqual(1);
  });
});
