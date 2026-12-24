import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { followTarget, targetOf, wayBack, whatStops } from './follow.ts';
import { network, twoWays, unplugged } from './plan/made-up.ts';
import { wiringOf } from './plan/wiring.ts';

const site = demoSite();
const w = wiringOf(site);
const leadTo = (id: string): string => w.things.get(id)?.up?.lead ?? '';
const kinds = (ids: string[]): string[] => ids.map((id) => (w.things.get(id)?.device ? id : w.things.get(id)?.kind ?? '?'));

describe('the way back to the internet', () => {
  it('goes through every piece of gear on the way', () => {
    const { things, leads } = wayBack(w, { type: 'thing', id: 'cam-packaging' });
    expect(kinds(things)).toEqual(['cam-packaging', 'pack-switch', 'core', 'firewall', 'nbn', 'internet']);
    expect(leads).toHaveLength(5);
  });
  it('is the same for a lead as for what it feeds', () => expect(wayBack(w, { type: 'lead', id: leadTo('till-1') })).toEqual(wayBack(w, { type: 'thing', id: 'till-1' })));
  it('is only the lead itself for a second way in', () => {
    const spare = [...w.leads.values()].find((k) => k.role === 'spare');
    expect(kinds(wayBack(w, { type: 'lead', id: spare?.id ?? '' }).things).sort()).toEqual(['firewall', 'lte']);
  });
  it('is nothing much for something with no cables', () => expect(wayBack(w, { type: 'thing', id: 'pack-ups' })).toEqual({ things: ['pack-ups'], leads: [] }));
  it('stops at a recorder, which does not pass the internet on', () => {
    const other = wiringOf(unplugged());
    expect(wayBack(other, { type: 'thing', id: 'cam2' }).things).toEqual(['cam2', 'nvr']);
  });
});

describe('finding what is selected', () => {
  it('knows a device, a port and a cable', () => {
    expect(followTarget(site, w, { type: 'device', id: 'till-1' }).hit).toEqual({ type: 'thing', id: 'till-1' });
    const lead = w.leads.get(leadTo('till-1'));
    expect(followTarget(site, w, { type: 'port', deviceId: 'core', portId: lead?.from.portId ?? '' }).hit).toEqual({ type: 'lead', id: lead?.id });
    for (const id of lead?.cables ?? []) expect(followTarget(site, w, { type: 'cable', id }).hit).toEqual({ type: 'lead', id: lead?.id });
  });
  it('picks out every lead through a patch panel', () => {
    const { leads, hit } = followTarget(site, w, { type: 'device', id: 'panel-a' });
    expect(hit).toBeNull();
    expect(leads.length).toBeGreaterThan(5);
  });
  it('picks out what stands in a rack', () => expect(followTarget(site, w, { type: 'rack', id: site.racks[0].id }).things).toContain('core'));
  it('opens a cable for the internet and a device for anything else', () => {
    const net = [...w.things.values()].find((t) => t.kind === 'internet');
    expect(targetOf(w, { type: 'thing', id: net?.id ?? '' })?.type).toBe('cable');
    expect(targetOf(w, { type: 'thing', id: 'core' })).toEqual({ type: 'device', id: 'core' });
    expect(targetOf(w, { type: 'lead', id: leadTo('till-1') })?.type).toBe('cable');
  });
});

describe('what stops', () => {
  it('counts everything behind a switch', () => {
    const { things, leads, words } = whatStops(site, w, { type: 'thing', id: 'pack-switch' });
    expect([...things].sort()).toEqual(['ap-packaging', 'cam-packaging', 'label-printer', 'line-control']);
    expect(leads.size).toBe(5);
    expect(words).toBe('If Packaging switch stops, 4 other things lose the internet.');
  });
  it('says so when there is another way out', () => expect(whatStops(site, w, { type: 'thing', id: 'nbn' }).words).toBe('If Fibre box stops, nothing else loses the internet. There is another way out.'));
  it('says so when nothing hangs off it', () => expect(whatStops(site, w, { type: 'thing', id: 'till-1' }).words).toBe('If Till 1 stops, nothing else loses the internet.'));
  it('works for a cable', () => expect(whatStops(site, w, { type: 'lead', id: leadTo('pack-switch') }).words).toBe('If this cable comes out, 5 things lose the internet.'));
  it('counts one thing as one', () => expect(whatStops(site, w, { type: 'thing', id: 'phone-front' }).words).toBe('If Front desk phone stops, one other thing loses the internet.'));
  it('is honest about things with no recorded way out', () => {
    const unfed = { ...site, cables: site.cables.filter((c) => c.kind !== 'power') };
    expect(whatStops(unfed, wiringOf(unfed), { type: 'thing', id: 'pack-ups' }).words).toMatch(/no way to the internet recorded/);
  });
  it('counts what gets its power from it, and who loses the internet with that', () => {
    const { things, words } = whatStops(site, w, { type: 'thing', id: 'pack-ups' });
    expect(words).toBe('If Packaging battery backup stops, one other thing loses power and 4 more lose the internet.');
    expect([...things].sort()).toEqual(['ap-packaging', 'cam-packaging', 'label-printer', 'line-control', 'pack-switch']);
  });
  it('knows that one of two internet cables into the same box is not the only one', () => {
    const n = network();
    n.add('fw', 'firewall', null, 8); n.street('fw', 'Fibre'); n.street('fw', 'Second fibre'); n.join('fw', n.add('pc', 'computer'));
    const both = n.site();
    const wires = wiringOf(both);
    for (const t of [...wires.things.values()].filter((x) => x.kind === 'internet')) {
      expect(whatStops(both, wires, { type: 'thing', id: t.id }).words).toBe(`If the internet stops coming in on ${t.name}, nothing loses the internet. There is another way out.`);
      expect(whatStops(both, wires, { type: 'lead', id: t.id }).words).toBe('If this cable comes out, nothing loses the internet. There is another way out.');
    }
    expect(whatStops(both, wires, { type: 'thing', id: 'fw' }).words).toBe('If fw stops, one other thing loses the internet.');
  });
  it('works for the internet itself', () => {
    const two = twoWays();
    const wires = wiringOf(two);
    const alone = [...wires.things.values()].find((t) => t.name === 'Alarm line');
    expect(whatStops(two, wires, { type: 'thing', id: alone?.id ?? '' }).words).toBe('If the internet stops coming in on Alarm line, one thing loses the internet.');
  });
});
