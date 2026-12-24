// Dell switches. Ports and sizes are from Dell's own setup and installation guides, and positions were measured on the pictures there.
// The slots on an N2200 are numbered on from the jacks: 25 to 28 on page 11 of its guide, and 49 to 52 on page 8.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, plugPack, slots, twoMains, usb, usbConsole, type Codes } from './parts.ts';

type Face = Pick<Template, 'groups'>;
const N1500 = 'https://dl.dell.com/manuals/all-products/esuprt_ser_stor_net/esuprt_networking/esuprt_net_fxd_prt_swtchs/networking-n1500-series_setup%20guide_en-us.pdf';
const N2200 = 'https://dl.dell.com/topicspdf/networking-n2200-on_install-guide2_en-us.pdf';
const make = (model: string, source: string, depth: number, face: Face): Template =>
  makeTemplate({ id: `dell-${model.toLowerCase()}`, maker: 'Dell', model, kind: 'switch', source, depth, ...face });

/** With 24 jacks, they sit where the second half of 48 would. The console and a USB socket, which really stands upright, are above the slots. */
const n1500 = (count: 24 | 48, poe: 'none' | 'at'): Face => ({ groups: [
  jacks('lan', count, { rows: 2, block: 6, poe, x: count === 24 ? 207.5 : 29.1, y: 11.9 }),
  slots('up', 4, { prefix: 'SFP+ ', x: 385.1, y: 27.4 }), consolePort({ x: 386.9, y: 7.7 }), usb(1, { x: 445.3, y: 9.9 }),
  // A separate backup supply plugs in at the middle of the back. The PoE models take a bigger kind, and their mains inlet is further left.
  plugPack({ labels: [poe === 'none' ? 'RPS' : 'MPS'], x: 252.8, y: 26.1 }), mains(1, poe === 'none' ? { x: 427, y: 10.7 } : { x: 347, y: 8 })] });

/** The console, management and USB sockets stand above the slots, and the small USB one on the right is a second console. */
const service = (start: number): PortGroup[] => [
  slots('up', 4, { start, block: 2, speed: 25_000, x: 385.7, y: 26.4 }), jack('mgmt', 'Mgmt', { role: 'management', x: 404.3, y: 7.4 }), consolePort({ x: 388.5, y: 7.4 }),
  usb(1, { x: 419.7, y: 11.1 }), usbConsole(439.6, 5.3),
];
/** On the PoE models the second half of the jacks gives twice the power, and two sockets on the back take an external power shelf. */
const n2200 = (count: 24 | 48, poe: boolean): Face => {
  const half = count / 2;
  const fast = { rows: 2, block: 6, speed: 2500 };
  const [x, x2] = count === 24 ? [210.4, 299.6] : [32.7, 211.1];
  return { groups: [
    ...(poe
      ? [jacks('lan', half, { ...fast, poe: 'at', x }), jacks('lan2', half, { ...fast, start: half + 1, poe: 'bt', x: x2 })]
      : [jacks('lan', count, { ...fast, x })]),
    ...service(count + 1),
    slots('stack', 2, { kind: 'qsfp', rows: 2, speed: 40_000, prefix: 'Stack ', face: 'rear', x: 44.2 }),
    ...(poe ? [plugPack({ id: 'eps', count: 2, block: 1, prefix: 'EPS ', labels: [], x: 234.3 })] : []),
    ...twoMains(323.5, 415, 9)] };
};

export const DELL: Template[] = [
  make('N1524', N1500, 257, n1500(24, 'none')),
  make('N1524P', N1500, 387, n1500(24, 'at')),
  make('N1548', N1500, 257, n1500(48, 'none')),
  make('N1548P', N1500, 387, n1500(48, 'at')),
  make('N2224X-ON', N2200, 400, n2200(24, false)),
  make('N2224PX-ON', N2200, 400, n2200(24, true)),
  make('N2248X-ON', N2200, 400, n2200(48, false)),
  make('N2248PX-ON', N2200, 400, n2200(48, true)),
];

/** Switches running Dell's software leave out the -ON, which only says that other software can be installed. */
export const DELL_CODES: Codes = {
  'dell-n2224x-on': ['N2224X'],
  'dell-n2224px-on': ['N2224PX'],
  'dell-n2248x-on': ['N2248X'],
  'dell-n2248px-on': ['N2248PX'],
};
