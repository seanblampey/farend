// Opening a sheet: headings, what each column is for, and people saying so themselves.
import { describe, expect, it } from 'vitest';
import { gridOf, planCsv, sheetLayout, type Column, type Said } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { applyOps } from '../ops.ts';
import type { Site } from '../schema.ts';
import { cablesToCsv } from './write.ts';
import { empty, lines, load, named, wired } from './test-kit.ts';

const site = demoSite();
/** What each column of a sheet is taken for. */
const readAs = (heads: string, said: Said = [], ...rows: string[]): (Column | null)[] =>
  sheetLayout(lines(heads, ...(rows.length ? rows : [heads.split(',').map((_, i) => `x${i}`).join(',')])), { columns: said }).headings.map((h) => h.as);

describe('what a sheet is about', () => {
  it.each([
    ['cables', 'From,To'], ['cables', 'Switch,Port,Device'], ['cables', 'Device,Port,Device,Port'], ['cables', 'Port,Connected to,Switch'], ['cables', 'Cable,A side,B side,Length'],
    ['devices', 'Name,Kind'], ['devices', 'Hostname,IP address,MAC address'], ['devices', 'Asset,Assigned to,Serial'], ['devices', 'Rack,U,Device'], ['devices', 'Name,Location'], ['devices', 'MAC'], ['devices', 'Device,Model,Serial number,Location'],
  ])('is %s when the headings are %s', (about, heads) => expect(sheetLayout(`${heads}\nx,y,z,w`).about).toBe(about));
  it('can be said by a person', () => {
    const text = lines('Name,Port,Location', 'Till 9,1,Taproom');
    expect(sheetLayout(text)).toMatchObject({ about: 'cables', headings: [{ as: 'from.device' }, { as: 'from.port' }, { as: 'to.place' }] });
    expect(load(empty, text).site.cables).toHaveLength(1);
    expect(sheetLayout(text, { about: 'devices' })).toMatchObject({ about: 'devices', headings: [{ as: 'device.name' }, { as: null }, { as: 'device.place' }] });
    expect(load(empty, text, { about: 'devices' }).site).toMatchObject({ cables: [], devices: [{ name: 'Till 9' }] });
  });
});

describe('columns that somebody has chosen', () => {
  const odd = lines('Gerät,Anschluss,Ziel,Buchse', 'Core switch,25,Laptop 1,', 'Core switch,26,Laptop 2,');
  it('makes a sheet with unknown headings usable', () => {
    const lost = sheetLayout(odd);
    expect(lost).toMatchObject({ about: 'cables', top: 1 });
    expect(lost.headings).toEqual([
      { i: 0, letter: 'A', heading: 'Gerät', as: null, example: 'Core switch' }, { i: 1, letter: 'B', heading: 'Anschluss', as: null, example: '25' },
      { i: 2, letter: 'C', heading: 'Ziel', as: null, example: 'Laptop 1' }, { i: 3, letter: 'D', heading: 'Buchse', as: null, example: '' },
    ]);
    expect(planCsv(site, odd)).toMatchObject({ stuck: 'columns', ops: [] });
    const columns: Column[] = ['from.device', 'from.port', 'to.device', 'to.port'];
    const { site: done, plan } = load(site, odd, { columns });
    expect(plan).toMatchObject({ stuck: null, problems: [], summary: '2 cables and 2 new devices' });
    expect(wired(done)).toContain('Core switch port 25 to Laptop 1');
    expect(sheetLayout(odd, { columns }).headings.map((h) => h.as)).toEqual(columns);
  });
  it('goes by what was chosen and nothing else, and knows from that what the sheet is about', () => {
    const text = lines('Name,Serial number,IP', 'Kiosk,10.20.0.5,S-1');
    const { site: done, plan } = load(empty, text, { columns: ['device.name', 'device.ip', null] });
    expect(plan).toMatchObject({ about: 'devices', problems: [] });
    expect(named(done, 'Kiosk')).toMatchObject({ ip: '10.20.0.5', serial: '' });
    expect(planCsv(empty, text, { columns: [null, null, null] })).toMatchObject({ stuck: 'columns', ops: [] });
    expect(planCsv(empty, text, { about: 'devices', columns: [null, null, null] }).problems).toEqual([{ row: 1, message: 'Farend can’t tell which column holds the name of each device.' }]);
  });
  it('reads a sheet with no headings at all', () => {
    const bare = lines('Core switch;25;Laptop 1;0,5', 'Core switch;26;Laptop 2;3', 'Core switch;27;Laptop 3;7');
    const lost = sheetLayout(bare);
    expect(lost.top).toBe(0);
    expect(lost.headings.map((h) => [h.letter, h.heading, h.example])).toEqual([['A', '', 'Core switch'], ['B', '', '25'], ['C', '', 'Laptop 1'], ['D', '', '0,5']]);
    const { site: done, plan } = load(site, bare, { columns: ['from.device', 'from.port', 'to.device', 'length'] });
    expect(plan).toMatchObject({ problems: [], summary: '3 cables and 3 new devices' });
    expect(done.cables.slice(-3).map((c) => c.meters)).toEqual([0.5, 3, 7]);
    // A row with a fault is still called by its own number.
    expect(planCsv(site, `${bare}\nCore switch;999;Laptop 4;1`, { columns: ['from.device', 'from.port', 'to.device', 'length'] }).problems[0].row).toBe(4);
  });
  it('takes the first row for something real when somebody says that it isn’t headings', () => {
    const text = lines('Core switch,Laptop 1', 'Office switch,Laptop 2');
    expect(sheetLayout(text).top).toBe(1);
    expect(load(empty, text, { about: 'devices', headings: false, columns: ['device.name', null] }).site.devices.map((d) => d.name)).toEqual(['Core switch', 'Office switch']);
    expect(sheetLayout(lines('Name,IP', 'Till 9,10.20.0.5'), { headings: false }).top).toBe(0);
  });
});

