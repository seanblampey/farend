import { describe, expect, it } from 'vitest';
import { mentions, namesIn } from '../../web/views/lists/history.ts';
import { Activity, type Site } from '../schema.ts';
import { DEMO_PEOPLE, demoHistory, demoPast } from './history.ts';
import { demoSite } from './site.ts';

const NOW = '2026-12-23T08:30:00.000Z';
const byId = <T extends { id: string }>(list: T[]): T[] => [...list].sort((a, b) => a.id.localeCompare(b.id));
/** Without what every change stamps on it, and in one order whichever came first. */
const plain = ({ updatedAt: _, version: _v, ...s }: Site) => ({ ...s, rooms: byId(s.rooms), racks: byId(s.racks), devices: byId(s.devices), cables: byId(s.cables) });

describe('the history of the sample site', () => {
  const { site, history } = demoPast(NOW);

  it('adds up to the site that is on the screen', () => {
    expect(plain(site)).toEqual(plain(demoSite()));
  });
  it('runs from the newest back to the start, and ends before today', () => {
    expect(history.map((a) => Activity.parse(a))).toEqual(history);
    expect(history.map((a) => a.id)).toEqual(history.map((_, i) => history.length - i));
    expect([...history].sort((a, b) => b.at.localeCompare(a.at))).toEqual(history);
    expect(history.at(-1)?.text).toBe('Started this site');
    for (const now of [NOW, '2027-03-01T16:00:00.000Z', '2027-10-04T15:59:00.000Z']) {
      const newest = new Date(demoHistory(now)[0].at);
      expect(newest.toDateString()).not.toBe(new Date(now).toDateString());
      expect(newest.getTime()).toBeLessThan(Date.parse(now));
    }
  });
  it('is by a few people, about things that are still there', () => {
    expect(new Set(history.map((a) => a.who))).toEqual(new Set(DEMO_PEOPLE.map((p) => p.name)));
    const names = namesIn(site);
    expect(history.filter((a) => mentions(a.text, names).some((x) => typeof x !== 'string')).length).toBeGreaterThan(15);
    expect(history.map((a) => a.text)).not.toContain('Made some changes');
  });
});
