// What the title of a device's own web page gives away: sometimes its name, sometimes its model, often neither.
import { unfold } from '../../shared/words.ts';
import { PAGES, WAY_IN } from './page-words.ts';
import { tidyMaker } from './tidy.ts';

/** Parts of a title that say nothing: sample pages, anything that is still loading, and scraps of page script. */
const NOTHING = /^((web ?)?(service|client|viewer|server|gui|ui)|home|main|start|test|it works!?|react app|(index of|untitled|default|please wait|test page|apache|nginx|iis|vite)\d*\b.*|.*(\.\.|…)|["'] ?\+.*|.*(\{\{|\$\{|<%).*)$/i;
/** After one of these the rest is about what went wrong. */
const WRONG = /^(error|redirect)/i;

/** One way of writing it: 'Übersicht', 'ÜBERSICHT' and 'ubersicht' are the same word, and so are 'ログイン' and 'ﾛｸﾞｲﾝ'. */
const plain = (text: string): string => unfold(text).replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replaceAll('ı', 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The longest first, so that 'page' doesn't get in the way of 'page de connexion'. */
const listed = (list: string): string[] => list.split(/[|\n]/).map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
const runsOn = (word: string): boolean => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word);

const wayIn = new Set(listed(WAY_IN).map(plain));
const words = listed(`${WAY_IN}|${PAGES}`).map(plain);
// Chinese, Japanese and Korean run words together, so there one can start anywhere, or stand right against a name.
const WORDS = new RegExp(`(?<!\\S)(?:${words.filter((w) => !runsOn(w)).join('|')})(?!\\S)|${words.filter(runsOn).join('|')}`, 'g');
const attached = listed(WAY_IN).filter(runsOn).join('|');
const ATTACHED = new RegExp(`^(?:${attached})|(?:${attached})$`, 'g');

const withoutWords = (text: string): string => plain(text).replace(WORDS, '');
const isNothing = (part: string): boolean => NOTHING.test(part) || !/\p{L}/u.test(withoutWords(part));

/** 'Paperless-ngx sign in' and 'Log in to Paperless-ngx' both come down to 'Paperless-ngx'. */
function withoutWayIn(part: string): string {
  const all = part.replace(ATTACHED, '').trim().split(/\s+/);
  for (let n = Math.min(4, all.length - 1); n > 0; n--) {
    if (wayIn.has(plain(all.slice(-n).join(' ')))) return all.slice(0, -n).join(' ');
    if (wayIn.has(plain(all.slice(0, n).join(' ')))) return all.slice(n).join(' ');
  }
  return all.join(' ');
}

const speakingParts = (title: string): string[] => (WRONG.test(title) ? [] : partsOf(title)).filter((p) => !isNothing(p)).map(withoutWayIn).filter((p) => !isNothing(p));
export const saysNothing = (title: string): boolean => !speakingParts(title).length;

/** What a whole range of equipment says until somebody changes it. */
const RANGE = /^(diskstation|rackstation|(air|link|tera)station.*|nas|synology.*|qnap.*|(vmware )?(esxi|vsphere|vcenter).*|luci.*|openwrt.*|dd-wrt.*|routeros.*|webfig.*|unifi( os| network.*)?|edge(os|router|switch)|omada.*|deco|vigor|unleashed|aruba instant.*|shelly( web ui)?|officeconnect.*|procurve.*|forti(gate|web|switch)|sonicwall.*|sophos.*|i?drac ?\d*|integrated dell.*|ilo ?\d*|fritz!box|speedport|cups.*|webmin.*|cockpit|remote ui|internet services|embedded web server|epsonnet.*|web image monitor|command center rx|centreware.*)$/i;
/** Software a person chose to put there. */
const INSTALLED = /^(home assistant|truenas.*|freenas.*|openmediavault.*|unraid.*|pf ?sense.*|opnsense.*|pi-?hole.*|adguard.*|plex.*|jellyfin.*|emby.*|nextcloud.*|owncloud.*|grafana.*|portainer.*|node-?red.*|octoprint.*|frigate.*|zabbix.*|librenms.*|proxmox.*|tasmota|wled)$/i;

/** Words that describe equipment without naming it. */
const DESCRIBES = /\b(ip|network|wireless|wi-?fi|smart|managed|web|colou?r|laser|series|phone|printer|mfp|camera|switch|router|gateway|access|point|modem|nas|ups|pdu|server|recorder|nvr|dvr|log ?in|log ?on|page|management|manager|configuration|config|utility|setup|status|console|interface|ui|administration|admin|control|panel|embedded|device)\b/gi;
const BETWEEN = /\s+[-–—|:·»]+\s+|\s*[|｜;»：]\s*|:\s+/;

/** The same kind of word at either end of a model number: 'Wireless Router RT-AX88U', 'P3245-LV Network Camera'. */
const EDGE = 'ip|network|wireless(?: n)?|wi-?fi|phone|printer|camera|switch|router|gateway|access|point|modem|nvr|dvr|recorder|door|controller|speaker|series';
const EDGES = new RegExp(`^(?:\\s*\\b(?:${EDGE})\\b)+|(?:\\b(?:${EDGE})\\b\\s*)+$`, 'gi');

/** 'Tower/Login' is how Unraid writes 'Tower - Login'. */
const partsOf = (title: string): string[] => title.replace(/^([\w-]+)\/Login$/i, '$1').split(BETWEEN).map((p) => p.trim()).filter(Boolean);
const inside = (text: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

/** 'Yealink T46U Phone' from a Yealink gives 'T46U'. '' unless the title plainly has a model number in it. */
export function modelInTitle(title: string, maker: string): string {
  if (!maker) return '';
  for (const part of partsOf(title)) {
    const at = inside(maker).exec(part);
    const after = at ? part.slice(at.index + maker.length) : '';
    if (!after.startsWith(' ')) continue; // 'Synology/DSM' is a program
    const rest = after.replace(/ \S+\/\d.*$/, '').replace(/\b(log ?in|log ?on|web|page|setup|config\w*|utility|manager|management|status|interface|admin\w*)\b.*$/i, '').trim().replace(EDGES, '').trim();
    if (rest.length <= 40 && /^(?=.*\d)(?=.*[a-z])[\w .+/()-]{2,}$/i.test(rest)) return rest;
  }
  return '';
}

/** Is there nothing left once the maker, in any spelling, the model and words like 'printer' and 'settings' are taken out? */
function onlyDescribes(part: string, maker: string, model: string): boolean {
  let rest = part;
  for (const known of [model, modelInTitle(part, maker), maker]) if (known) rest = rest.replace(inside(known), ' ');
  return !withoutWords(rest.replace(/\S+/g, (w) => (maker && /^\w+$/.test(w) && tidyMaker(w) === maker ? '' : w)).replace(DESCRIBES, ' ')).trim();
}

/** 'vm-1 - Proxmox Virtual Environment' gives 'vm-1'. '' when the title says what the device is and not what it is called. */
export function nameInTitle(title: string, maker = '', model = ''): string {
  const parts = speakingParts(title).filter((p) => !onlyDescribes(p, maker, model));
  const own = parts.filter((p) => !RANGE.test(p) && !INSTALLED.test(p));
  return own.length ? own.join(' - ') : parts.find((p) => INSTALLED.test(p)) ?? '';
}