describe('columns that somebody has said something about, and the ones that are left', () => {
  it('knows which end a plain “Port” is about as soon as somebody has said what is beside it', () => {
    const heads = 'Von,Port,Nach,Port';
    expect(readAs(heads, ['from.device'])).toEqual(['from.device', 'from.port', null, 'to.port']);
    expect(readAs(heads, ['from.device', undefined, 'to.device'])).toEqual(['from.device', 'from.port', 'to.device', 'to.port']);
    // Either way round, and whichever was said first.
    expect(readAs(heads, ['to.device', undefined, 'from.device'])).toEqual(['to.device', 'to.port', 'from.device', 'from.port']);
    const { site: done, plan } = load(empty, lines(heads, 'Core switch,5,Office switch,3'), { columns: ['from.device', undefined, 'to.device'] });
    expect(plan.problems).toEqual([]);
    expect(wired(done)).toEqual(['Core switch port 5 to Office switch port 3']);
  });
  it('gives a thing to the column somebody said, and to no other', () => {
    expect(readAs('From device,From port,To device,To port,Spare', [undefined, undefined, undefined, undefined, 'from.port'])).toEqual(['from.device', null, 'to.device', 'to.port', 'from.port']);
    expect(readAs('Switch,Port,Device,Label', [undefined, 'label'])).toEqual(['from.device', 'label', 'to.device', null]);
    // A heading that says which end it is about goes along with its device.
    expect(readAs('From device,From port,To device,To port', ['to.device', undefined, 'from.device'])).toEqual(['to.device', 'to.port', 'from.device', 'from.port']);
  });
  it('leaves a column out when somebody says that it isn’t used', () => {
    expect(readAs('Switch,Port,Port,Device', [undefined, null])).toEqual(['from.device', null, 'from.port', 'to.device']);
    expect(readAs('Switch,Port,Client,Device', [undefined, undefined, null])).toEqual(['from.device', 'from.port', null, 'to.device']);
    expect(readAs('Name,IP,MAC', [undefined, null])).toEqual(['device.name', null, 'device.mac']);
    // The sheet is still about the same things.
    expect(sheetLayout('Name,Serial\nTill 9,S-1', { columns: [null, null] }).about).toBe('devices');
  });
  it('reads a patch schedule around a panel that somebody pointed out', () => {
    expect(readAs('Switch,Port,Feld,Jack,Device,Room', [undefined, undefined, 'via.device'])).toEqual(['from.device', 'from.port', 'via.device', 'via.port', 'to.device', 'to.place']);
    expect(readAs('Feld,Panel port,Raum,Switch,Port', ['via.device', undefined, 'to.place'])).toEqual(['via.device', 'via.port', 'to.place', 'from.device', 'from.port']);
    // And nothing else is the panel then.
    expect(readAs('Switch,Port,Patch panel,Port', [undefined, undefined, 'to.device'])).toEqual(['from.device', 'from.port', 'to.device', 'to.port']);
  });
  it('picks another name for each device when somebody says what the first one is', () => {
    const rows = ['Till 9,TX-200,10.20.0.5', 'Kiosk,TX-210,10.20.0.6'];
    expect(readAs('Label,Name,IP', [undefined, 'device.model'], ...rows)).toEqual(['device.name', 'device.model', 'device.ip']);
    expect(readAs('Gerät,Device,IP', ['device.name'], 'Till 9,Till,10.20.0.5', 'Upstairs,Printer,10.20.0.6')).toEqual(['device.name', 'device.kind', 'device.ip']);
    // A unit is a place in a rack once there is a rack.
    expect(readAs('Name,Schrank,Unit', [undefined, 'device.rack'], 'Core switch,Main,22', 'Office switch,Main,19')).toEqual(['device.name', 'device.rack', 'device.u']);
  });
  it('reads places and notes from left to right, whoever said so', () => {
    const text = lines('Switch,Port,Raum,Device,Desk', 'Core switch,25,Taproom,Till 9,Front bar');
    expect(sheetLayout(text, { columns: [undefined, undefined, 'to.place'] }).headings.map((h) => h.as)).toEqual(['from.device', 'from.port', 'to.place', 'to.device', 'to.place']);
    expect(named(load(empty, text, { columns: [undefined, undefined, 'to.place'] }).site, 'Till 9').place).toMatchObject({ spot: 'Taproom, Front bar' });
  });
  it('still sees the addresses in a sheet without headings', () => {
    const text = lines('Till 9,10.20.0.5,00:00:5e:00:53:05', 'Kiosk,10.20.0.6,00:00:5e:00:53:06');
    const { site: done, plan } = load(empty, text, { about: 'devices', headings: false, columns: ['device.name'] });
    expect(plan.problems).toEqual([]);
    expect(done.devices.map((d) => [d.name, d.ip, d.mac])).toEqual([['Till 9', '10.20.0.5', '00:00:5e:00:53:05'], ['Kiosk', '10.20.0.6', '00:00:5e:00:53:06']]);
    expect(sheetLayout(text, { about: 'devices', headings: false, columns: ['device.name', 'device.notes'] }).headings.map((h) => h.as)).toEqual(['device.name', 'device.notes', 'device.mac']);
  });
  it('takes a column beyond the headings', () => {
    expect(sheetLayout(lines('Switch,Port', 'Core switch,25,Till 9'), { columns: [undefined, undefined, 'to.device'] }).headings.map((h) => h.as)).toEqual(['from.device', 'from.port', 'to.device']);
  });
});

