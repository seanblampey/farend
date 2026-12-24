import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { cord, device, siteOf } from '../../../../shared/live/test-kit.ts';
import type { DeviceKind } from '../../../../shared/schema.ts';
import { readsAsCount, shortNames } from './codes.ts';
import { labelsFor } from './text.ts';

const named = (...devices: [string, DeviceKind][]): string[] => [...shortNames(siteOf(devices.map(([name, kind], i) => device(`d${i}`, kind, { name })))).values()];
/** Each one alone in its site, so none has to step aside for another. */
const alone = (list: [name: string, kind: DeviceKind, short: string][]) => { for (const [name, kind, short] of list) expect(named([name, kind]), name).toEqual([short]); };

describe('short names', () => {
  test('are what people write', () => alone([
    ['Core switch', 'switch', 'CORE'], ['Office switch', 'switch', 'OFFICE'], ['Patch panel A', 'patch-panel', 'PP-A'], ['Panel B', 'patch-panel', 'PP-B'], ['PP3', 'patch-panel', 'PP3'],
    ['Firewall', 'firewall', 'FIREWALL'], ['Till 2', 'till', 'TILL 2'], ['Taproom access point 2', 'access-point', 'TAPROOM AP 2'], ['Accounts computer', 'computer', 'ACCOUNTS PC'],
    ['Front desk', 'computer', 'FRONT DESK'], ['sw-core-01', 'switch', 'SW-CORE-01'], ['Sam’s computer', 'computer', 'SAM PC'], ['O’Brien’s laptop', 'laptop', 'OBRIEN LAPTOP'], ['Mum & Dad’s TV', 'tv', 'MUM & DAD TV'],
  ]));
  test('keep a number with the word it belongs to', () => alone([
    ['Switch 1 hall', 'switch', 'SW 1 HALL'], ['Core switch 2', 'switch', 'CORE SW 2'], ['Level 2 switch', 'switch', 'LEVEL 2'], ['Switch #3', 'switch', 'SWITCH 3'],
    ['AP 3 upstairs', 'access-point', 'AP 3 UPSTAIRS'], ['Camera 2 front door', 'camera', 'CAM 2 FRONT DOOR'], ['Desk 2 computer', 'computer', 'DESK 2 PC'],
    ['Patch panel 2', 'patch-panel', 'PP-2'], ['Patch panel 2 upstairs', 'patch-panel', 'PP-2 UPSTAIRS'], ['Comms room panel 1', 'patch-panel', 'COMMS ROOM PP-1'], ['Rack 1 patch panel 2', 'patch-panel', 'RACK 1 PP-2'], ['Upstairs patch panel', 'patch-panel', 'PP-UPSTAIRS'],
  ]));
  test('leave out what is said on the side, when the rest says enough', () => alone([
    ['Camera 2 (front door)', 'camera', 'CAMERA 2'], ['Till 3 (Priya)', 'till', 'TILL 3'], ['Office switch, second floor', 'switch', 'OFFICE'], ['Core switch in the comms cupboard', 'switch', 'CORE'],
    ['Taproom access point [above the bar]', 'access-point', 'TAPROOM AP'], ['Cold store thermometer (warehouse)', 'sensor', 'COLD THERMOMETER'], ['Canning line controller, building 2', 'controller', 'CANNING CTRL'], ['Patch panel A - front of house', 'patch-panel', 'PP-A'],
    // Only the side tells which one these are.
    ['Till (Priya)', 'till', 'TILL PRIYA'], ['Printer – office', 'printer', 'PRINTER OFFICE'], ['Switch - garage', 'switch', 'SW GARAGE'], ['Fridge (staff room)', 'other', 'FRIDGE STAFF'], ['(old) printer', 'printer', 'OLD PRINTER'],
  ]));
  test('keep the words somebody chose, as far as they fit', () => alone([
    ['Battery backup', 'ups', 'BATTERY BACKUP'], ['Power strip', 'pdu', 'POWER STRIP'], ['Access point', 'access-point', 'ACCESS POINT'], ['Taproom Wi-Fi', 'access-point', 'TAPROOM WI-FI'], ['Point Cook AP', 'access-point', 'POINT COOK AP'],
    ['Dock door reader', 'door', 'DOCK DOOR READER'], ['Backup storage', 'storage', 'BACKUP STORAGE'], ['Main firewall', 'firewall', 'MAIN FIREWALL'], ['24-port PoE switch', 'switch', '24-PORT SW'],
  ]));
  test('never sound like something else', () => alone([['Camera switch', 'switch', 'CAMERA SW'], ['Server switch', 'switch', 'SERVER SW'], ['PoE switch', 'switch', 'POE SWITCH'], ['8 port switch', 'switch', '8 PORT SW']]));
  test('squeeze a long one down to what tells it apart', () => alone([
    ['Packaging battery backup', 'ups', 'PACKAGING UPS'], ['Packing bench power strip', 'pdu', 'PACKING STRIP'], ['Head office firewall', 'firewall', 'HEAD OFFICE FW'], ['Canning line controller', 'controller', 'CANNING CTRL'],
    ['Cold store thermometer', 'sensor', 'COLD THERMOMETER'], ['Packaging line label printer', 'printer', 'LABEL PRINTER'],
    ['Loading dock north camera 12', 'camera', 'LOADING CAM 12'], ['Camera 12 loading dock north', 'camera', 'CAM 12 LOADING'], ['Loading dock bay 4 camera', 'camera', 'BAY 4 CAM'],
    ['access-switch-floor2-east', 'switch', 'ACCESS SW FLOOR2'], ['raspberrypi-livingroom.home.example', 'other', 'LIVINGROOM'],
  ]));
  test('keep the address of something nobody has named', () => alone([
    ['Camera at 10.20.0.41', 'camera', 'CAM 10.20.0.41'], ['Battery backup at 10.20.0.30', 'ups', 'UPS 10.20.0.30'], ['Yealink T46U at 10.20.0.81', 'phone', 'T46U 10.20.0.81'],
    ['S7-1200 station at 10.20.0.251', 'controller', '10.20.0.251'], ['Unknown 00:00:5e:00:53:01', 'other', 'UNKNOWN 00:53:01'],
  ]));
  test('are never the same twice, and earlier equipment keeps its name', () => {
    expect(named(['Office switch', 'switch'], ['Office switch', 'switch'], ['Office switch', 'switch'])).toEqual(['OFFICE', 'OFFICE SW', 'OFFICE SWITCH']);
    expect(named(['Upstairs bathroom access point', 'access-point'], ['Upstairs hallway access point', 'access-point'])).toEqual(['UPSTAIRS AP', 'HALLWAY AP']);
    expect(named(['Nest thermostat hallway', 'sensor'], ['Nest thermostat bedroom', 'sensor'])).toEqual(['NEST HALLWAY', 'NEST BEDROOM']);
    expect(named(['access-switch-floor2-east', 'switch'], ['access-switch-floor2-west', 'switch'])).toEqual(['ACCESS SW FLOOR2', 'SW FLOOR2 WEST']);
    expect(named(['Core switch', 'switch'], ['Core', 'router'], ['Core', 'other'])).toEqual(['CORE', 'CORE ROUTER', 'CORE (2)']);
    expect(named(['Till 3 (Priya)', 'till'], ['Till 3 (Sam)', 'till'])).toEqual(['TILL 3', 'TILL 3 SAM']);
  });
  test('are all different and short enough, whatever people type', () => {
    const odd = ['A very long name for some equipment', 'Extraordinarilylongnameforathing', '🍺🍺🍺🍺🍺🍺🍺🍺🍺🍺', 'a🍺🍺🍺🍺🍺🍺🍺🍺🍺🍺', '---', '()', '(', '、', '打印机', 'ß'.repeat(20), 'Building 4 level 2 desk 17', '1 2 3 4 5 6 7 8 9 10 11 12', '10.20.0.7', 'switch', 'Switch 1.1', 'PATCH PANEL', 'PP', ' x '];
    for (const kind of ['other', 'switch', 'patch-panel', 'ups', 'camera'] as const) {
      const all = named(...[...odd, ...odd, ...odd].map((name): [string, DeviceKind] => [name, kind]));
      expect(new Set(all).size, kind).toBe(odd.length * 3);
      for (const x of all) { expect(x.length, x).toBeLessThanOrEqual(16); expect(x.isWellFormed(), x).toBe(true); expect(x, x).toMatch(/^\S(.*\S)?$/); }
    }
    const demo = demoSite();
    expect(new Set(shortNames(demo).values()).size).toBe(demo.devices.length);
  });
});

