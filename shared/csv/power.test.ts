// Power leads in a spreadsheet: which supply a name means, and lists of what is plugged into which power strip.
import { describe, expect, it } from 'vitest';
import { cablesToCsv, sheetLayout } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { portsOf } from '../faceplate.ts';
import { findModel } from '../library/index.ts';
import { makeCable, makeDevice, placeEnd, portEnd } from '../make.ts';
import { applyOps } from '../ops.ts';
import type { Site } from '../schema.ts';
import { takesPower } from '../words.ts';
import { supplyOf } from './supplies.ts';
import { empty, lines, load, named, wired } from './test-kit.ts';

const demo = demoSite();
/** The sample before anybody wrote down where its power comes from. */
const site: Site = { ...demo, cables: demo.cables.filter((c) => c.kind !== 'power') };
const HEADS = 'Device,Port,Far end,Far port';
/** How the first and the second of two power supplies are called. */
const PAIRS: [string, string][] = [
  ['PSU 1', 'PSU 2'], ['PSU1', 'PSU2'], ['Power 1', 'Power 2'], ['PWR1', 'PWR2'], ['PS1', 'PS2'], ['PS-1', 'PS-2'], ['AC 1', 'AC 2'], ['DC IN 1', 'DC IN 2'], ['Inlet 1', 'Inlet 2'], ['Mains 1', 'Mains 2'], ['IEC 1', 'IEC 2'],
  ['Power supply 1', 'Power supply 2'], ['Power inlet 1', 'Power inlet 2'], ['Power port 1', 'Power port 2'], ['Power cord 1', 'Power cord 2'], ['PSU 0', 'PSU 1'], ['PSU#1', 'PSU#2'], ['PSU 01', 'PSU 02'],
  ['PSU A', 'PSU B'], ['PSU-A', 'PSU-B'], ['Power A', 'Power B'], ['Power supply A', 'Power supply B'], ['A feed', 'B feed'], ['Left PSU', 'Right PSU'], ['PSU L', 'PSU R'],
  ['Power supply (left)', 'Power supply (right)'], ['Primary PSU', 'Secondary PSU'], ['Main power', 'Backup power'], ['PSU 1 (A feed)', 'PSU 2 (B feed)'],
];
/** The inlets that two leads from outlets 1 and 2 of 'Strip X' end up in, counting from 1. */
function inlets(s: Site, name: string): number[] {
  const d = named(s, name);
  const all = [...portsOf(s.templates[d.templateId]).values()].filter((p) => takesPower(p.kind)).map((p) => p.id);
  return [1, 2].map((n) => {
    const lead = s.cables.find((c) => c.label === `W${n}`);
    const end = [lead?.a, lead?.b].find((e) => e?.type === 'port' && e.deviceId === d.id);
    return end?.type === 'port' ? all.indexOf(end.portId) + 1 : 0;
  });
}

