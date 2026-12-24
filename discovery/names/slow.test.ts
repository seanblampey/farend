// Nothing else in the program runs while a pattern is at work, so with one slow pattern any device could stop the whole
// website. Here every pattern is tried on text made to waste its time, and every reader on the longest answer it can get.
import { readFileSync, readdirSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { nameInTitle } from '../fingerprint/titles.ts';
import { nextStop, titleOf } from '../fingerprint/web.ts';
import { readDescription, readUpnp } from './upnp.ts';
import { readWsd, readWsdDetails } from './wsd.ts';

const SOON = 25; // ms. A good pattern takes well under one
const LONGEST = 400; // letters. What a device says about itself is cut to this or less before most patterns see it

/** Runs a job, but not for ever. A hopeless pattern would otherwise hang the tests instead of failing them. */
function finishes(job: () => unknown, ms: number): boolean {
  Object.assign(globalThis, { job });
  try { runInThisContext('job()', { timeout: ms }); return true; } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return false;
  }
}
/** Slow three times in a row, so it isn't only the computer being busy. */
const isSlow = (job: () => unknown): boolean => [1, 2, 3].every(() => { const start = performance.now(); job(); return performance.now() - start > SOON; });

/** Every pattern in a program, once it has been read. */
const patternsIn = (part: unknown): RegExp[] => (part instanceof RegExp ? [part] : part && typeof part === 'object' ? Object.values(part).flatMap(patternsIn) : []);
const read = (file: string, text: string): RegExp[] => patternsIn(parseSync(file, text).program);

const LETTERS = [...' -._,:;/()"=@01aAx\n'];
const fill = (start: string, unit: string, end: string): string => start + unit.repeat(LONGEST / unit.length).slice(0, LONGEST - start.length - end.length) + end;

/** The words in a pattern and a few favourites, over and over, then something that spoils it. */
function* nasty(pattern: RegExp): Generator<string> {
  const words = [...new Set(pattern.source.replace(/\\\w/g, ' ').match(/[\p{L}\p{N}]+/gu))];
  const starts = ['', ...words.flatMap((w) => [w, `${w} `, `${w}-`, `${w}: `])];
  const units = [...LETTERS.flatMap((a) => LETTERS.map((b) => a + b)), ...words.flatMap((w) => [w, `${w} `, `${w}-`, ` - ${w}`, `${w}1`, `${w}, `, `${w}/`])];
  for (const end of ['', '!', '\nx']) {
    for (const start of starts) for (const letter of LETTERS) yield fill(start, letter, end);
    for (const unit of units) yield fill('', unit, end);
  }
}
/** Text that takes this pattern too long, or ''. */
function weakness(pattern: RegExp): string {
  let text = '';
  finishes(() => { for (text of nasty(pattern)) if (isSlow(() => text.search(pattern))) return; text = ''; }, 1000);
  return text;
}

describe('patterns that a device could use to hold everything up', () => {
  it('are noticed', () => {
    const [bad, good] = read('x.ts', String.raw`const [bad, good] = [/^(\w+ ?)*$/, /^\w+( \w+)*$/];`);
    expect([weakness(bad) !== '', weakness(good)]).toEqual([true, '']);
  });
  it.each(['discovery', 'discovery/names', 'discovery/net', 'discovery/fingerprint', 'discovery/snmp', 'discovery/unifi', 'shared/live', 'shared/live/suggest'])('are nowhere in %s', (folder) => {
    const dir = new URL(`../../${folder}/`, import.meta.url);
    const found = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).flatMap((file) => read(file, readFileSync(new URL(file, dir), 'utf8')).map((pattern) => ({ file, pattern })));
    expect(found).not.toEqual([]); // or it isn't looking in the right place
    expect(found.flatMap(({ file, pattern }) => { const text = weakness(pattern); return text ? [`${file}: ${pattern} takes too long on ${JSON.stringify(text.slice(0, 40))}`] : []; })).toEqual([]);
  });
});

describe('the longest answers a device can send', () => {
  const IP = '10.20.0.9';
  const door = { ip: IP, port: 80, secure: false };
  const PAGE = 256 * 1024; // once it is unpacked
  const all = (tags: string, text: string): string => tags.split(' ').map((t) => `<${t}>${text}</${t}>`).join('');
  const readers: [what: string, letters: number, read: (text: string) => unknown][] = [
    ['a UPnP description', PAGE, (t) => readDescription(IP, door, `<friendlyName>x</friendlyName>${t}`)],
    ['what a UPnP description says', PAGE / 8, (t) => readDescription(IP, door, all('roomName friendlyName manufacturer modelName modelNumber modelDescription deviceType presentationURL', t))],
    ['a Windows computer’s description', PAGE / 4, (t) => readWsdDetails(IP, all('Computer FriendlyName Manufacturer ModelName', t))],
    ['an SSDP answer', 4000, (t) => readUpnp(IP, Buffer.from(`HTTP/1.1 200 OK\r\nSERVER:${t}x\u2028x`))],
    ['a WS-Discovery answer', 4000, (t) => readWsd(IP, Buffer.from(`<ProbeMatch>${all('Types Scopes XAddrs Address', t)}</ProbeMatch>`))],
    ['the addresses in a WS-Discovery answer', 16_000, (t) => readWsd(IP, Buffer.from(`<ProbeMatch>${all('XAddrs', t)}</ProbeMatch>`))],
    ['a web page', PAGE, (t) => [titleOf(t), nextStop({ status: 200, headers: {}, body: t, certificate: [] })]],
    ['the title of a web page', PAGE, (t) => nameInTitle(titleOf(`<title>${t}`), 'Example')],
  ];
  const UNITS = [' - ', ' - Media', ' - Sonos ', ': ', ' ', '\t', '\n', '- ', '0', '1.', 'a', 'x ', '&#1;', '&amp;', '<', '<a>', '<a></a>', '<a>b</a>', '<!--', '<title', '<title ', '<meta', '<meta refresh ', ':device:', 'urn:uuid:', `http://${IP}/ `, 'onvif://www.onvif.org/name/x '];
  it.each(readers)('are read quickly: %s', (_, letters, readIt) => {
    expect(UNITS.filter((unit) => { const text = unit.repeat(letters / unit.length); return [1, 2, 3].every(() => !finishes(() => readIt(text), SOON)); })).toEqual([]);
  });
});