describe('the only port in a sheet', () => {
  it.each([
    ['Port,User,Switch', 'to.port | from.device | to.device'], ['Port,Connected to,Switch', 'from.port | to.device | from.device'], ['Outlet,Device,PDU', 'to.port | from.device | to.device'],
    ['Device,Port,Switch', 'from.device | to.port | to.device'], ['Port,Switch,Device', 'from.port | from.device | to.device'], ['Port,Name,Room,Switch', 'to.port | from.device | from.place | to.device'],
    ['Panel,Port,Device', 'from.device | from.port | to.device'], ['Hostname,Port,Patch panel', 'from.device | to.port | to.device'],
  ])('is on the switch, the panel or the power strip: %s', (heads, as) => expect(readAs(heads).join(' | ')).toBe(as));
  it.each([
    // With a port for each of the two, they go by where they are.
    ['Port,Device,Port,Switch', 'from.port | from.device | to.port | to.device'], ['Device,Port,Switch,Port', 'from.device | from.port | to.device | to.port'],
    // Two switches, or none.
    ['Switch,Port,Panel', 'from.device | from.port | to.device'], ['Device,Port,Far end', 'from.device | from.port | to.device'],
    // A power supply is never the power strip's.
    ['Device,PSU,PDU', 'from.device | from.port | to.device'], ['UPS,Device,Inlet', 'from.device | to.device | to.port'],
    // And a heading that names a switch isn't about a power strip.
    ['PDU,Device,Switch port', 'from.device | to.device | to.port'],
  ])('otherwise goes by where it is: %s', (heads, as) => expect(readAs(heads).join(' | ')).toBe(as));
  it('on the panel between two others says just as well that the sheet is about cables', () => {
    expect(readAs('Device,Model,Serial,Port,Patch panel,Connected to')).toEqual(['from.device', null, null, 'via.port', 'via.device', 'to.device']);
  });
  it('makes the cable it is about', () => {
    const { site: done, plan } = load(site, lines('Port,User,Switch', '25,Reception PC,Core switch'));
    expect(plan.problems).toEqual([]);
    expect(wired(done).filter((w) => /Reception PC/.test(w))).toEqual([expect.stringMatching(/^Reception PC.* to Core switch port 25$/)]);
  });
});

