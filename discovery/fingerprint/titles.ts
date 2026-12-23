// What the title of a device's own web page gives away: sometimes its name, sometimes its model, often neither.

/** Titles that say nothing about the device, or parts of titles that don't. */
const NOTHING = /^((web ?)?(service|client|viewer|ui|interface|server|page|management)|web|index( of.*)?|(please )?(log|sign)[ -]?(in|on)\b.*|login|home( ?page)?|main|document|untitled.*|redirect.*|loading.*|please wait.*|error.*|\d{3}\b.*|not found|forbidden|unauthori[sz]ed|object moved|opening.*|default.*|test page.*|welcome( to nginx!?)?|apache.*|it works!?|nginx.*|iis.*|status|dashboard|overview|admin(istration)?|configuration|setup|settings|react app|vite.*|app|console|[\d\s.:_-]+)$/i;
export const saysNothing = (title: string): boolean => NOTHING.test(title);

/** What a whole range of equipment says until somebody changes it. */
const RANGE = /^(diskstation|rackstation|nas|synology.*|qnap.*|(vmware )?(esxi|vsphere|vcenter).*|luci.*|openwrt.*|dd-wrt.*|routeros.*|webfig.*|unifi( os| network.*)?|edge(os|router|switch)|aruba instant on.*|officeconnect.*|procurve.*|forti(gate|web|switch)|sonicwall.*|sophos.*|i?drac ?\d*|integrated dell.*|ilo ?\d*|fritz!box|speedport|cups.*|webmin.*|cockpit|remote ui|internet services|embedded web server)$/i;
/** Software a person chose to put there. */
const INSTALLED = /^(home assistant|truenas.*|freenas.*|openmediavault.*|unraid.*|pf ?sense.*|opnsense.*|pi-?hole.*|adguard.*|plex.*|jellyfin.*|emby.*|nextcloud.*|owncloud.*|grafana.*|portainer.*|node-?red.*|octoprint.*|frigate.*|zabbix.*|librenms.*|proxmox.*)$/i;

/** Words that describe equipment without naming it. */
const DESCRIBES = /\b(ip|network|wireless|wi-?fi|smart|managed|web|colou?r|laser|series|phone|printer|mfp|camera|switch|router|gateway|access|point|modem|nas|ups|server|recorder|nvr|dvr|log ?in|log ?on|page|interface|management|manager|configuration|config|utility|setup|status|console|administration|admin|control|panel|embedded|device)\b/gi;
const BETWEEN = /\s+[-–—|:·»]+\s+|\s*[|;»]\s*|:\s+/;

/** The same kind of word at either end of a model number: 'Wireless Router RT-AX88U', 'P3245-LV Network Camera'. */
const EDGE = 'ip|network|wireless(?: n)?|wi-?fi|phone|printer|camera|switch|router|gateway|access|point|modem|nvr|dvr|recorder|door|controller|speaker|series';
const EDGES = new RegExp(`^(?:\\s*\\b(?:${EDGE})\\b)+|(?:\\b(?:${EDGE})\\b\\s*)+$`, 'gi');

const partsOf = (title: string): string[] => title.split(BETWEEN).map((p) => p.trim()).filter(Boolean);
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

/** Is there anything left once the maker, the model and words like 'printer' are taken out? */
function onlyDescribes(part: string, maker: string, model: string): boolean {
  let rest = part;
  for (const known of [model, modelInTitle(part, maker), maker]) if (known) rest = rest.replace(inside(known), ' ');
  return rest !== part && !/[\p{L}\p{N}]/u.test(rest.replace(DESCRIBES, ' '));
}

/** 'vm-1 - Proxmox Virtual Environment' gives 'vm-1'. '' when the title says what the device is and not what it is called. */
export function nameInTitle(title: string, maker = '', model = ''): string {
  const parts = partsOf(title).filter((p) => !saysNothing(p) && !onlyDescribes(p, maker, model));
  const own = parts.filter((p) => !RANGE.test(p) && !INSTALLED.test(p));
  return own.length ? own.join(' - ') : parts.find((p) => INSTALLED.test(p)) ?? '';
}
