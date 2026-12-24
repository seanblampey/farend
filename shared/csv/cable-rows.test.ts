import { describe, expect, it } from 'vitest';
import { cablesToCsv, planCsv, sheetLayout } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { makeCable, placeEnd, portEnd } from '../make.ts';
import { applyOps } from '../ops.ts';
import type { Site } from '../schema.ts';
import { empty, lines, load, named, wired } from './test-kit.ts';

const site = demoSite();
const NOTHING_NEW = { ops: [], problems: [] };
/** What each cable joins, by name only. */
const joined = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => (e.type === 'port' ? s.devices.find((d) => d.id === e.deviceId)?.name : `${e.type} ${e.text}`)).join(' to '));

describe('a cable listed from both ends', () => {
  it('fills in from the second row what the first one left blank', () => {
    const text = lines(
      'Device,Port,IP,Far device,Far port,Label,Colour,VLAN,Notes',
      'SW1,1,10.20.0.2,PC-1,LAN,A-1,Green,,', 'SW1,2,10.20.0.2,PC-2,LAN,,,,',
      'PC-1,LAN,10.20.0.21,SW1,1,,,Office,Desk by the window', 'PC-2,LAN,10.20.0.22,SW1,2,A-2,Red,,',
    );
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toBe('2 cables and 3 new devices');
    expect(s.cables.map((c) => [c.label, c.color, c.notes])).toEqual([['A-1', '#2e9b57', 'Desk by the window'], ['A-2', '#c8322b', '']]);
    expect(s.devices.map((d) => [d.name, d.ip])).toEqual([['SW1', '10.20.0.2'], ['PC-1', '10.20.0.21'], ['PC-2', '10.20.0.22']]);
    expect(named(s, 'SW1').ports['lan-1'].vlan).toBe('Office');
    expect(planCsv(s, text)).toMatchObject(NOTHING_NEW);
  });
  it('makes one change to a cable that is on record, whichever rows it is on', () => {
    const text = lines('From device,From port,To device,To port,Label,Length,Notes', 'Core switch,17,Patch panel A,17,NEW-17,,', 'Patch panel A,17,Core switch,17,,1.5,Swapped');
    const { site: s, plan } = load(site, text);
    expect(plan).toMatchObject({ problems: [], ops: [{ op: 'cable.update', id: 'lead-core-17', patch: { label: 'NEW-17', meters: 1.5, notes: 'Swapped' } }] });
    expect(plan.ops).toHaveLength(1);
    expect(planCsv(s, text)).toMatchObject(NOTHING_NEW);
  });
  it('keeps both labels and both notes, and says what it leaves out where the rows disagree', () => {
    const text = lines('Device,Port,Far device,Far port,Label,Colour,Length,Notes', 'SW1,1,PP-A,1,A-1,Green,2,Tight bend', 'PP-A,1,SW1,1,B-1,Blue,2,Behind the shelf');
    const { site: s, plan } = load(empty, text);
    expect(s.cables).toMatchObject([{ label: 'A-1', color: '#2e9b57', meters: 2, notes: 'Tight bend\nBehind the shelf\nAlso labelled B-1.' }]);
    expect(plan.problems).toEqual([{ row: 3, message: 'Row 2 gives this cable another colour, so Blue was left out.' }]);
    expect(planCsv(s, text).ops).toEqual([]);
  });
  it('says nothing twice when both rows say the same', () => {
    const { site: s } = load(empty, 'Device,Port,Far device,Far port,Label,Notes,VLAN\nSW1,1,PP-A,1,A-1,Same words,10\nPP-A,1,SW1,1,A-1,Same words,10');
    expect(s.cables).toMatchObject([{ label: 'A-1', notes: 'Same words' }]);
  });
});