describe('a sheet as rows of cells', () => {
  it('keeps the row numbers people see, whatever rows are left out', () => {
    const grid = { rows: [{ n: 3, cells: ['Switch', 'Port', 'Device'] }, { n: 7, cells: ['Core switch', '25', 'Laptop 1'] }, { n: 900, cells: ['Core switch', '99', 'Laptop 2'] }], open: 0, cut: 0 };
    const plan = planCsv(site, grid);
    expect(plan.summary).toBe('1 cable and 1 new device');
    expect(plan.problems).toEqual([{ row: 900, message: 'Core switch does not have a port called 99.' }]);
    const layout = sheetLayout(grid);
    expect(layout.top).toBe(3);
    expect(layout.row(7)).toEqual(['Core switch', '25', 'Laptop 1']);
    expect(layout.row(8)).toEqual([]);
  });
  it('gives the first few rows for a look at them, without the headings and the empty ones', () => {
    const { first, top } = sheetLayout(lines('Cables in the brewery', '', 'From device,From port,To device', 'Core switch,25,Laptop 1', ',,', 'Core switch,\'-26,"Laptop', '2"', 'Core switch,27,Laptop 3', 'Core switch,28,Laptop 4'));
    expect(top).toBe(3);
    // Without the apostrophe that keeps a spreadsheet from taking words for a sum, and on one line.
    expect(first).toEqual([{ n: 4, cells: ['Core switch', '25', 'Laptop 1'] }, { n: 6, cells: ['Core switch', '-26', 'Laptop 2'] }, { n: 7, cells: ['Core switch', '27', 'Laptop 3'] }]);
    expect(sheetLayout('Core switch,25,Laptop 1', { headings: false }).first).toEqual([{ n: 1, cells: ['Core switch', '25', 'Laptop 1'] }]);
    expect(sheetLayout('').first).toEqual([]);
  });
  it('is found in text whatever separates the cells', () => {
    for (const separator of [',', ';', '\t']) expect(gridOf(['Switch', 'Port', 'Device'].join(separator)).rows).toEqual([{ n: 1, cells: ['Switch', 'Port', 'Device'] }]);
    expect(gridOf('\ufeffsep=|\r\na|b\r\n').rows).toEqual([{ n: 1, cells: ['a', 'b'] }]);
  });
  it('stops at fifty thousand rows and says so', () => {
    const text = `Name\n${'Till 1\n'.repeat(50_010)}`;
    expect(planCsv(site, text).problems.at(-1)).toEqual({ row: 50_001, message: 'This is as far as Farend reads. Put the rows from here on in a sheet of their own.' });
  });
  it('is not held up by one enormous cell, or by thousands of columns', () => {
    const start = performance.now();
    for (const huge of ['a'.repeat(2_000_000), '1 '.repeat(500_000), '-'.repeat(1_000_000), '1,'.repeat(500_000), '1-'.repeat(300_000), '(('.repeat(300_000), ' '.repeat(1_000_000), 'port '.repeat(200_000)]) {
      for (const text of [`${huge},Port,Device\nCore switch,25,x`, `Switch,Port,Device\nCore switch,25,"${huge}"\nCore switch,"${huge}",x`, `Name,Model,Location,IP,Notes\n"${huge}","${huge}","${huge}","${huge}","${huge}"`]) load(site, text);
    }
    expect(performance.now() - start).toBeLessThan(15_000);
  });
});

