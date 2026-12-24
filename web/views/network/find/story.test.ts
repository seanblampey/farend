import { describe, expect, it } from 'vitest';
import { type Scene, adviseOn } from '../../../../discovery/fingerprint/advice.ts';
import { makeHost } from '../../../../discovery/hosts.ts';
import { type Advice, type Host, STAGES, type Stage } from '../../../../shared/schema.ts';
import { cutShort, doingNow, headline, newsWords, placeAdvice, tookWords, wasStopped } from './story.ts';

const took = (seconds: number): string => tookWords('2026-12-23T04:00:00.000Z', new Date(Date.parse('2026-12-23T04:00:00.000Z') + seconds * 1000).toISOString());

describe('how long a scan took', () => {
  it('is exact for short ones and round for long ones', () => {
    expect([0, 1, 38, 99, 100, 250, 5400, 9000].map(took)).toEqual(['1 second', '1 second', '38 seconds', '99 seconds', 'about 2 minutes', 'about 4 minutes', 'about 2 hours', 'about 3 hours']);
    expect(tookWords('', '')).toBe('');
  });
});

describe('what came of a scan, in a sentence', () => {
  it('leads with how many answered, then what needs doing', () => {
    expect(newsWords(41, false, 2, 0)).toBe('41 things answered. 2 aren’t in the record.');
    expect(newsWords(36, false, 1, 3)).toBe('36 things answered. 1 isn’t in the record, and 3 things need a look.');
    expect(newsWords(1, false, 0, 1)).toBe('1 thing answered. 1 thing needs a look.');
    expect(newsWords(36, false, 0, 0)).toBe('36 things answered. Nothing needs doing.');
  });
  it('does not count the computer that asked as an answer', () => {
    expect([0, 1].map((n) => newsWords(n, true, n, 0))).toEqual(['Nothing answered the scan.', 'Nothing else answered the scan.']);
  });
});

describe('what a running scan is doing', () => {
  const doing = (...states: Stage['state'][]): string => doingNow(STAGES.map((id, i) => ({ id, state: states[i] ?? 'waiting', progress: 0, note: '' })));
  it('is getting ready only before the first step', () => {
    expect([doing(), doingNow([])]).toEqual(['Getting ready', 'Getting ready']);
    expect(doing('running')).toBe('Finding which network this is');
  });
  it('stays with the last step until the next one starts', () => {
    expect([doing('done'), doing('done', 'running'), doing('done', 'done')]).toEqual(['Finding which network this is', 'Calling every address', 'Calling every address']);
    expect(doing('done', 'done', 'done', 'done', 'skipped', 'done', 'skipped')).toBe('Asking the switches'); // nobody did the ones left out
    expect(doing(...STAGES.map(() => 'done' as const))).toBe('Working out what each one is'); // the results are on their way
  });
  it('goes by the first when it does several things at once', () => { expect(doing('done', 'done', 'done', 'running', 'running')).toBe('Asking each one its name'); });
});

describe('scans that ended early', () => {
  it('says the main thing first', () => {
    expect(headline('The scan was stopped. Nothing from it was saved.')).toEqual({ title: 'The scan was stopped', text: 'Nothing from it was saved.' });
    expect(headline('Nothing answered.')).toEqual({ title: 'Nothing answered', text: '' });
    expect(headline('10.20.0.0/24 could not be reached. Check the cable. Then try again.')).toEqual({ title: '10.20.0.0/24 could not be reached', text: 'Check the cable. Then try again.' });
  });
  it('knows a person stopping it from something going wrong', () => {
    expect(wasStopped('The scan was stopped. Nothing from it was saved.')).toBe(true);
    expect(wasStopped('The scan stopped because something went wrong inside Farend. Nothing from it was saved.')).toBe(false);
  });
  it('marks the step it was on and leaves the rest as they were', () => {
    const stages: Stage[] = [
      { id: 'network', state: 'done', progress: 1, note: 'Wired' }, { id: 'sweep', state: 'running', progress: 0.5, note: '12 answered' }, { id: 'addresses', state: 'waiting', progress: 0, note: '' },
    ];
    expect(cutShort(stages, false).map((s) => [s.state, s.note])).toEqual([['done', 'Wired'], ['failed', ''], ['waiting', '']]);
    expect(cutShort(stages, true).map((s) => [s.state, s.note])).toEqual([['done', 'Wired'], ['skipped', 'Stopped here'], ['waiting', '']]);
  });
});

describe('where advice goes', () => {
  const HERE = { cidr: '10.20.0.0/24', ip: '10.20.0.14', gateway: '10.20.0.1', tunnel: false };
  const things = (n: number, more: Partial<Host>): Host[] => Array.from({ length: n }, (_, i) => makeHost({ mac: `00:00:5e:00:53:${(16 + i).toString(16)}`, ips: [`10.20.0.${20 + i}`], ...more }, '2026-12-23T04:00:00.000Z'));
  const said = (s: Partial<Scene>): Advice[] => adviseOn({
    platform: 'linux', inside: '', addresses: ['10.20.0.14'], networks: [HERE], targets: ['10.20.0.0/24'], loopback: false, big: false,
    asked: { near: 253, far: 0, tunnel: 0 }, pingMissing: false, standIns: [], turnedAway: 0, hosts: things(8, {}), own: new Set(), asking: 1, problems: [], ...s,
  });
  const spots = (s: Partial<Scene>, hasList = true): Record<string, string[]> => Object.fromEntries(Object.entries(placeAdvice(said(s), hasList)).map(([k, v]) => [k, v.map((a) => a.id)]));

  it('sends what the scanner really says to where someone can act on it', () => {
    expect(spots({ asking: 0 })).toEqual({ scan: [], found: [], switches: ['no-switch'] });
    expect(spots({ asking: 0, hosts: things(8, { kind: 'switch' }) })).toEqual({ scan: [], found: [], switches: ['ask-the-switches'] });
    expect(spots({ asking: 0, hosts: things(8, { kind: 'access-point', maker: 'Ubiquiti' }) })).toEqual({ scan: [], found: [], switches: ['ask-unifi'] });
    expect(spots({ problems: ['The UniFi console at 10.20.0.2 did not accept that key.'] })).toEqual({ scan: [], found: [], switches: ['could-not-ask'] });
    expect(spots({ hosts: things(8, { privateMac: true }) })).toEqual({ scan: [], found: ['made-up-hardware'], switches: [] });
    expect(spots({ standIns: [{ ip: '10.20.0.1', count: 80, unused: true }, { ip: '10.20.0.9', count: 80, unused: false }] })).toEqual({ scan: [], found: ['answers-for-others-1', 'many-addresses-2'], switches: [] });
    expect(spots({ networks: [], asked: { near: 0, far: 254, tunnel: 0 }, turnedAway: 9, pingMissing: true })).toEqual({ scan: ['from-a-distance'], found: ['turned-away', 'no-ping'], switches: [] });
    expect(spots({ hosts: [] })).toEqual({ scan: ['nobody-answered'], found: [], switches: [] });
  });
  it('says everything beside the scan when there is no list to put it over, and loses nothing', () => {
    const s: Partial<Scene> = { hosts: [], turnedAway: 9 };
    expect(spots(s, false)).toEqual({ scan: ['nobody-answered', 'turned-away'], found: [], switches: [] });
    expect(placeAdvice([{ id: 'something-new', tone: 'tip', title: 'Worth knowing', text: '' }], true).scan).toHaveLength(1);
  });
});
