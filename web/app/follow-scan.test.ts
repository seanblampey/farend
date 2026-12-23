import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLive } from '../../shared/make.ts';
import type { SiteLive } from '../../shared/schema.ts';
import { followScan, type ScanState } from './follow-scan.ts';

let state: ScanState & { live: SiteLive };
let follow: ReturnType<typeof followScan>;
const progress = (scanId = 'scan_1') => follow.hear({ type: 'scan', scanId, targets: ['10.20.0.0/24'], stages: [], found: 3, recent: [] });
const finished = (id: string): void => { state.live = { ...state.live, lastScan: { id } as unknown as SiteLive['lastScan'] }; };

beforeEach(() => {
  vi.useFakeTimers();
  state = { scan: null, scanAsked: [], scanEnded: null, live: emptyLive('site_1') };
  finished('scan_0');
  follow = followScan(() => state, (s) => { state = { ...state, ...s }; });
});
afterEach(() => { vi.useRealTimers(); });

describe('whose scan it is', () => {
  it('is mine when it was asked for here, to the end', () => {
    follow.ask(['10.20.0.0/24']);
    progress();
    expect(state).toMatchObject({ scanAsked: ['10.20.0.0/24'], scan: { found: 3 }, scanEnded: null });
    follow.hear({ type: 'scan-ended', scanId: 'scan_1', ok: true, message: 'Found 3 devices.' });
    expect(state).toMatchObject({ scanAsked: [], scan: null, scanEnded: { ok: true, message: 'Found 3 devices.', mine: true } });
  });
  it('is not mine when somebody else or a watch started it, or when mine was turned down', () => {
    progress();
    follow.hear({ type: 'scan-ended', scanId: 'scan_1', ok: true, message: '' });
    expect(state.scanEnded?.mine).toBe(false);
    follow.ask(['10.20.0.0/24']);
    follow.turnedDown();
    progress('scan_2');
    follow.hear({ type: 'scan-ended', scanId: 'scan_2', ok: true, message: '' });
    expect(state.scanEnded?.mine).toBe(false);
  });
});

describe('a connection that drops during a scan', () => {
  beforeEach(() => { follow.ask(['10.20.0.0/24']); progress(); follow.dropped(); });

  it('goes on showing it until something is known', () => {
    expect(state.scan?.found).toBe(3);
    follow.caughtUp(false);
    vi.advanceTimersByTime(60_000);
    expect(state.scan?.found).toBe(3);
  });
  it('says it finished when its results are there, even before the connection is back', () => {
    finished('scan_1');
    follow.caughtUp(false);
    expect(state).toMatchObject({ scan: null, scanAsked: [], scanEnded: { ok: true, message: '', mine: true } });
  });
  it('takes a later scan’s results as good news too', () => {
    finished('scan_9');
    follow.caughtUp(true);
    expect(state.scanEnded).toMatchObject({ ok: true, mine: true });
  });
  it('carries on when the server says it is still going', () => {
    follow.caughtUp(true);
    progress();
    vi.advanceTimersByTime(60_000);
    expect(state).toMatchObject({ scan: { id: 'scan_1' }, scanAsked: ['10.20.0.0/24'], scanEnded: null });
  });
  it('says so when it ended without a result', () => {
    follow.caughtUp(true);
    expect(state.scan).not.toBeNull(); // the server gets a moment to say it is still going
    vi.advanceTimersByTime(5000);
    expect(state).toMatchObject({ scan: null, scanEnded: { ok: false, message: 'The scan ended while the connection was down. Nothing from it was saved.', mine: true } });
  });
  it('doesn’t take somebody else’s scan for mine afterwards', () => {
    progress('scan_2');
    expect(state).toMatchObject({ scan: { id: 'scan_2' }, scanAsked: [] });
  });
  it('waits again when it drops once more before anything is known', () => {
    follow.caughtUp(true);
    follow.dropped();
    vi.advanceTimersByTime(60_000);
    expect(state.scan).not.toBeNull();
    finished('scan_1');
    follow.caughtUp(true);
    expect(state.scanEnded).toMatchObject({ ok: true, mine: true });
  });
});

it('finds out about a scan started while live updates can’t get through', () => {
  follow.dropped();
  follow.ask(['10.20.0.0/24']);
  follow.caughtUp(false);
  expect(state.scanAsked).toHaveLength(1);
  finished('scan_1');
  follow.caughtUp(false);
  expect(state).toMatchObject({ scanAsked: [], scanEnded: { ok: true, mine: true } });
});
it('has nothing to say after a drop when no scan was going', () => {
  follow.dropped();
  finished('scan_1');
  follow.caughtUp(true);
  vi.advanceTimersByTime(60_000);
  expect(state.scanEnded).toBeNull();
});
