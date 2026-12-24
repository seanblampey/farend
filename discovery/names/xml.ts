// Just enough XML to read what devices send. It walks forward once and never builds a tree, so nothing a device sends
// can make it slow, deep or endless. No outside files, no entities beyond the five in the standard and numbered ones.

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{1,8}));/gi, (all, hex?: string, number?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all;
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

export type Leaf = {
  /** Without its prefix: 'wsd:Types' is 'Types'. */
  tag: string;
  text: string;
  /** Tags around it, outermost first. */
  inside: string[];
};

const MOST_LEAVES = 2000;
const DEEPEST = 32;
const ENOUGH = 64 * 1024; // a page that was sent packed can be far longer, but what matters comes first

/** Every piece of text with the tag it sits in, in the order it appears. */
export function leaves(page: string): Leaf[] {
  const xml = page.slice(0, ENOUGH);
  const out: Leaf[] = [];
  const open: string[] = [];
  let text = '';
  let at = 0;
  while (at < xml.length && out.length < MOST_LEAVES) {
    const start = xml.indexOf('<', at);
    if (start < 0) break;
    text += unescape(xml.slice(at, start));
    if (xml.startsWith('<![CDATA[', start)) {
      const end = xml.indexOf(']]>', start);
      if (end < 0) break;
      text += xml.slice(start + 9, end);
      at = end + 3;
      continue;
    }
    const comment = xml.startsWith('<!--', start);
    const end = xml.indexOf(comment ? '-->' : '>', start + 1);
    if (end < 0) break;
    at = end + (comment ? 3 : 1);
    const inner = xml.slice(start + 1, end);
    if (comment || inner[0] === '?' || inner[0] === '!') continue;
    if (inner[0] === '/') {
      const tag = open.pop();
      if (tag && text.trim()) out.push({ tag, text: text.trim(), inside: [...open] });
    } else if (!inner.endsWith('/')) {
      if (open.length >= DEEPEST) break;
      open.push(/^(?:[\w.-]{1,60}:)?([\w.-]{1,60})/.exec(inner)?.[1] ?? '');
    }
    text = '';
  }
  return out;
}

/** The first text in a tag with this name, or ''. Cut short, because a device can put a whole page of text in one tag. */
export const first = (list: Leaf[], tag: string, longest = 300): string => (list.find((l) => l.tag === tag)?.text ?? '').slice(0, longest);
