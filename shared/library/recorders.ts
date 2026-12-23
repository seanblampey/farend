// Camera recorders from Hikvision and Dahua. Sockets, sizes and positions are all from the drawings in each model's own data sheet.
// They only bolt into a rack with ears that are fitted separately, so they are drawn as they come, standing on their feet.
// Left out: screen, sound, alarm and serial sockets, eSATA, and the round plug of the ones with a separate power brick.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, rearUsb, usb, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Extra = Partial<PortGroup>;

/** Each camera gets its power and its network from one of these. */
const cameras = (count: number, x: number, extra: Extra = {}): PortGroup => jacks('cam', count, { rows: 2, poe: 'at', speed: 100, face: 'rear', x, ...extra });
/** The way out to everything else. */
const lan = (x: number, extra: Extra = {}): PortGroup => jack('lan', 'LAN', { role: 'uplink', face: 'rear', x, ...extra });
const twoLans = (x: number): PortGroup => jacks('lan', 2, { rows: 2, labels: ['LAN 2', 'LAN 1'], face: 'rear', x });

const recorder = (maker: string, model: string, source: string, [width, height, depth]: Size, groups: PortGroup[]): Template => makeTemplate({
  id: `${maker}-${model}`.toLowerCase().replaceAll('/', '-'), maker, model, kind: 'recorder', form: 'desktop', width, height, depth, source, groups });

/* ---------------------------------------------------------------- Hikvision, which numbers along the top row first */

const hik = (model: string, sheet: string, size: Size, groups: PortGroup[]): Template =>
  recorder('Hikvision', model, `https://assets.hikvision.com/prd/${sheet}`, size, groups);
const across = (count: number, x: number): PortGroup => cameras(count, x, { order: 'across' });
/** Two bays, 385 mm wide, everything in the same place on all of them. */
const TWO_BAY_REST = [rearUsb(1, 258), mains(1, { x: 297 })];

const HIKVISION: Template[] = [
  hik('DS-7604NI-K1', 'public/all/doc/m000025332/Datasheet-of-DS-7604NI-K1-NVRD_V4.71.200_20221031.pdf', [320, 48, 240],
    [frontUsb(270), lan(104, { role: 'lan', speed: 100 }), rearUsb(1, 199)]),
  hik('DS-7604NI-K1/4P', 'public/all/doc/m000019898/Datasheet-of-DS-7604NI-K1_4P-NVRD_V4.71.200_20221031.pdf', [320, 48, 240],
    [frontUsb(270), across(4, 71), lan(108.3, { speed: 100 }), rearUsb(1, 203)]),
  hik('DS-7608NI-I2', 'normal/all/doc/m000000563/DS-7608NI-I2_Datasheet_20260113.pdf', [385, 52, 315], [frontUsb(341.5), lan(163, { role: 'lan' }), rearUsb(1, 258)]),
  hik('DS-7608NI-I2/8P', 'normal/all/doc/m000000564/DS-7608NI-I2_8P_Datasheet_20260113.pdf', [385, 52, 315], [frontUsb(341.5), across(8, 96), lan(163.7), ...TWO_BAY_REST]),
  hik('DS-7616NI-I2', 'public/all/doc/m000000573/DS-7616NI-I2C_Datasheet_20250121.pdf', [384, 52, 317], [frontUsb(341.5), lan(163, { role: 'lan' }), rearUsb(1, 258)]),
  hik('DS-7616NI-I2/16P', 'public/all/doc/m000000574/DS-7616NI-I2_16PC_Datasheet_20250121.pdf', [384, 52, 317], [frontUsb(341.5), across(16, 34.5), lan(163), ...TWO_BAY_REST]),
  hik('DS-7616NI-M2', 'normal/all/doc/m000060965/DS-7616NI-M2_Datasheet_20260817.pdf', [385, 52, 315], [frontUsb(342), twoLans(163), rearUsb(1, 258)]),
  hik('DS-7608NXI-I2/8P/S', 'normal/all/doc/sm000060186/DS-7608NXI-I2_8P_S_Datasheet_20251201.pdf', [385, 52, 317], [frontUsb(350.7), across(8, 95.4), lan(163), ...TWO_BAY_REST]),
  hik('DS-7616NXI-I2/S', 'normal/all/doc/sm000060188/DS-7616NXI-I2_S_Datasheet_20260203.pdf', [385, 52, 317], [frontUsb(350.7), twoLans(163), rearUsb(1, 258)]),
  hik('DS-7616NXI-I2/16P/S', 'public/all/doc/sm000060200/DS-7616NXI-I2_16P_SE_Datasheet_20250114.pdf', [384, 52, 317], [frontUsb(350.7), across(16, 34.5), lan(163), ...TWO_BAY_REST]),
  // USB is really under the network jack.
  hik('DS-7732NXI-I4/16P/VPro', 'normal/all/doc/m000156574/DS-7732NXI-I4_16P_VPro_Datasheet_20260810.pdf', [440, 72, 391],
    [usb(2, { id: 'front', prefix: 'Front USB ', rows: 2, x: 407 }), across(16, 25.5), lan(154.6), rearUsb(1, 169), mains(1, { x: 319.3 })]),
];

