// Dell switches. Ports and sizes are from Dell's own setup and installation guides, and positions were measured on the pictures there.
import { makeTemplate } from '../make.ts';
import type { Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, twoMains, type Codes } from './parts.ts';

type Face = Pick<Template, 'groups'>;
const N1500 = 'https://dl.dell.com/manuals/all-products/esuprt_ser_stor_net/esuprt_networking/esuprt_net_fxd_prt_swtchs/networking-n1500-series_setup%20guide_en-us.pdf';
const N2200 = 'https://dl.dell.com/topicspdf/networking-n2200-on_install-guide2_en-us.pdf';
const make = (model: string, source: string, depth: number, face: Face): Template =>
  makeTemplate({ id: `dell-${model.toLowerCase()}`, maker: 'Dell', model, kind: 'switch', source, depth, ...face });

/** The console is really above the first fibre slot. It is drawn after the slots, because a face here has one height for every group. */
const n1500 = (count: 24 | 48, poe: 'none' | 'at'): Face => ({ groups: [
  jacks('lan', count, { rows: 2, block: 6, poe, x: count === 24 ? 207.6 : null }),
  slots('up', 4, { prefix: 'SFP+ ', x: count === 24 ? 383.6 : null }), consolePort({ x: count === 24 ? 444 : null }),
  mains(1, { x: poe === 'none' ? 422.6 : 343 })] });

/** As above, the management and console jacks are really over the slots. On the PoE models the second half of the jacks gives twice the power. */
const n2200 = (count: 24 | 48, poe: boolean): Face => {
  const small = count === 24;
  const half = count / 2;
  const fast = { rows: 2, block: 6, speed: 2500 };
  return { groups: [
    ...(poe
      ? [jacks('lan', half, { ...fast, poe: 'at', x: small ? 195 : null }), jacks('lan2', half, { ...fast, start: half + 1, poe: 'bt', x: small ? 284.2 : null })]
      : [jacks('lan', count, { ...fast, x: small ? 195 : null })]),
    slots('up', 4, { start: count + 1, speed: 25000, x: small ? 371 : null }),
    jack('mgmt', 'Mgmt', { role: 'management', x: small ? 430.9 : null }), consolePort({ x: small ? 445 : null }),
    slots('stack', 2, { kind: 'qsfp', rows: 2, speed: 40000, prefix: 'Stack ', face: 'rear', x: 45.2 }),
    ...twoMains(323.3, 414.5)] };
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
