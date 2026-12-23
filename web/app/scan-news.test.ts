import { expect, it } from 'vitest';
import { newsOf } from './scan-news.ts';

const ended = (ok: boolean, message: string, mine = true) => ({ ok, message, at: 0, mine });

it('says how a scan went to whoever started it and has left the page', () => {
  expect(newsOf(ended(true, 'Found 36 devices, including 2 new ones.'), 'rack')).toEqual({ text: 'The scan has finished. Found 36 devices, including 2 new ones.', isBad: false });
  expect(newsOf(ended(true, ''), 'map')).toEqual({ text: 'The scan has finished.', isBad: false });
  expect(newsOf(ended(false, 'The scan stopped because something went wrong inside Farend. Nothing from it was saved.'), 'rack')?.isBad).toBe(true);
  expect(newsOf(ended(false, 'The scan was stopped. Nothing from it was saved.'), 'rack')?.isBad).toBe(false);
});
it('keeps quiet on the network page, and about scans nobody here asked for', () => {
  expect(newsOf(ended(true, 'Found 36 devices.'), 'network')).toBeNull();
  expect(newsOf(ended(true, 'Found 36 devices.', false), 'rack')).toBeNull();
  expect(newsOf(null, 'rack')).toBeNull();
});