describe('ends that nobody is sure of', () => {
  const WORDS = ['Unknown', 'TBC', 'TBA', 'None', 'n/a', '-', '?', 'Spare', 'Reserved', 'Total', 'Total: 2', '2 cables', 'Internet', 'Car port 2', 'Not placed yet'];
  it('brings them back from Farend’s own sheet just as they were', () => {
    const places = applyOps(site, WORDS.map((words, i) => ({ op: 'cable.add', cable: makeCable({ a: portEnd('core', `lan-${i + 25}`), b: placeEnd(words), label: words, notes: words }) }))).site;
    const devices = applyOps(site, WORDS.map((name, i) => ({ op: 'device.update', id: site.devices[i].id, patch: { name } }))).site;
    for (const s of [places, devices]) {
      const text = cablesToCsv(s);
      expect(planCsv(s, text)).toMatchObject(NOTHING_NEW);
      const { site: again, plan } = load({ ...empty, rooms: site.rooms }, text);
      expect(plan.problems).toEqual([]);
      expect(joined(again)).toEqual(joined(s));
    }
  });
  it('takes a question mark in somebody else’s sheet for a cable that goes nobody knows where', () => {
    const text = lines('Switch,Port,Device,Device port', 'SW1,1,Unknown,', 'SW1,2,TBC,', 'SW1,3,?,', 'SW1,4,not sure,', 'SW1,5,unknown,3');
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to Unknown', 'SW1 port 2 to TBC', 'SW1 port 3 to Unknown', 'SW1 port 4 to not sure', 'SW1 port 5 to unknown, port 3']);
    expect(s.devices.map((d) => d.name)).toEqual(['SW1']);
    expect(planCsv(s, text)).toMatchObject(NOTHING_NEW);
  });
  it('knows the cable again once somebody has found out where it goes', () => {
    const { site: s } = load(empty, 'Switch,Port,Device\nSW1,1,Unknown\nSW1,2,Printer');
    // The record is ahead of the sheet: nothing to say. The sheet is ahead of the record: that end is filled in.
    expect(planCsv(s, 'Switch,Port,Device\nSW1,2,?')).toMatchObject(NOTHING_NEW);
    const { site: found, plan } = load(s, 'Switch,Port,Device,Label\nSW1,1,Till 1,T-1');
    expect(plan.problems).toEqual([]);
    expect(wired(found)).toEqual(['SW1 port 1 to Till 1', 'SW1 port 2 to Printer']);
    expect(found.cables.map((c) => c.id)).toEqual(s.cables.map((c) => c.id));
  });
});

describe('a port that a row leaves out', () => {
  it('leaves the ports that other rows name to those rows', () => {
    const text = 'Switch,Port,Device,Device port\nSW1,1,Server,\nSW1,2,Server,NIC 1\nSW1,3,Server,\nSW1,4,Server,NIC 3';
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to Server port NIC 2', 'SW1 port 2 to Server port NIC 1', 'SW1 port 3 to Server port NIC 4', 'SW1 port 4 to Server port NIC 3']);
    expect(planCsv(s, text)).toMatchObject(NOTHING_NEW);
  });
  it('is filled in by a later row about the same cable', () => {
    const { site: s, plan } = load(site, 'Device,Port,Far device,Far port\nCore switch,30,Brew server,\nBrew server,NIC 4,Core switch,30');
    expect(plan.problems).toEqual([]);
    expect(wired(s).filter((w) => !wired(site).includes(w))).toEqual(['Core switch port 30 to Brew server port NIC 4']);
    expect(s.cables.at(-1)?.notes).toBe('');
  });
  it('is filled in when the sheet comes back with the port in it', () => {
    const first = load(site, 'Device,Port,Far device,Far port,Notes\nCore switch,30,Brew server,,Blue sleeve').site;
    expect(first.cables.at(-1)).toMatchObject({ b: portEnd('server', 'nic-3'), notes: 'Blue sleeve\nThe spreadsheet did not say which port on Brew server.' });
    const { site: s, plan } = load(first, 'Device,Port,Far device,Far port,Notes\nCore switch,30,Brew server,NIC 4,Blue sleeve');
    expect(plan).toMatchObject({ problems: [], ops: [{ op: 'cable.update', patch: { b: portEnd('server', 'nic-4'), notes: 'Blue sleeve' } }] });
    expect(s.cables.length).toBe(first.cables.length);
  });
});

