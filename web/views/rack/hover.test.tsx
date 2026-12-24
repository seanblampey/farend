// Draws the card beside the mouse for everything that can be pointed at in the sample racks.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { portsOf } from '../../../shared/faceplate.ts';
import { isPanel, templateOf } from '../../../shared/lookup.ts';
import { slips, words } from '../../../test/slips.ts';
import type { Pick3D } from '../../three/types.ts';
import { HoverCard } from './HoverCard.tsx';

const site = demoSite();
const live = demoLive('2026-12-23T04:00:00.000Z');
vi.mock('../../app/site.tsx', () => ({ useSite: (pick: (s: unknown) => unknown) => pick({ site, live }) }));

const draw = (pick: Pick3D, connecting = false): string => renderToStaticMarkup(<HoverCard hover={{ pick, x: 10, y: 10 }} width={800} height={600} connecting={connecting} />);
const jack = (deviceId: string, portId: string, side: 'front' | 'back' = 'front'): Pick3D => ({ type: 'port', deviceId, portId, side });
const everything: Pick3D[] = [
  ...site.devices.flatMap((d): Pick3D[] => [{ type: 'device', deviceId: d.id }, ...[...portsOf(templateOf(site, d)).keys()].flatMap((p) => (isPanel(d) ? [jack(d.id, p), jack(d.id, p, 'back')] : [jack(d.id, p)]))]),
  ...site.cables.map((c): Pick3D => ({ type: 'cable', cableId: c.id })), { type: 'space', rackId: 'rack-main', u: 5 },
];

describe('the card beside the mouse', () => {
  it('reads well for everything there is', () => {
    for (const connecting of [false, true]) expect(everything.map((p) => ({ p, wrong: slips(draw(p, connecting)) })).filter((x) => x.wrong.length)).toEqual([]);
  });
  it('says what is on the far end of a port', () => {
    expect(words(draw(jack('core', 'lan-17')))).toContain('Taproom access point');
    expect(words(draw(jack('pack-switch', 'lan-6')))).toContain('Free');
    expect(words(draw(jack('pack-switch', 'lan-6'), true))).toContain('Free, pick it to plug in here');
  });
  it('knows where the cable in the hand starts, and what it won’t go into', () => {
    const from = { deviceId: 'core', portId: 'lan-33', side: 'front' } as const;
    const over = (deviceId: string, portId: string): string => words(renderToStaticMarkup(<HoverCard hover={{ pick: jack(deviceId, portId), x: 10, y: 10 }} width={800} height={600} connecting from={from} />));
    expect(over('core', 'lan-33')).toMatch(/Your cable starts here[\s\S]*Pick it again to let go/);
    expect(over('panel-a', 'p-20')).toContain('Free, pick it to plug in here');
    expect(over('ups', 'out-6')).toMatch(/Free[\s\S]*One of those is for power and the other isn’t\./);
    expect(over('ups', 'out-6')).not.toContain('pick it to plug in');
    // A port with a cable in it says what that is, as always.
    expect(over('core', 'lan-17')).toContain('Taproom access point');
  });
  it('says that picking equipment comes closer while ports are being connected', () => {
    const at = (deviceId: string): Pick3D => ({ type: 'device', deviceId });
    expect(words(draw(at('core'), true))).toContain('Pick it to come closer to its ports');
    expect(words(draw(at('tidy-1'), true))).toContain('It has no ports');
    expect(words(draw(at('core')))).not.toContain('come closer');
  });
  it('doesn’t promise to come closer when the ports are easy to pick already', () => {
    const at = (deviceId: string): Pick3D => ({ type: 'device', deviceId, near: { portId: 'x', side: 'front' }, close: true });
    const said = words(draw(at('core'), true));
    expect(said).toContain('Pick one of its ports');
    expect(said).not.toContain('come closer');
    // Gear with a single port.
    const one = site.devices.find((d) => portsOf(templateOf(site, d)).size === 1)!;
    expect(words(draw(at(one.id), true))).toContain('Pick its port');
  });
  it('never calls a port free when a switch can see something on it, or when it was turned off', () => {
    const seen = words(draw(jack('office-switch', 'lan-7'), true));
    expect(seen).toMatch(/Office printer[\s\S]*No cable is recorded[\s\S]*Linked at 1 Gb/);
    expect(seen).not.toContain('Free');
    expect(words(draw(jack('core', 'lan-48')))).toMatch(/Turned off/);
  });
});