describe('what a spreadsheet leaves behind', () => {
  it('fills in the marks for “the same as above”', () => {
    const { site: done, plan } = load(site, lines('Switch,Port,Device,Room,Type', 'Core switch,25,Laptop 1,Office,Cat 6A', '"""",26,Laptop 2,"""",ditto', '〃,27,Laptop 3,as above,'));
    expect(plan.problems).toEqual([]);
    expect(done.cables.slice(-3).map((c) => c.kind)).toEqual(['cat6a', 'cat6a', 'unknown']);
    expect(wired(done).filter((w) => w.includes('Laptop'))).toEqual(['Core switch port 25 to Laptop 1', 'Core switch port 26 to Laptop 2', 'Core switch port 27 to Laptop 3']);
    expect(['Laptop 1', 'Laptop 2', 'Laptop 3'].map((n) => named(done, n).place)).toEqual(Array(3).fill({ type: 'room', roomId: 'room-office', spot: '' }));
  });
  it('says what to do about a port that Excel turned into a date', () => {
    const { plan } = load(site, lines('Switch,Port,Device', 'New switch,1/1,Laptop 1', 'New switch,2-Jan,Laptop 2', 'New switch,Jan-48,Laptop 3'));
    expect(plan.problems.map((p) => p.message)).toEqual(['2-Jan', 'Jan-48'].map((d) => `Excel has turned this port into a date, ${d}. Type an apostrophe in front of it there, such as '1/2.`));
    expect(plan.summary).toBe('1 cable and 2 new devices');
  });
  it('keeps words about a status that Farend has no place for', () => {
    const { site: done } = load(site, lines('Switch,Port,Device,Status', 'Core switch,25,Laptop 1,Planned', 'Core switch,26,Laptop 2,Connected', 'Core switch,27,Laptop 3,verified'));
    expect(done.cables.slice(-3).map((c) => [c.status, c.notes])).toEqual([['to-confirm', 'Status: Planned.'], ['to-confirm', ''], ['confirmed', '']]);
  });
  it('sees through what Excel did to the numbers in a sheet of cables', () => {
    const [a, b] = site.cables;
    const odd: Site = applyOps(site, [
      { op: 'cable.update', id: a.id, patch: { label: '0012', notes: '1e5', status: 'flagged', flag: '1-2' } }, { op: 'cable.update', id: b.id, patch: { label: '1234567890123456' } },
      { op: 'port.update', deviceId: 'core', portId: 'lan-1', patch: { vlan: '0010' } },
    ]).site;
    const saved = cablesToCsv(odd);
    const opened = saved.replace(',0012,', ',12,').replace(',1e5,', ',1.00E+05,').replace(',1-2,', ',2-Jan,').replace(',1234567890123456,', ',1.23457E+15,').replace(',0010,', ',10,');
    expect(opened.length).not.toBe(saved.length);
    expect(planCsv(odd, opened)).toMatchObject({ ops: [], problems: [] });
  });
});

describe('as much as a site can hold', () => {
  it('stops at twenty thousand cables', () => {
    const many: Site = { ...site, cables: Array.from({ length: 19_999 }, (_, i) => ({ ...site.cables[0], id: `c${i}`, a: { type: 'place', text: `x${i}` }, b: { type: 'place', text: `y${i}` } })) };
    const plan = planCsv(many, lines('Switch,Port,Device', 'Core switch,25,Laptop 1', 'Core switch,26,Laptop 2', 'Core switch,27,Laptop 3'));
    expect(plan.summary).toBe('1 cable and 1 new device');
    expect(plan.problems).toEqual([{ row: 3, message: 'A site can hold 20,000 cables at most, so this row and everything after it was left out.' }]);
  });
  it('stops at five thousand devices', () => {
    const many: Site = { ...site, devices: [...site.devices, ...Array.from({ length: 4999 - site.devices.length }, (_, i) => ({ ...site.devices[0], id: `x${i}`, name: `Box ${i}`, place: { type: 'room' as const, roomId: null, spot: '' } }))] };
    const plan = planCsv(many, lines('Switch,Port,Device', 'Core switch,25,Laptop 1', 'Core switch,26,Laptop 2'));
    expect(plan.summary).toBe('1 cable and 1 new device');
    expect(plan.problems).toEqual([{ row: 3, message: 'A site can hold 5,000 devices at most, so this row and everything after it was left out.' }]);
  });
});