describe('a port on a label', () => {
  const ends = (name: string, kind: 'switch' | 'patch-panel') => {
    const it = device('it', kind, { name });
    const site = siteOf([it, device('pc', 'computer', { name: 'Accounts' })], { cables: [cord(kind === 'switch' ? 'it/lan-5' : 'it/p-5', 'pc/lan-1')] });
    return labelsFor(site, site.cables, 'ends', false)[0].big;
  };
  test('is a bare number, the way people say it', () => { expect(ends('Core switch', 'switch')).toBe('CORE 5'); expect(ends('Patch panel A', 'patch-panel')).toBe('PP-A 5'); expect(ends('Upstairs patch panel', 'patch-panel')).toBe('PP-UPSTAIRS 5'); });
  test('unless that would name another one of them', () => {
    expect(ends('Switch', 'switch')).toBe('SWITCH P5');
    expect(ends('Switch 1', 'switch')).toBe('SWITCH 1 P5');
    expect(ends('Camera switch', 'switch')).toBe('CAMERA SW P5');
    expect(ends('Desk switch', 'switch')).toBe('DESK P5');
    expect(ends('Patch panel', 'patch-panel')).toBe('PP P5');
    expect(ends('Patch panel 2', 'patch-panel')).toBe('PP-2 P5');
  });
  test('is told apart by the last word only', () => {
    for (const yes of ['SW', 'CORE-SW', 'PP', 'DESK', 'LEVEL 2', 'FLOOR', 'CAMERAS', 'PP-COMMS ROOM', 'FLOOR2']) expect(readsAsCount(yes), yes).toBe(true);
    for (const no of ['CORE', 'PP-A', 'OFFICE', 'DESKTOP', 'LEVEL 2 EAST', 'SW HALL', 'TOPSW', 'STEPP']) expect(readsAsCount(no), no).toBe(false);
  });
});
