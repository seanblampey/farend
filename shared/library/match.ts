// Works out which model a device is from what it says about itself.
// The rule throughout: a wrong answer is worse than none, so every word has to be accounted for before it counts.
import type { Template } from '../schema.ts';
import type { Codes } from './parts.ts';

/**
 * How each maker turns up in hardware address lists and device descriptions, and what that maker is called in this library.
 * Names of ranges count too, because only WatchGuard makes a Firebox.
 */
const MAKERS: [RegExp, string[]][] = [
  [/ubiquiti( networks)?|\bubnt\b|unifi/gi, ['Ubiquiti']],
  [/watchguard( technologies)?|firebox/gi, ['WatchGuard']],
  [/fortinet|fortigate|fortiwifi/gi, ['Fortinet']],
  [/sophos/gi, ['Sophos']],
  [/sonicwall/gi, ['SonicWall']],
  [/\bcisco( systems)?\b|meraki|catalyst/gi, ['Cisco', 'Cisco Meraki']],
  [/hewlett[ -]packard( enterprise)?|\bhpe?\b|aruba( networks)?|procurve|proliant|instant[ -]?on/gi, ['HPE', 'HPE Aruba']],
  [/netgear|prosafe/gi, ['Netgear']],
  [/tp-?link|omada|jetstream/gi, ['TP-Link']],
  [/mikrotik(ls)?|routerboard(\.com)?/gi, ['MikroTik']],
  [/\bdell( emc)?\b|powerswitch|poweredge/gi, ['Dell']],
  [/\bd-?link\b/gi, ['D-Link']],
  [/juniper( networks)?/gi, ['Juniper']],
  [/ruckus( wireless)?|commscope|brocade/gi, ['Ruckus']],
  [/synology|diskstation|rackstation/gi, ['Synology']],
  [/qnap/gi, ['QNAP']],
  [/\bapc\b|american power conversion|schneider electric|smart-?ups/gi, ['APC']],
  [/\beaton\b/gi, ['Eaton']],
  [/cyber ?power( systems)?/gi, ['CyberPower']],
  [/hikvision/gi, ['Hikvision']],
  [/dahua/gi, ['Dahua']],
  [/yealink/gi, ['Yealink']],
  [/\bnbn( ?co)?\b/gi, ['nbn']],
];

/** Words that turn up in descriptions but do not tell one model from another. */
const IDLE = new Set(('switch switches router gateway firewall appliance security access point ap wireless wi-fi wifi managed unmanaged smart web '
  + 'gigabit gbe fast ethernet networking network networks system series model hardware inc inc. ltd ltd. corp corp. corporation co co. company '
  + 'technologies technology international linux software os routeros swos stacking stackable layer l2 l2+ l3 cloud desktop rackmount tower nas the').split(' '));
const isIdle = (word: string): boolean => IDLE.has(word.toLowerCase())
  || /^\d+-?ports?$/i.test(word) // 24-port
  || /^([a-z]{1,2}\.|v)?\d+(\.\d+)+/i.test(word) // firmware such as 6.6.61, v7.2.5 or WC.16.10.0012
  || /^(v|ver|rev)\.?\d+$/i.test(word); // hardware version such as V4

/** The same model sold in another country, or as a refurbished unit. */
const SOLD_AS = /[-\s#/](us|eu|au|uk|br|ar|jp|cn|in|tw|na|r|u|ea)$/i;
/** A later hardware version of the same model, such as GS724Tv4. */
const REVISION = /(?<=[a-z0-9])v\d+$/i;

/** Capitals with no spaces or dashes. A plus sign is spelt out, because a U6+ is not a U6. */
const squash = (s: string): string => s.toUpperCase().replace(/\+/g, 'PLUS').replace(/[^A-Z0-9]/g, '');

function readMaker(text: string): { makers: string[]; rest: string } {
  const makers: string[] = [];
  let rest = text;
  for (const [name, who] of MAKERS) {
    const without = rest.replace(name, ' ');
    if (without !== rest) { makers.push(...who); rest = without; }
  }
  return { makers, rest: rest.replace(/\s+/g, ' ').trim() };
}

type Entry = { template: Template; /** Too short to trust on its own, like the T40 in 'Firebox T40'. */ needsMaker: boolean };

/** Builds the search once, for a set of models and the other names they go by. */
export function finder(templates: Template[], codes: Codes): (maker: string, model: string) => Template | null {
  const exact = new Map<string, Entry[]>(); // punctuation kept: an AC LR reports U7LR, and U7-LR is a different model
  const loose = new Map<string, Entry[]>();
  const add = (map: Map<string, Entry[]>, key: string, entry: Entry) => { map.set(key, [...(map.get(key) ?? []), entry]); };
  for (const template of templates) for (const name of [template.model, ...(codes[template.id] ?? [])]) {
    const { makers, rest } = readMaker(name);
    const entry = { template, needsMaker: makers.length > 0 };
    add(exact, rest.toUpperCase(), entry);
    add(loose, squash(rest), entry);
  }

  const only = (entries: Entry[] | undefined, makers: string[]): Template | null => {
    const fits = new Set((entries ?? []).filter((e) => (makers.length ? makers.includes(e.template.maker) : !e.needsMaker)).map((e) => e.template));
    return fits.size === 1 ? [...fits][0] : null;
  };
  const named = (name: string, makers: string[]): Template | null => {
    if (!squash(name)) return null;
    const hit = only(exact.get(name.toUpperCase()), makers) ?? only(loose.get(squash(name)), makers);
    if (hit) return hit;
    const shorter = name.replace(SOLD_AS, '').replace(REVISION, '');
    return shorter !== name ? named(shorter, makers) : null;
  };
  /** Two names for one model next to each other, as in 'J9773A 2530-24G-PoEP'. Both have to mean the same thing. */
  const twice = (words: string[], makers: string[]): Template | null => {
    for (let i = 1; i < words.length; i++) {
      const hit = named(words.slice(0, i).join(' '), makers);
      if (hit && hit === named(words.slice(i).join(' '), makers)) return hit;
    }
    return null;
  };

  const read = (text: string, makers: string[]): Template | null => {
    const words = text.split(' ').filter(Boolean);
    const telling = words.filter((w) => !isIdle(w));
    const found = named(text, makers) ?? named(telling.join(' '), makers) ?? twice(telling, makers);
    if (found) return found;
    // 'CBS350-24P-4G 24-Port PoE Switch' says PoE twice. It may only be ignored when the model really has it.
    const rest = telling.filter((w) => !/^poe\+?$/i.test(w));
    const hit = rest.length < telling.length ? named(rest.join(' '), makers) ?? twice(rest, makers) : null;
    return hit?.groups.some((g) => g.poe !== 'none') ? hit : null;
  };

  return (maker, model) => {
    const said = readMaker(model);
    const makers = said.makers.length ? said.makers : readMaker(maker).makers;
    // Descriptions run on: 'USW-24-PoE, 6.6.61, Linux 3.6.5'. Read each piece, and only believe them if they agree.
    const hits = new Set(model.split(/[,;()|]/).map((piece) => read(readMaker(piece).rest, makers)).filter((t) => t !== null));
    return hits.size === 1 ? [...hits][0] : null;
  };
}
