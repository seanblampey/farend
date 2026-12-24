// Camera recorders from Hikvision and Dahua. Sockets, sizes and positions are all from the drawings in each model's own data sheet.
// They only bolt into a rack with ears that are fitted separately, so they are drawn as they come, standing on their feet.
// Left out: screen, sound and alarm sockets, and eSATA.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, plugPack, rearSerial, rearUsb, usb, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Extra = Partial<PortGroup>;

/** Each camera gets its power and its network from one of these. They sit in pairs. */
const cameras = (count: number, x: number, y: number, extra: Extra = {}): PortGroup =>
  jacks('cam', count, { rows: 2, block: 2, poe: 'at', speed: 100, face: 'rear', x, y, ...extra });
/** The way out to everything else. */
const lan = (x: number, y: number, extra: Extra = {}): PortGroup => jack('lan', 'LAN', { role: 'uplink', face: 'rear', x, y, ...extra });
const twoLans = (x: number, y: number): PortGroup => jacks('lan', 2, { rows: 2, labels: ['LAN 2', 'LAN 1'], face: 'rear', x, y });
const power = (x: number, y: number): PortGroup => mains(1, { x, y });
const brick = (x: number, y: number): PortGroup => plugPack({ x, y });

const recorder = (maker: string, model: string, source: string, [width, height, depth]: Size, groups: PortGroup[]): Template => makeTemplate({
  id: `${maker}-${model}`.toLowerCase().replaceAll('/', '-'), maker, model, kind: 'recorder', form: 'desktop', width, height, depth, source, groups });

/* ---------------------------------------------------------------- Hikvision, which numbers along the top row first */

const hik = (model: string, sheet: string, size: Size, groups: PortGroup[]): Template =>
  recorder('Hikvision', model, `https://assets.hikvision.com/prd/${sheet}`, size, groups);
/** These are really evenly spaced, about 16.4 mm apart. Drawn in pairs, each one is within 2 mm of its real place. */
const across = (count: number, x: number, y: number): PortGroup => cameras(count, x, y, { order: 'across' });
/** The ones with two drive bays are all about 385 mm wide with everything in the same place. */
const FRONT = frontUsb(341, 19.1);
const FRONT_LOW = frontUsb(350.7, 28.4);
const LAN_AT = [163.3, 26.6] as const;
const TWO_LANS = twoLans(163.2, 14.2);
const USB_AND_BRICK = [rearUsb(1, 258, { y: 33.1 }), brick(276, 29.4)];
const USB_AND_MAINS = [rearUsb(1, 258, { y: 32.8 }), power(297, 16.2)];

