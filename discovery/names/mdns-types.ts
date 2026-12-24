// What each kind of mDNS announcement tells us. To teach Farend a new one, add a line to SERVICES or a rule to meaningOf.

/** Plain names for what is being offered. Announcements that offer nothing a person would use are left out. */
const SERVICES: Record<string, string> = {
  '_http._tcp': 'Web page', '_https._tcp': 'Web page', '_ipp._tcp': 'Printing', '_ipps._tcp': 'Printing', '_printer._tcp': 'Printing', '_pdl-datastream._tcp': 'Printing',
  '_scanner._tcp': 'Scanning', '_uscan._tcp': 'Scanning', '_uscans._tcp': 'Scanning', '_smb._tcp': 'File sharing', '_afpovertcp._tcp': 'File sharing', '_nfs._tcp': 'File sharing',
  '_adisk._tcp': 'Backups', '_ssh._tcp': 'Remote login', '_sftp-ssh._tcp': 'Remote login', '_rfb._tcp': 'Screen sharing', '_airplay._tcp': 'AirPlay', '_raop._tcp': 'AirPlay music',
  '_googlecast._tcp': 'Casting', '_spotify-connect._tcp': 'Spotify', '_sonos._tcp': 'Sonos', '_hap._tcp': 'Apple Home', '_hue._tcp': 'Hue lights', '_rtsp._tcp': 'Camera video',
  '_axis-video._tcp': 'Camera video', '_home-assistant._tcp': 'Home Assistant', '_esphomelib._tcp': 'ESPHome', '_plexmediasvr._tcp': 'Plex', '_mqtt._tcp': 'Messages between smart devices',
  '_matter._tcp': 'Matter', '_sip._udp': 'Calls', '_sip._tcp': 'Calls', '_octoprint._tcp': '3D printing', '_nvstream._tcp': 'Game streaming', '_androidtvremote2._tcp': 'TV remote',
};

/** Announced under a serial number, somebody else's name, or a code that changes daily. */
const NAMELESS = /^_(spotify-connect|matter[a-z]*|remotepairing|apple-mobdev\d*|dacp|touch-able|amzn-[a-z]+|dosvc|teamviewer|googlecast|googlezone|googlerpc|home-assistant|meshcop|trel|miio|ewelink|tplink|adisk|udisks-ssh|nut|mqtt|sleep-proxy)\._/;

/** Apple's own names for its models. The number is kept because it says exactly which one. */
const APPLE: [RegExp, string, string][] = [
  [/^AppleTV\d/, 'Apple TV', 'tvOS'], [/^AudioAccessory\d/, 'HomePod', 'HomePod software'], [/^iPhone\d/, 'iPhone', 'iOS'], [/^iPad\d/, 'iPad', 'iPadOS'], [/^iPod\d/, 'iPod touch', 'iOS'],
  [/^MacBookPro\d/, 'MacBook Pro', 'macOS'], [/^MacBookAir\d/, 'MacBook Air', 'macOS'], [/^MacBook\d/, 'MacBook', 'macOS'], [/^Macmini\d/, 'Mac mini', 'macOS'],
  [/^iMac(Pro)?\d/, 'iMac', 'macOS'], [/^MacPro\d/, 'Mac Pro', 'macOS'], [/^Mac\d/, 'Mac', 'macOS'], [/^RealityDevice\d/, 'Vision Pro', 'visionOS'],
];
/** File servers that aren't Macs say they are one, so that they get a nice picture in Finder. Some ask for a colour with an @, which no real Mac does. */
const PRETENDS = /^(xserve|macsamba|rackmac.*|timecapsule.*|airport.*|windows|unknown|bridge|default|[^@]*@.*)$/i;
/** Programs that bring other devices into Apple Home. */
const BRINGS_OTHERS = /^(homebridge|hass|home ?assistant|hoobs|openhab|scrypted)/i;

