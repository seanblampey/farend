// D-Link's smart switches for small offices. Ports, PoE and sizes are from D-Link's DGS-1210 (hardware version Fx) and DGS-1100V2 datasheets.
// Places were measured on the photos of both faces on its product pages. Older hardware under the same name can look different.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jacks, mains, plugPack, slots } from './parts.ts';

const make = (model: string, page: string, extra: Partial<Template>): Template => makeTemplate({
  id: `dlink-${model.toLowerCase()}`, maker: 'D-Link', model, kind: 'switch',
  source: `https://www.dlink.com/en/products/${model.toLowerCase()}-${page}-switch`, ...extra,
});
const box = (width: number, depth: number, height: number) => ({ form: 'desktop', width, depth, height }) as const;
const GIG = { speed: 1000 };
const PLAIN = 'port-gigabit-smart-managed';
const POE = 'port-gigabit-smart-managed-poe';

type Spot = [x: number, y: number];
/**
 * The last four ports are there twice, as a jack and as a slot, and only one of each pair works at a time.
 * The manual calls the slots 25F and so on. The case has a plain 25 beside them, the same as the jacks.
 */
const twice = (from: number, up: Spot, sfp: Spot, stacked: boolean): PortGroup[] => [
  jacks('up', 4, { start: from, rows: 2, role: 'uplink', x: up[0], y: up[1] }),
  slots('sfp', 4, { ...GIG, labels: [0, 1, 2, 3].map((n) => `${from + n}F`), x: sfp[0], y: sfp[1], ...(stacked && { rows: 2, block: 1 }) }),
];

export const DLINK: Template[] = [
  make('DGS-1100-05V2', `5-${PLAIN}`, { ...box(100.5, 82, 28), groups: [jacks('lan', 5, { block: 4, x: 15.6 }), plugPack({ x: 74.3, y: 10.3 })] }),
  make('DGS-1100-08V2', `8-${PLAIN}`, { ...box(145, 82, 28), groups: [jacks('lan', 8, { block: 4, x: 17.8 }), plugPack({ x: 122.4, y: 10.3 })] }),
  make('DGS-1100-08PV2', '8-port-gigabit-poe-smart-managed', { ...box(171, 97.8, 28.6), groups: [jacks('lan', 8, { block: 4, poe: 'at', x: 35.8 }), plugPack({ x: 134.3, y: 9.9 })] }),
  make('DGS-1100-16V2', `16-${PLAIN}`, { ...box(280, 180, 44), groups: [jacks('lan', 16, { rows: 2, block: 4, x: 126.9, y: 10.2 }), mains(1, { x: 225 })] }),
  make('DGS-1100-24V2', `24-${PLAIN}`, { ...box(280, 180, 44), groups: [jacks('lan', 24, { rows: 2, block: 4, x: 91.7, y: 10.3 }), mains(1, { x: 225 })] }),
  make('DGS-1100-24PV2', '24-port-gigabit-poe-smart-managed', { ...box(280, 230, 44), groups: [
    jacks('lan', 12, { rows: 2, block: 4, poe: 'at', x: 79.5, y: 10.3 }), jacks('lan2', 4, { start: 13, rows: 2, x: 168.7, y: 10.3 }), jacks('lan3', 8, { start: 17, rows: 2, x: 199.2, y: 10.3 }),
    mains(1, { x: 225 })] }),

  ...[
    make('DGS-1210-10', `10-${PLAIN}`, { ...box(280, 126, 44), groups: [
      jacks('lan', 8, { x: 113.6, y: 25.6 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 232.9, y: 27.7 }), mains(1, { x: 237.6 })] }),
    make('DGS-1210-10P', `10-${POE}`, { ...box(280, 126, 44), groups: [
      jacks('lan', 8, { poe: 'at', x: 113.6, y: 25.6 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 232.9, y: 27.7 }), plugPack({ x: 217.5, y: 24.6 })] }),
    make('DGS-1210-10MP', `10-${POE}`, { ...box(330, 180, 44), groups: [
      jacks('lan', 8, { poe: 'at', x: 166.8, y: 25.6 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 286.6, y: 27.7 }), mains(1, { x: 133.5 })] }),
    make('DGS-1210-20', `20-${PLAIN}`, { ...box(280, 180, 44), groups: [
      jacks('lan', 16, { rows: 2, block: 4, x: 49.4, y: 11.7 }), ...twice(17, [176.3, 11.7], [209.4, 27.7], false), mains(1, { x: 118.2 })] }),
    make('DGS-1210-26', `26-${PLAIN}`, { source: 'https://www.dlink.com/us/en/products/dgs-1210-26-26-port-gigabit-smart-managed-switch', depth: 140, groups: [
      jacks('lan', 24, { rows: 2, block: 4, x: 154.5, y: 11.7 }), slots('up', 2, { ...GIG, start: 25, block: 1, x: 354.9, y: 27.4 }), mains(1, { x: 413.6 })] }),
    make('DGS-1210-28', `28-${PLAIN}`, { depth: 140, groups: [
      jacks('lan', 24, { rows: 2, block: 4, x: 154.7, y: 11.7 }), ...twice(25, [347.9, 11.7], [384.2, 27.4], false), mains(1, { x: 413.7 })] }),
    ...['DGS-1210-28P', 'DGS-1210-28MP'].map((model) => make(model, `28-${POE}`, { depth: 250, groups: [
      jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 164, y: 12.4 }), ...twice(25, [352.6, 12.4], [394.7, 14.6], true), mains(1, { x: 417.1 })] })),
    // The 52-port ones fill the front from end to end, so there is no room on it for a name.
    make('DGS-1210-52', `52-${PLAIN}`, { depth: 210, groups: [
      jacks('lan', 48, { rows: 2, block: 8, x: 37.9, y: 12 }), ...twice(49, [390.4, 12], [422.6, 14.3], true), mains(1, { x: 417.8 })] }),
    make('DGS-1210-52MP', `52-${POE}`, { depth: 430, groups: [
      jacks('lan', 48, { rows: 2, block: 8, poe: 'at', x: 37.9, y: 12 }), ...twice(49, [390.4, 12], [422.6, 14.3], true), mains(1, { x: 96.6 })] }),
  ].map((t): Template => ({ ...t, finish: 'silver' })),
];