const HIKVISION: Template[] = [
  hik('DS-7604NI-K1', 'public/all/doc/m000025332/Datasheet-of-DS-7604NI-K1-NVRD_V4.71.200_20221031.pdf', [320, 48, 240],
    [frontUsb(270, 19.8), lan(104.2, 26.5, { role: 'lan', speed: 100 }), rearUsb(1, 199.5, { y: 31.5 }), brick(217.5, 27.7)]),
  hik('DS-7604NI-K1/4P', 'public/all/doc/m000019898/Datasheet-of-DS-7604NI-K1_4P-NVRD_V4.71.200_20221031.pdf', [320, 48, 240],
    [frontUsb(270, 19.8), across(4, 71.1, 12), lan(108.3, 25.5, { speed: 100 }), rearUsb(1, 203.3, { y: 31.6 }), brick(221.3, 27.7)]),
  hik('DS-7608NI-I2', 'normal/all/doc/m000000563/DS-7608NI-I2_Datasheet_20260113.pdf', [385, 52, 315], [FRONT, lan(...LAN_AT, { role: 'lan' }), ...USB_AND_BRICK]),
  hik('DS-7608NI-I2/8P', 'normal/all/doc/m000000564/DS-7608NI-I2_8P_Datasheet_20260113.pdf', [385, 52, 315], [FRONT, across(8, 94.1, 13.1), lan(...LAN_AT), ...USB_AND_MAINS]),
  hik('DS-7616NI-I2', 'public/all/doc/m000000573/DS-7616NI-I2C_Datasheet_20250121.pdf', [384, 52, 317], [FRONT, lan(...LAN_AT, { role: 'lan' }), ...USB_AND_BRICK]),
  hik('DS-7616NI-I2/16P', 'public/all/doc/m000000574/DS-7616NI-I2_16PC_Datasheet_20250121.pdf', [384, 52, 317], [FRONT, across(16, 27.2, 13.1), lan(...LAN_AT), ...USB_AND_MAINS]),
  hik('DS-7616NI-M2', 'normal/all/doc/m000060965/DS-7616NI-M2_Datasheet_20260817.pdf', [385, 52, 315], [FRONT, TWO_LANS, ...USB_AND_BRICK]),
  hik('DS-7608NXI-I2/8P/S', 'normal/all/doc/sm000060186/DS-7608NXI-I2_8P_S_Datasheet_20251201.pdf', [385, 52, 317], [FRONT_LOW, across(8, 93.3, 13), lan(...LAN_AT), ...USB_AND_MAINS]),
  // Its table says 100 to 240 V, but the drawing has the round 12 V socket of a separate power brick.
  hik('DS-7616NXI-I2/S', 'normal/all/doc/sm000060188/DS-7616NXI-I2_S_Datasheet_20260203.pdf', [385, 52, 317], [FRONT_LOW, TWO_LANS, ...USB_AND_BRICK]),
  hik('DS-7616NXI-I2/16P/S', 'public/all/doc/sm000060200/DS-7616NXI-I2_16P_SE_Datasheet_20250114.pdf', [384, 52, 317], [FRONT_LOW, across(16, 27.2, 13), lan(...LAN_AT), ...USB_AND_MAINS]),
  hik('DS-7732NXI-I4/16P/VPro', 'normal/all/doc/m000156574/DS-7732NXI-I4_16P_VPro_Datasheet_20260810.pdf', [440, 72, 391],
    [usb(2, { id: 'front', prefix: 'Front USB ', rows: 2, x: 407, y: 37.8 }), across(16, 18.7, 33.9), lan(155.1, 38.8), rearUsb(1, 155, { y: 53.1 }), rearSerial('RS-232', 223.6, 29.4), power(319.6, 23.3)]),
];

/* ---------------------------------------------------------------- Dahua, which numbers down each pair and marks the network jack with a symbol instead of a name */

const dahua = (model: string, sheet: string, size: Size, groups: PortGroup[]): Template =>
  recorder('Dahua', model, `https://material.dahuasecurity.com/uploads/cpq/${sheet}`, size, groups);
const SHEETS = 'prm-os-srv-res/smart/datasheetzipfiles';
/** Sheets for the 4KS2 models leave out how fast the camera sockets are. */
const UNKNOWN = { speed: null };
/** The ones 260 mm wide, with four or eight camera sockets and a network jack that is mostly 100 Mb/s. */
const small = (count: 4 | 8, front: PortGroup, extra: Extra = {}, speed = 100): PortGroup[] => [
  front, cameras(count, count === 4 ? 91.8 : 59.5, 12.9, extra), lan(125.4, 25.5, { speed }), rearUsb(1, 214.3, { y: 31.5 }), brick(count === 4 ? 77.5 : 45.5, 26.4)];
const SMALL_4KS2 = frontUsb(230.3, 33);
const SMALL_EI = frontUsb(222, 28.2);
/** The ones 375 mm wide. */
const WIDE_4KS2 = frontUsb(345.4, 34.8);
const WIDE_EI = frontUsb(337, 32.2);
const INLET = power(14.7, 15.8);
/** The far end of the ones with 16 camera sockets. */
const SIXTEEN_REST = [rearUsb(1, 294.7, { y: 30.3 }), lan(317.4, 24.3), rearSerial('RS232', 313.4, 7.5)];