/* ---------------------------------------------------------------- Dahua, which numbers down each pair */

const dahua = (model: string, sheet: string, size: Size, groups: PortGroup[]): Template =>
  recorder('Dahua', model, `https://material.dahuasecurity.com/uploads/cpq/${sheet}`, size, groups);
const SHEETS = 'prm-os-srv-res/smart/datasheetzipfiles';
/** Sheets for the 4KS2 models leave out how fast the camera sockets are. */
const UNKNOWN = { speed: null };
const HALF = { speed: 100 };
const PAIRS = { block: 2 };
const small = (count: 4 | 8, extra: Extra = {}): PortGroup => cameras(count, count === 4 ? 91.8 : 59.4, { ...PAIRS, ...extra });

const DAHUA: Template[] = [
  ...['NVR4104HS-P-4KS2', 'NVR4108HS-P-4KS2'].map((model) => // the second records eight cameras and still powers four
    dahua(model, 'DHI-NVR4104-4108HS-P-4KS2_datasheet_20210303.pdf', [260, 47.6, 232.5], [frontUsb(230.4), small(4, UNKNOWN), lan(125.4, HALF), rearUsb(1, 214.3)])),
  dahua('NVR4104HS-P-4KS2/L', `${SHEETS}/NVR4104HS-P-4KS2_L_datasheet_20220315.pdf`, [260, 50.3, 232.3], [frontUsb(230.4), small(4, UNKNOWN), lan(125.4, HALF), rearUsb(1, 214.3)]),
  dahua('NVR4108HS-8P-4KS2/L', `${SHEETS}/NVR4108HS-8P-4KS2_L_datasheet_20220315.pdf`, [260, 50.3, 232.5], [frontUsb(230.4), small(8, UNKNOWN), lan(125.4, HALF), rearUsb(1, 214.3)]),
  dahua('NVR4104HS-P-EI', `${SHEETS}/NVR4104HS-P-EI_S0_datasheet_20240531.pdf`, [260, 47.6, 232.7], [frontUsb(222.1), small(4), lan(125.4, HALF), rearUsb(1, 214.3)]),
  dahua('NVR4108HS-8P-EI', `${SHEETS}/NVR4108HS-8P-EI_S0_datasheet_20230214.pdf`, [260, 47.6, 232.7], [frontUsb(222.1), small(8), lan(125.4), rearUsb(1, 214.3)]),
  dahua('NVR4208-8P-4KS2', 'DHI-NVR4208-8P-4KS2_datasheet_20210303.pdf', [375, 53, 327.4],
    [frontUsb(345.3), mains(1, { x: 14.3 }), cameras(8, 131.2, { ...PAIRS, ...UNKNOWN }), lan(197.5), rearUsb(1, 246.9)]),
  dahua('NVR4208-8P-EI', `${SHEETS}/NVR4208-8P-EI_S0_datasheet_20230214.pdf`, [375, 53, 329.3],
    [frontUsb(337.2), mains(1, { x: 14.3 }), cameras(8, 130.5, PAIRS), lan(196.7), rearUsb(1, 285.6)]),
  dahua('NVR4216-16P-4KS2/L', `${SHEETS}/NVR4216-16P-4KS2_L_datasheet_20220315.pdf`, [375, 53.8, 327.4],
    [frontUsb(345.3), mains(1, { x: 14.3 }), cameras(16, 101, { ...PAIRS, ...UNKNOWN }), rearUsb(1, 294.7), lan(317.3)]),
  dahua('NVR4216-16P-EI', `${SHEETS}/NVR4216-16P-EI_S0_datasheet_20230214.pdf`, [375, 53, 329.3],
    [frontUsb(337.2), mains(1, { x: 14.3 }), cameras(16, 101, PAIRS), rearUsb(1, 294.7), lan(317.3)]),
  dahua('NVR5216-16P-EI', `${SHEETS}/NVR5216-16P-EI_S0_datasheet_20240326.pdf`, [375, 53, 329.3],
    [frontUsb(337.2), mains(1, { x: 14.3 }), cameras(16, 109.6, { block: 4 }), rearUsb(1, 294.7), lan(317.3)]),
  dahua('NVR5432-16P-EI', `${SHEETS}/NVR5432-16P-EI_S0_datasheet_20230217.pdf`, [440, 70, 415.1],
    [frontUsb(401.9), mains(1, { x: 25.9 }), cameras(16, 137.7, PAIRS), lan(265), rearUsb(2, 344.8)]),
];

export const RECORDERS: Template[] = [...HIKVISION, ...DAHUA];

/** Dahua's labels and data sheets put DHI in front of the name. */
export const RECORDER_CODES: Codes = Object.fromEntries(DAHUA.map((t) => [t.id, [`DHI-${t.model}`]]));