describe('what a power supply is called', () => {
  it.each(PAIRS)('takes “%s” and “%s” for the two supplies of something new', (one, two) => {
    for (const who of ['VMHOST1', 'SW1', 'Server', 'FW1', 'NAS', 'BRISBANE-07', 'Till 9']) {
      const { site: s, plan } = load(empty, lines(`${HEADS},Label`, `Strip X PDU,1,${who},${one},W1`, `Strip X PDU,2,${who},${two},W2`, `Core switch,5,${who},LAN 1,`));
      expect(plan.problems, who).toEqual([]);
      expect(inlets(s, who), who).toEqual([1, 2]);
      expect(s.cables.map((c) => c.kind), who).toEqual(['power', 'power', 'unknown']);
    }
  });
  it.each(PAIRS)('takes “%s” and “%s” for the two on a server that is on record', (one, two) => {
    const { site: s, plan } = load(site, lines(`${HEADS},Label`, `Power strip,1,Brew server,${one},W1`, `Power strip,2,Brew server,${two},W2`));
    expect(plan.problems).toEqual([]);
    expect(inlets(s, 'Brew server')).toEqual([1, 2]);
  });
  it('knows that the only one can be called the first', () => {
    for (const name of ['PSU 1', 'PSU1', 'Power 1', 'PSU A', 'Power supply (left)', 'Main power']) {
      expect(wired(load(site, lines(HEADS, `Power strip,3,Core switch,${name}`)).site), name).toContain('Power strip outlet 3 to Core switch');
    }
    expect(load(site, lines(HEADS, 'Power strip,3,Core switch,PSU 2')).plan.problems).toEqual([{ row: 2, message: 'Core switch does not have a port called PSU 2.' }]);
  });
  it('goes by the number beside each one, wherever it is on the back', () => {
    const at = (maker: string, model: string, ...names: string[]): string[] => {
      const template = findModel(maker, model)!;
      const s = applyOps(site, [{ op: 'template.put', template }, { op: 'device.add', device: makeDevice({ name: 'Box', kind: template.kind, templateId: template.id, place: { type: 'room', roomId: null, spot: '' } }) }]).site;
      const { site: done, plan } = load(s, lines(HEADS, ...names.map((n, i) => `Power strip,${i + 1},Box,${n}`)));
      expect(plan.problems).toEqual([]);
      const box = named(done, 'Box');
      return done.cables.slice(-names.length).map((c) => { const e = c.b; return e.type === 'port' && e.deviceId === box.id ? portsOf(template).get(e.portId)!.label : ''; });
    };
    // This one counts from nought, and the person with the sheet may not.
    expect(at('Juniper', 'EX3400-24T', 'PSU 0', 'PSU 1')).toEqual(['PSU 0', 'PSU 1']);
    expect(at('Juniper', 'EX3400-24T', 'PSU 1', 'PSU 2')).toEqual(['PSU 0', 'PSU 1']);
    expect(at('Juniper', 'EX3400-24T', 'PSU 1')).toEqual(['PSU 1']);
    // The second supply is an extra, and sits before the first.
    expect(at('Sophos', 'XGS 2100', 'PSU 1', 'PSU 2')).toEqual(['Power', 'Power 2']);
    // Next to its own mains socket there is one for a separate backup unit.
    expect(at('Dell', 'N1524', 'PSU 1')).toEqual(['Power']);
  });
  it('keeps the letters somebody goes by, and leaves out what says no more than the drawing', () => {
    const labels = (one: string, two: string): (string | undefined)[] => {
      const d = named(load(empty, lines(HEADS, `Strip X PDU,1,Server,${one}`, `Strip X PDU,2,Server,${two}`)).site, 'Server');
      return ['psu-1', 'psu-2'].map((id) => d.ports[id]?.label);
    };
    expect(labels('PSU A', 'PSU B')).toEqual(['PSU A', 'PSU B']);
    expect(labels('PSU 1', 'PSU 2')).toEqual([undefined, undefined]);
    expect(labels('PWR1', 'PWR2')).toEqual([undefined, undefined]);
  });
  it('reads the same sheet again without a change', () => {
    for (const [one, two] of PAIRS) {
      const text = lines(HEADS, `Strip X PDU,1,VMHOST1,${one}`, `Strip X PDU,2,VMHOST1,${two}`, 'Core switch,5,VMHOST1,LAN 1');
      expect(load(load(empty, text).site, text).plan, one).toMatchObject({ ops: [], problems: [] });
    }
  });
  it('is not every name with a number or a letter', () => {
    for (const name of ['Power over Ethernet', 'PoE 1', 'Uplink A', 'Port 1', 'A', '1', 'LAN 1', 'Console', 'Input 1', 'USB 2', 'PSU 1 2', 'Feedback 1', '']) expect(supplyOf(name, 'speaker'), name).toBeNull();
    for (const name of ['Power', 'PSU', 'Mains', 'AC in', 'Power supply', 'Input', 'In', 'C14', 'IEC C14', '12V', 'DC 12V', '12V DC in', 'Power (C14)', 'PSU (Cisco)']) expect(supplyOf(name, 'speaker'), name).toBe('any');
    // On something that hands power on, a plain number is one of its outlets, and an input is where its own comes in.
    expect(['Power 3', 'AC 3', 'IEC 3'].map((name) => supplyOf(name, 'pdu'))).toEqual([null, null, null]);
    expect(['Input A', 'Input B', 'Inlet 2', 'Mains 1', 'PSU 1'].map((name) => supplyOf(name, 'ups'))).toEqual([1, 2, 2, 1, 1]);
  });
  it('tells the inputs of a battery backup from its outlets', () => {
    const { site: s, plan } = load(empty, lines(HEADS, 'UPS 1,Input A,Wall socket 1,', 'UPS 1,Input B,Wall socket 2,', 'UPS 1,1,PDU left,Input', 'UPS 1,Power 2,PDU right,In'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['UPS 1 Input A to Wall socket 1', 'UPS 1 Input B to Wall socket 2', 'UPS 1 outlet 1 to PDU left', 'UPS 1 outlet 2 to PDU right']);
  });
  it('gives something that is usually run through its network lead a socket when the sheet says it has one', () => {
    const { site: s, plan } = load(empty, lines(HEADS, 'PDU left,1,Dock camera,Power', 'PDU left,2,Gate reader,PSU 1'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['PDU left outlet 1 to Dock camera', 'PDU left outlet 2 to Gate reader']);
  });
});

describe('a row about a power lead', () => {
  it('means a power supply by a plain number or letter', () => {
    const text = lines(`${HEADS},Type`, 'PDU A,1,VMHOST1,1,Power', 'PDU B,1,VMHOST1,2,Power', 'PDU A,2,SW1,A,C13 to C14', 'PDU B,2,SW1,B,IEC lead', 'SW1,1,VMHOST1,1,Cat 6', 'SW1,2,VMHOST1,2,Cat 6');
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(s.cables.map((c) => c.kind)).toEqual(['power', 'power', 'power', 'power', 'cat6', 'cat6']);
    expect(wired(s)).toEqual(['PDU A outlet 1 to VMHOST1 Power 1', 'PDU A outlet 2 to SW1 Power A', 'PDU B outlet 1 to VMHOST1 Power 2', 'PDU B outlet 2 to SW1 Power B', 'SW1 port 1 to VMHOST1 port NIC 1', 'SW1 port 2 to VMHOST1 port NIC 2']);
    expect(load(s, text).plan).toMatchObject({ ops: [], problems: [] });
  });
  it('goes into a power socket whatever that is called', () => {
    const { site: s, plan } = load(empty, lines(`${HEADS},Type`, 'PDU A,1,Gateway,Power,Power', 'PDU A,2,Gateway,USP Connect,Power', 'PDU A,3,Gateway,RPS,Power'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['PDU A outlet 1 to Gateway Power 1', 'PDU A outlet 2 to Gateway USP Connect', 'PDU A outlet 3 to Gateway RPS']);
  });
});

describe('a list of what is plugged into each power strip', () => {
  const RESULT = ['PDU-A outlet 1 to SRV01 Power 1', 'PDU-A outlet 2 to SW-CORE Power A', 'PDU-B outlet 1 to SRV01 Power 2', 'PDU-B outlet 2 to SW-CORE Power B'];
  const ROWS = [['PDU-A', '1', 'SRV01', '1'], ['PDU-B', '1', 'SRV01', '2'], ['PDU-A', '2', 'SW-CORE', 'A'], ['PDU-B', '2', 'SW-CORE', 'B']];
  const sheet = (heads: string, order = [0, 1, 2, 3]): string => lines(heads, ...ROWS.map((r) => order.map((i) => r[i]).join(',')));
  it.each([
    ['PDU,Outlet,Device,PSU'], ['PDU,Outlet,Device,Power supply'], ['PDU name,Outlet number,Connected device,PSU'], ['PDU,PDU outlet,Host,Inlet'], ['Power strip,Socket,Equipment,PSU'], ['UPS,Port,Device,PSU'], ['PDU,Outlet no,Server,Power supply'],
  ])('is a list of cables under %s', (heads) => {
    const { site: s, plan } = load(empty, sheet(heads));
    expect(plan).toMatchObject({ about: 'cables', problems: [], summary: '4 cables and 4 new devices' });
    expect(wired(s)).toEqual(RESULT);
    expect(s.cables.every((c) => c.kind === 'power')).toBe(true);
    expect(named(s, 'SRV01').kind).toBe('server');
  });
  it('can start from the equipment', () => {
    const turned = RESULT.map((w) => w.split(' to ').reverse().join(' to ')).sort();
    expect(wired(load(empty, sheet('Device,PSU,PDU,Outlet', [2, 3, 0, 1])).site)).toEqual(turned);
    expect(wired(load(empty, sheet('Device,PDU,Outlet,PSU', [2, 0, 1, 3])).site)).toEqual(turned);
  });
  it('knows a power strip by the heading, whatever it is called', () => {
    const { site: s, plan } = load(empty, lines('Power strip,Socket,Device', 'Left side,1,SRV01', 'Left side,2,Till 3', 'Right side,1,SRV01'));
    expect(plan.problems).toEqual([]);
    expect(['Left side', 'Right side', 'SRV01', 'Till 3'].map((n) => named(s, n).kind)).toEqual(['pdu', 'pdu', 'server', 'till']);
    expect(wired(s)).toEqual(['Left side outlet 1 to SRV01 Power 1', 'Left side outlet 2 to Till 3', 'Right side outlet 1 to SRV01 Power 2']);
    expect(named(load(empty, lines('UPS,Outlet,Device', 'Back room,1,SRV01')).site, 'Back room').kind).toBe('ups');
  });
  it('has room for as many outlets as the sheet has numbers for', () => {
    const rows = Array.from({ length: 24 }, (_, i) => `PDU-A,Outlet ${i + 1},Till ${i + 1}`);
    const { site: s, plan } = load(empty, lines('PDU,Outlet,Device', ...rows));
    expect(plan).toMatchObject({ problems: [], summary: '24 cables and 25 new devices' });
    expect(s.templates[named(s, 'PDU-A').templateId].model).toBe('Power strip, 24 outlets');
    expect(wired(s)).toContain('PDU-A outlet 24 to Till 24');
  });
  it('can count its outlets from nought', () => {
    const text = lines('PDU,Outlet,Device', ...Array.from({ length: 8 }, (_, i) => `PDU-A,Outlet ${i},Till ${i + 1}`));
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toHaveLength(8);
    expect(wired(s)).toEqual(expect.arrayContaining(['PDU-A outlet Outlet 0 to Till 1', 'PDU-A outlet Outlet 1 to Till 2']));
    expect(load(s, text).plan).toMatchObject({ ops: [], problems: [] });
  });
  it('can have a power strip that is on the network', () => {
    for (const name of ['Network', 'Mgmt', 'Eth0', 'LAN 1']) {
      const { site: s, plan } = load(empty, lines('PDU,Outlet,Device,Port', 'PDU-A,1,SRV01,PSU 1', `PDU-A,${name},SW1,5`));
      expect(plan.problems, name).toEqual([]);
      expect(s.cables.map((c) => c.kind), name).toEqual(['power', 'unknown']);
      expect(named(s, 'PDU-A').kind, name).toBe('pdu');
    }
  });
  it('keeps the names that outlets have beside their numbers', () => {
    const { site: s, plan } = load(empty, lines(`${HEADS},Type`, 'UPS 1,Surge 2,SRV01,PSU 1,Power', 'UPS 1,2,SRV01,PSU 2,Power', 'UPS 1,Outlet 3,Till 3,,Power', 'UPS 1,Cloud,SW1,7,Cat 6', 'UPS 1,Out,SW1,8,Cat 6'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['UPS 1 outlet 2 to SRV01 Power 2', 'UPS 1 outlet 3 to Till 3', 'UPS 1 outlet Surge 2 to SRV01 Power 1', 'UPS 1 port Cloud to SW1 port 7', 'UPS 1 port Out to SW1 port 8']);
  });
  it('knows what gives power by what is plugged into it, when its name doesn’t say', () => {
    const { site: s, plan } = load(empty, lines(`${HEADS},Type`, 'Left side,1,SRV01,PSU 1,Power', 'Left side,2,Till 3,,Power', 'Till 4,,Left side,3,Power', 'Grey box,4,Left side,In,Power', 'Grey box,Network,SW1,7,Cat 6'));
    expect(plan.problems).toEqual([]);
    expect(['Left side', 'Grey box', 'SRV01'].map((n) => named(s, n).kind)).toEqual(['pdu', 'ups', 'server']);
    expect(wired(s)).toEqual(['Grey box outlet 4 to Left side', 'Grey box to SW1 port 7', 'Left side outlet 1 to SRV01 Power 1', 'Left side outlet 2 to Till 3', 'Till 4 to Left side outlet 3']);
  });
  it('is still a list of equipment when the power is only one of the things it says', () => {
    for (const heads of ['Name,Model,Serial number,PDU,Outlet', 'Rack,U,Device,PDU', 'Rack,U,Device,PDU,Outlet', 'Name,Location,UPS', 'Device,PDU A,PDU B', 'Name,Location,Outlet']) expect(sheetLayout(`${heads}\nx,y,z,w,v`).about, heads).toBe('devices');
    for (const heads of ['Device,UPS', 'Rack,PDU,Outlet,Device,PSU', 'PDU,Outlet,Device,Room']) expect(sheetLayout(`${heads}\nx,y,z,w,v`).about, heads).toBe('cables');
  });
  it('leaves an outlet on the wall alone', () => {
    const { site: s } = load(empty, lines('Switch,Port,Outlet', 'SW1,1,A-17', 'SW1,2,A-18'));
    expect(wired(s)).toEqual(['SW1 port 1 to Outlet A-17', 'SW1 port 2 to Outlet A-18'].map((w) => w.replace('Outlet ', '')));
  });
});

describe('the sample’s own sheet', () => {
  it('keeps a lead in the front of a panel there, also when it goes to a place', () => {
    const s = applyOps(demo, [{ op: 'cable.add', cable: makeCable({ a: portEnd('panel-a', 'p-24'), b: placeEnd('Desk by the door'), label: 'Loose one' }) }]).site;
    const lead = load({ ...s, cables: [] }, cablesToCsv(s)).site.cables.find((c) => c.label === 'Loose one');
    expect(lead?.a).toEqual({ type: 'port', deviceId: 'panel-a', portId: 'p-24', side: 'front' });
  });
  /** What each cable joins, by name only. */
  const joined = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => (e.type === 'port' ? s.devices.find((d) => d.id === e.deviceId)?.name : `${e.type} ${e.text}`)).join(' to '));
  it('brings back every cable in a new site, also when no name says what anything is', () => {
    const nameless = applyOps(demo, demo.devices.map((d, i) => ({ op: 'device.update', id: d.id, patch: { name: `Thing ${i + 1}` } }))).site;
    for (const s of [demo, nameless]) {
      const { site: again, plan } = load({ ...empty, rooms: demo.rooms }, cablesToCsv(s));
      expect(plan.problems).toEqual([]);
      expect(joined(again)).toEqual(joined(s));
      expect(again.cables.map((c) => c.kind)).toEqual(s.cables.map((c) => c.kind));
      expect(load(again, cablesToCsv(s)).plan).toMatchObject({ ops: [], problems: [] });
    }
  });
});