describe('rows that aren’t cables', () => {
  it('skips headings that come round again, and totals', () => {
    const { site: s, plan } = load(empty, lines(
      'From device,From port,To device,To port,', 'SW1,1,Printer,,', 'Subtotal,1,,,', 'FROM DEVICE,From  port,To device,To port', 'SW1,2,Till,,', 'Total,2,2 devices,,', 'Total cables:,2,,,', 'Grand total,,,2,',
      'Total: 2,,,,', 'Number of cables: 2,,,,', ',,Total ports used: 2,,', '2 cables,,,,', '(2 rows),,,,', 'Page 1 of 1,,,,', 'Printed 24 Dec 2026,,,,',
    ));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to Printer', 'SW1 port 2 to Till']);
    expect(s.devices.map((d) => d.name)).toEqual(['SW1', 'Printer', 'Till']);
  });
  it.each(['Spare', 'reserved', 'Reserved for CCTV', 'disabled', 'Disabled - faulty', 'shut down', 'not in use', 'Not connected', 'unpatched', 'Free (was printer)', 'None', 'n/a', '-', '—', 'No cable', 'nothing', 'Blank'])('knows that nothing is plugged in where a sheet says “%s”', (word) => {
    const { site: s, plan } = load(empty, `Switch,Port,Device,Room\nSW1,1,${word},\nSW1,2,Printer,\nSW1,3,,${word}`);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 2 to Printer']);
  });
  it('still knows a name when it sees one', () => {
    const names = ['Spare laptop', 'Disabled toilet alarm', 'Total Tools till', 'Free weights TV', 'None such printer'];
    const { site: s } = load(empty, lines('Switch,Port,Device', ...names.map((n, i) => `SW1,${i + 1},${n}`)));
    expect(s.devices.slice(1).map((d) => d.name)).toEqual(names);
  });
});

describe('a device and its port in one cell', () => {
  it('leaves a name whole when “port” is only a word in it', () => {
    const names = ['Car port camera', 'Loading port 2 camera', 'Car port 2', 'Port side door', 'Air port TV', 'Printer, port side'];
    const { site: s, plan } = load(empty, lines('Switch,Port,Device', ...names.map((n, i) => `SW1,${i + 1},"${n}"`)));
    expect(plan.problems).toEqual([]);
    expect(s.devices.slice(1).map((d) => d.name)).toEqual(names);
  });
  it.each([
    ['PP-A port 5', 'PP-A port 5'], ['PP-A, port 5', 'PP-A port 5'], ['PP-A - Port 5 back', 'PP-A port 5 back'], ['SW2 port Gi1/0/5', 'SW2 port 5'], ['SW2 port SFP 2', 'SW2 port SFP+ 2'], ['Main router port WAN1', 'Main router port WAN1'], ['Main router port LAN 2', 'Main router port LAN 2'],
  ])('splits “%s”', (cell, end) => {
    const { site: s, plan } = load(empty, `Switch,Port,Connected to\nSW1,1,"${cell}"`);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual([`SW1 port 1 to ${end}`]);
  });
  it('goes by the record when something there is really called that', () => {
    const { site: s, plan } = load(applyOps(site, [{ op: 'device.update', id: 'server', patch: { name: 'Loading port 2' } }]).site, 'Switch,Port,Device\nCore switch,30,Loading port 2');
    expect(plan.problems).toEqual([]);
    expect(s.cables.at(-1)?.b).toMatchObject({ deviceId: 'server' });
  });
});

describe('sheets out of other programs', () => {
  it('reads NetBox’s table of cables', () => {
    const text = lines(
      'ID,Label,Site A,Location A,Rack A,Device A,Termination A,Site B,Location B,Rack B,Device B,Termination B,Status,Type,Length,Color,Color Name',
      '7,L-7,HQ,,R1,sw1,GigabitEthernet1/0/7,HQ,,R1,pp1,7,Connected,CAT6,2.0 m,2563c9,Blue', '8,L-8,HQ,,R1,sw1,GigabitEthernet1/0/8,HQ,,R2,sw2,GigabitEthernet1/0/1,Connected,CAT6A,,,',
    );
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['sw1 port 7 to pp1 port 7', 'sw1 port 8 to sw2 port 1']);
    expect(s.cables[0]).toMatchObject({ label: 'L-7', kind: 'cat6', meters: 2, color: '#2563c9', status: 'to-confirm' });
  });
  it.each([
    'Device,Interface,Neighbor,Neighbor interface', 'Local device,Local interface,Remote device,Remote interface', 'Switch,Port,Neighbour,Neighbour port', 'Device,Local Port,LLDP Neighbor,Neighbor Port', 'Device A,Interface A,Device Z,Interface Z',
  ])('reads a list of neighbours headed %s', (headings) => {
    const { site: s, plan } = load(empty, `${headings}\nsw1,Gi1/0/1,sw2,Gi1/0/24`);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['sw1 port 1 to sw2 port 24']);
  });
  it('says what it took their columns for', () => {
    expect(sheetLayout('Device A,Termination A,Device B,Termination B\nsw1,1,sw2,2').headings.map((h) => h.as)).toEqual(['from.device', 'from.port', 'to.device', 'to.port']);
  });
});
