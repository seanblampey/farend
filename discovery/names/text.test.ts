import { describe, expect, it } from 'vitest';
import { bestName, shortName } from './choose.ts';
import { clean, decode } from './text.ts';

describe('cleaning what devices say', () => {
  it('strips control characters, tidies spaces and cuts to length', () => {
    expect(clean('  Office\u0000 printer\r\n\t2 ')).toBe('Office printer 2');
    expect(clean('\u001b[1;31mred\u001b[0m alert\u001b[2J')).toBe('red alert');
    expect(clean('x'.repeat(500), 40)).toHaveLength(40);
    expect(clean('\u202egnp.exe')).toBe('gnp.exe'); // no writing backwards to fool people
    expect(clean('zero\u200bwidth\ufeff')).toBe('zero width');
    expect(clean('')).toBe('');
  });
  it('keeps every language and emoji, and never cuts a letter in half', () => {
    expect(clean('Büro Drucker 前台 📷')).toBe('Büro Drucker 前台 📷');
    expect(clean('ab📷', 3)).toBe('ab');
    expect(clean('lonely \ud83d')).toBe('lonely');
  });
  it('reads UTF-8, older Western text and rubbish', () => {
    expect(decode(Buffer.from('Café', 'utf8'))).toBe('Café');
    expect(decode(Buffer.from([0x43, 0x61, 0x66, 0xe9]))).toBe('Café');
    expect(typeof decode(Buffer.from([0xff, 0xfe, 0x00, 0x80]))).toBe('string');
  });
});

describe('choosing the best name', () => {
  type N = Parameters<typeof bestName>[0];
  const cases: [string, N, string][] = [
    ['what people typed beats what a factory did', [{ source: 'mdns', name: 'Office printer' }, { source: 'dns', name: 'BRW0080927AFBCE.lan' }, { source: 'netbios', name: 'BRW0080927AFBCE' }], 'Office printer'],
    ['a real name beats a made-up one, whoever said it', [{ source: 'mdns', name: 'android-3f2a9c81d04b7e65' }, { source: 'dns', name: 'front-desk-tablet.brewery.lan' }], 'front-desk-tablet'],
    ['a chip’s name is the last resort', [{ source: 'mdns', name: 'ESP_0A1B2C' }], 'ESP_0A1B2C'],
    ['but it is only the last resort', [{ source: 'mdns', name: 'ESP_0A1B2C' }, { source: 'web', name: 'Cold store thermometer' }], 'Cold store thermometer'],
    ['DNS names lose their network', [{ source: 'dns', name: 'sbc-nas.brewery.example.' }], 'sbc-nas'],
    ['addresses dressed up as names are not names', [{ source: 'dns', name: '10-20-0-5.lan' }, { source: 'dns', name: 'dhcp-10-20-0-5.brewery.lan' }, { source: 'dns', name: 'ip-10-20-0-5' }, { source: 'dns', name: 'host5' }], ''],
    ['nor are these', [{ source: 'dns', name: 'localhost' }, { source: 'mdns', name: '(none)' }, { source: 'netbios', name: 'UNKNOWN' }, { source: 'snmp', name: '  ' }], ''],
    ['the console’s name wins, because a person chose it', [{ source: 'mdns', name: 'sbc-tv' }, { source: 'unifi', name: 'Menu screen' }], 'Menu screen'],
    ['a name in normal letters is kinder than the same one shouting', [{ source: 'netbios', name: 'SBC-NAS' }, { source: 'dns', name: 'sbc-nas.lan' }], 'sbc-nas'],
    ['Windows cuts names short, so use the full one', [{ source: 'netbios', name: 'BREWERY-FRONTDE' }, { source: 'dns', name: 'brewery-frontdesk.lan' }], 'brewery-frontdesk'],
    ['a Windows default is still better than a serial number', [{ source: 'netbios', name: 'DESKTOP-7AB3K2J' }, { source: 'mdns', name: 'a81b3c4d5e6f' }], 'DESKTOP-7AB3K2J'],
    ['a chosen name beats a Windows default', [{ source: 'netbios', name: 'DESKTOP-7AB3K2J' }, { source: 'dns', name: 'accounts-pc' }], 'accounts-pc'],
    ['a name nobody changed is a last resort too', [{ source: 'upnp', name: 'Embedded Net DVR' }, { source: 'dns', name: 'recorder.brewery.lan' }], 'recorder'],
    ['a name in any alphabet is a name', [{ source: 'mdns', name: 'Принтер' }, { source: 'dns', name: 'BRW00005E005305' }], 'Принтер'],
    ['however short', [{ source: 'upnp', name: '前台' }], '前台'],
    ['punctuation is not', [{ source: 'upnp', name: ']>&b;' }, { source: 'mdns', name: '***' }], ''],
    ['nothing at all', [], ''],
  ];
  for (const [title, names, best] of cases) it(title, () => expect(bestName(names)).toBe(best));

  it('prefers a name someone chose over the model repeated back', () => {
    expect(bestName([{ source: 'upnp', name: 'Example Jet 4000' }, { source: 'dns', name: 'front-printer' }], 'Example Jet 4000')).toBe('front-printer');
    expect(bestName([{ source: 'upnp', name: 'Example Jet 4000' }], 'Example Jet 4000')).toBe('Example Jet 4000');
  });
  it('only shortens things that really are network names', () => {
    expect(['sbc-core.brewery.lan', 'Sonos Play.1', 'v1.2', 'Dr. Smith’s phone', 'printer.local', '10.20.0.5'].map(shortName)).toEqual(['sbc-core', 'Sonos Play.1', 'v1.2', 'Dr. Smith’s phone', 'printer', '10.20.0.5']);
  });
});
