// A small, strict reader for the XML inside a workbook. It knows no entities but the five plain ones, so there is nothing a file can make it repeat.
import { damaged } from './trouble.ts';

export type Tag = {
  /** Without its prefix, so that 'x:row' is 'row'. */
  name: string;
  /** An attribute without its prefix, or ''. When two are the same without it, the second goes by its whole name. */
  get: (name: string) => string;
};
export type Handler = {
  open: (tag: Tag) => void;
  close: (name: string) => void;
  text: (s: string) => void;
  /** Once this is true, the rest isn't worth reading. */
  done?: () => boolean;
};

const DEEPEST = 200;
const PLAIN: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export function unescape(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(?:(lt|gt|amp|quot|apos)|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (whole: string, word?: string, dec?: string, hex?: string) => {
    if (word) return PLAIN[word] ?? whole;
    const code = dec ? Number(dec) : Number.parseInt(hex ?? '', 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  });
}
const local = (name: string): string => name.slice(name.indexOf(':') + 1);

/** Goes through the attributes once from left to right, so that no file can make it look at the same place again and again. */
function attributesOf(raw: string): Map<string, string> {
  const out = new Map<string, string>();
  for (let at = 0; ;) {
    const equals = raw.indexOf('=', at);
    if (equals < 0) { if (raw.slice(at).trim()) throw damaged(); return out; }
    const name = raw.slice(at, equals).trim();
    let from = equals + 1;
    while (raw.charCodeAt(from) <= 32) from++;
    const end = raw[from] === '"' || raw[from] === "'" ? raw.indexOf(raw[from], from + 1) : -1;
    if (end < 0 || !name || /\s/.test(name)) throw damaged();
    if (!name.startsWith('xmlns')) out.set(out.has(local(name)) ? name : local(name), unescape(raw.slice(from + 1, end)));
    at = end + 1;
  }
}

const [GREATER, QUOTE, APOSTROPHE, SLASH, BANG, QUERY] = [62, 34, 39, 47, 33, 63];
export function readXml(xml: string, handle: Handler): void {
  const inside: string[] = [];
  let at = 0;
  for (;;) {
    const start = xml.indexOf('<', at);
    if (start < 0) break;
    if (start > at) handle.text(unescape(xml.slice(at, start)));
    const first = xml.charCodeAt(start + 1);
    if (first === BANG || first === QUERY) {
      const [open, close] = first === QUERY ? ['<?', '?>'] : xml.startsWith('<!--', start) ? ['<!--', '-->'] : ['<![CDATA[', ']]>'];
      // A DOCTYPE can bring its own entities, and no spreadsheet program writes one.
      const end = xml.startsWith(open, start) ? xml.indexOf(close, start + open.length) : -1;
      if (end < 0) throw damaged();
      if (open === '<![CDATA[') handle.text(xml.slice(start + open.length, end));
      at = end + close.length;
      continue;
    }
    // A '>' inside quotes is part of what is quoted.
    let end = start + 1;
    for (let quote = 0; ; end++) {
      const c = xml.charCodeAt(end);
      if (Number.isNaN(c)) throw damaged();
      if (quote) { if (c === quote) quote = 0; } else if (c === QUOTE || c === APOSTROPHE) quote = c; else if (c === GREATER) break;
    }
    at = end + 1;
    if (first === SLASH) {
      const name = xml.slice(start + 2, end).trim();
      if (inside.pop() !== name) throw damaged();
      handle.close(local(name));
      if (handle.done?.()) return;
      continue;
    }
    const isShut = xml.charCodeAt(end - 1) === SLASH;
    const raw = xml.slice(start + 1, isShut ? end - 1 : end);
    const space = raw.search(/\s/);
    const name = space < 0 ? raw : raw.slice(0, space);
    if (!name) throw damaged();
    let known: Map<string, string> | null = null;
    handle.open({ name: local(name), get: (key) => (space < 0 ? '' : (known ??= attributesOf(raw.slice(space))).get(key) ?? '') });
    if (isShut) handle.close(local(name));
    else if (inside.push(name) > DEEPEST) throw damaged();
  }
  if (inside.length) throw damaged();
}

/** The text of a file, which is UTF-8 unless it says otherwise. */
export function textOf(bytes: Uint8Array): string {
  const [a, b] = bytes;
  const wide = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : '';
  if (wide) return new TextDecoder(wide).decode(bytes);
  const [, named = 'utf-8'] = /^[^<]*<\?xml[^>]*\bencoding\s*=\s*["']([\w-]+)["']/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 200))) ?? [];
  try { return new TextDecoder(named).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}