export type Meaning = {
  name: string; maker: string; model: string; system: string;
  offers: string[];
  said: string[];
  /** Plain words for the service, or ''. */
  service: string;
  page: { secure: boolean; path: string } | null;
};

/** 'A1B2C3D4E5F6@Living room', 'sbc-server [00:00:5e:00:53:01]' and '70-35-60-63.1 Office' all hide a good name. */
const unwrap = (label: string): string => label.replace(/^[^@]*@(?=.)/, '').replace(/\s*\[[0-9a-f:]+\]$/i, '').replace(/^\d+(-\d+){3}(\.\d+)?\s+/, '');

/** Is this from a program whose announcements for Apple Home are about other devices? */
export const bringsOthers = (type: string, text: Map<string, string>): boolean => type === '_home-assistant._tcp' || (type === '_hap._tcp' && BRINGS_OTHERS.test(text.get('md') ?? ''));

/** `forOthers` when such a program runs on the device. Null when the announcement isn't about the device at all. */
export function meaningOf(type: string, label: string, text: Map<string, string>, forOthers: boolean): Meaning | null {
  const t = (...keys: string[]): string => { for (const k of keys) { const v = text.get(k)?.trim(); if (v) return v; } return ''; };
  if (type === '_qdiscover._tcp') for (const [k, v] of [...text.values(), ...text.keys()].join(',').split(',').map((p) => p.split('='))) if (v) text.set(k.toLowerCase(), v); // QNAP packs everything into one line

  if (t('md') === 'Google Cast Group') return null; // speakers that play together, announced by the one that leads them

  const out: Meaning = {
    name: t('fn', 'friendly_name', ...(type === '_amzn-wplay._tcp' ? ['n'] : [])) || (NAMELESS.test(type) ? '' : unwrap(label)),
    maker: t('manufacturer', 'usb_mfg', 'mfg', 'mf', 'vendor'),
    model: t('ty', 'md', 'displaymodel', 'model', 'modelid', 'usb_mdl', 'am', 'rpmd', 'product').replace(/^\((.*)\)$/, '$1'),
    system: '', offers: [`mdns:${type}`], said: [], service: SERVICES[type] ?? '',
    page: type === '_http._tcp' || type === '_https._tcp' ? { secure: type === '_https._tcp', path: t('path') || '/' } : null,
  };
  if (type === '_hap._tcp' && forOthers) return { ...out, name: '', maker: '', model: '', offers: [...out.offers, 'hap:program'] };
  if (/^(printers|classes)\//.test(t('rp'))) return { ...out, maker: '', model: '', offers: [] }; // the computer that shares a printer
  if (PRETENDS.test(out.model)) out.model = '';

  const apple = APPLE.find(([looksLike]) => looksLike.test(out.model));
  if (apple) {
    const version = t('osvers');
    Object.assign(out, { maker: 'Apple', model: `${apple[1]} (${out.model})`, system: version ? `${apple[2]} ${version}` : '' });
  }
  if (type === '_esphomelib._tcp') Object.assign(out, { system: `ESPHome ${t('version')}`, said: [t('project_name'), t('platform')] });
  if (type === '_home-assistant._tcp') out.system = `Home Assistant ${t('version')}`;
  if (type === '_shelly._tcp') Object.assign(out, { maker: 'Shelly', model: t('app') });
  if (type === '_miio._udp') Object.assign(out, { maker: 'Xiaomi', model: label.split('_miio')[0] });
  if (type === '_qdiscover._tcp') Object.assign(out, { maker: 'QNAP', system: t('fwver') && `QTS ${t('fwver')}` });
  if (type === '_http._tcp' && t('version_major')) out.system = `DSM ${t('version_major')}.${t('version_minor')}`;
  if (type === '_hap._tcp' && /^\d{1,2}$/.test(t('ci'))) out.offers.push(`hap:${t('ci')}`);
  if (type === '_ewelink._tcp') out.said.push(t('type'));
  return out;
}