const DAHUA: Template[] = [
  ...['NVR4104HS-P-4KS2', 'NVR4108HS-P-4KS2'].map((model) => // the second records eight cameras and still powers four
    dahua(model, 'DHI-NVR4104-4108HS-P-4KS2_datasheet_20210303.pdf', [260, 47.6, 232.5], small(4, SMALL_4KS2, UNKNOWN))),
  // The tables for the next two say 50.3 mm high and their drawings say 47.6.
  dahua('NVR4104HS-P-4KS2/L', `${SHEETS}/NVR4104HS-P-4KS2_L_datasheet_20220315.pdf`, [260, 50.3, 232.3], small(4, SMALL_4KS2, UNKNOWN)),
  dahua('NVR4108HS-8P-4KS2/L', `${SHEETS}/NVR4108HS-8P-4KS2_L_datasheet_20220315.pdf`, [260, 50.3, 232.5], small(8, SMALL_4KS2, UNKNOWN)),
  dahua('NVR4104HS-P-EI', `${SHEETS}/NVR4104HS-P-EI_S0_datasheet_20240531.pdf`, [260, 47.6, 232.7], small(4, SMALL_EI)),
  dahua('NVR4108HS-8P-EI', `${SHEETS}/NVR4108HS-8P-EI_S0_datasheet_20230214.pdf`, [260, 47.6, 232.7], small(8, SMALL_EI, {}, 1000)),
  dahua('NVR4208-8P-4KS2', 'DHI-NVR4208-8P-4KS2_datasheet_20210303.pdf', [375, 53, 327.4],
    [WIDE_4KS2, INLET, cameras(8, 131.5, 11.7, UNKNOWN), lan(197.9, 23.8), rearUsb(1, 247, { y: 30.1 })]),
  dahua('NVR4208-8P-EI', `${SHEETS}/NVR4208-8P-EI_S0_datasheet_20230214.pdf`, [375, 53, 329.3],
    [WIDE_EI, INLET, cameras(8, 130.5, 11.7), lan(196.6, 24), rearUsb(1, 285.5, { y: 30.1 })]),
  dahua('NVR4216-16P-4KS2/L', `${SHEETS}/NVR4216-16P-4KS2_L_datasheet_20220315.pdf`, [375, 53.8, 327.4],
    [WIDE_4KS2, INLET, cameras(16, 101.1, 11.8, UNKNOWN), ...SIXTEEN_REST]),
  dahua('NVR4216-16P-EI', `${SHEETS}/NVR4216-16P-EI_S0_datasheet_20230214.pdf`, [375, 53, 329.3],
    [WIDE_EI, INLET, cameras(16, 101.1, 11.8), ...SIXTEEN_REST]),
  dahua('NVR5216-16P-EI', `${SHEETS}/NVR5216-16P-EI_S0_datasheet_20240326.pdf`, [375, 53, 329.3],
    [WIDE_EI, INLET, cameras(16, 109.7, 11.8, { block: 4 }), ...SIXTEEN_REST]),
  dahua('NVR5432-16P-EI', `${SHEETS}/NVR5432-16P-EI_S0_datasheet_20230217.pdf`, [440, 70, 415.1],
    [frontUsb(402, 46.5), power(26, 34.2), cameras(16, 137.7, 16.2), lan(260.3, 47.5), rearUsb(2, 342.7, { y: 53.2, block: 1 }), rearSerial('RS232', 387, 8.7)]),
];

export const RECORDERS: Template[] = [...HIKVISION, ...DAHUA];

/** Dahua's labels and data sheets put DHI in front of the name. */
export const RECORDER_CODES: Codes = Object.fromEntries(DAHUA.map((t) => [t.id, [`DHI-${t.model}`]]));
