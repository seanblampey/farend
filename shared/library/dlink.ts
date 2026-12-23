// D-Link's smart switches for small offices. Ports, PoE and sizes are from D-Link's DGS-1210 (hardware version Fx) and DGS-1100V2 datasheets.
// Positions were measured on the square-on photos of its product pages. Older hardware under the same name can look different.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jacks, mains, slots } from './parts.ts';

const make = (model: string, page: string, extra: Partial<Template>): Template => makeTemplate({
  id: `dlink-${model.toLowerCase()}`, maker: 'D-Link', model, kind: 'switch',
  source: `https://www.dlink.com/en/products/${model.toLowerCase()}-${page}-switch`, ...extra,
});
const box = (width: number, depth: number, height: number) => ({ form: 'desktop', width, depth, height }) as const;
const GIG = { speed: 1000 };
const PLAIN = 'port-gigabit-smart-managed';
const POE = 'port-gigabit-smart-managed-poe';

/** The last four ports are there twice, as a jack and as a slot, and only one of each pair works at a time. D-Link calls the slots 25F and so on. */
const twice = (from: number, at: { jacks?: number; slots?: number }, stacked: boolean): PortGroup[] => [
  jacks('up', 4, { start: from, rows: 2, role: 'uplink', x: at.jacks ?? null }),
  slots('sfp', 4, { ...GIG, labels: [0, 1, 2, 3].map((n) => `${from + n}F`), x: at.slots ?? null, ...(stacked && { rows: 2, block: 1 }) }),
];

export const DLINK: Template[] = [
  make('DGS-1100-05V2', `5-${PLAIN}`, { ...box(100.5, 82, 28), groups: [jacks('lan', 5, { block: 4, x: 15.6 })] }),
  make('DGS-1100-08V2', `8-${PLAIN}`, { ...box(145, 82, 28), groups: [jacks('lan', 8, { block: 4, x: 17.8 })] }),
  make('DGS-1100-08PV2', '8-port-gigabit-poe-smart-managed', { ...box(171, 97.8, 28.6), groups: [jacks('lan', 8, { block: 4, poe: 'at', x: 35.8 })] }),
  make('DGS-1100-16V2', `16-${PLAIN}`, { ...box(280, 180, 44), groups: [jacks('lan', 16, { rows: 2, block: 4, x: 127.3 }), mains(1, { x: 225 })] }),
  make('DGS-1100-24V2', `24-${PLAIN}`, { ...box(280, 180, 44), groups: [jacks('lan', 24, { rows: 2, block: 4, x: 92.8 }), mains(1, { x: 225 })] }),
  make('DGS-1100-24PV2', '24-port-gigabit-poe-smart-managed', { ...box(280, 230, 44), groups: [
    jacks('lan', 12, { rows: 2, block: 4, poe: 'at', x: 79.5 }), jacks('lan2', 4, { start: 13, rows: 2, x: 168.7 }), jacks('lan3', 8, { start: 17, rows: 2, x: 201.5 }),
    mains(1, { x: 225 })] }),

  ...[
    make('DGS-1210-10', `10-${PLAIN}`, { ...box(280, 126, 44), groups: [
      jacks('lan', 8, { x: 113.5 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 232 }), mains(1, { x: 237.5 })] }),
    make('DGS-1210-10P', `10-${POE}`, { ...box(280, 126, 44), groups: [
      jacks('lan', 8, { poe: 'at', x: 113.5 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 232 })] }),
    make('DGS-1210-10MP', `10-${POE}`, { ...box(330, 180, 44), groups: [
      jacks('lan', 8, { poe: 'at', x: 167.3 }), slots('up', 2, { ...GIG, start: 9, block: 1, x: 287.8 }), mains(1, { x: 134 })] }),
    make('DGS-1210-20', `20-${PLAIN}`, { ...box(280, 180, 44), groups: [
      jacks('lan', 16, { rows: 2, block: 4, x: 48.8 }), ...twice(17, { jacks: 176.9, slots: 210.2 }, false), mains(1, { x: 118 })] }),
    make('DGS-1210-26', `26-${PLAIN}`, { source: 'https://www.dlink.com/us/en/products/dgs-1210-26-26-port-gigabit-smart-managed-switch', depth: 140, groups: [
      jacks('lan', 24, { rows: 2, block: 4, x: 153.8 }), slots('up', 2, { ...GIG, start: 25, block: 1, x: 357.3 }), mains(1, { x: 412 })] }),
    make('DGS-1210-28', `28-${PLAIN}`, { depth: 140, groups: [
      jacks('lan', 24, { rows: 2, block: 4, x: 155.8 }), ...twice(25, { jacks: 347.3, slots: 383 }, false), mains(1, { x: 414 })] }),
    ...['DGS-1210-28P', 'DGS-1210-28MP'].map((model) => make(model, `28-${POE}`, { depth: 250, groups: [
      jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 164 }), ...twice(25, { jacks: 352.6, slots: 395 }, true), mains(1, { x: 416 })] })),
    make('DGS-1210-52', `52-${PLAIN}`, { depth: 210, groups: [jacks('lan', 48, { rows: 2, block: 8 }), ...twice(49, {}, true), mains(1, { x: 415.5 })] }),
    make('DGS-1210-52MP', `52-${POE}`, { depth: 430, groups: [jacks('lan', 48, { rows: 2, block: 8, poe: 'at' }), ...twice(49, {}, true), mains(1, { x: 96 })] }),
  ].map((t): Template => ({ ...t, finish: 'silver' })),
];
