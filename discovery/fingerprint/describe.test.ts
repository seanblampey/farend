import { describe, expect, it } from 'vitest';
import { Host } from '../../shared/schema.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { DEVICE_KINDS } from '../../shared/words.ts';
import { type Clue, clue } from '../names/clues.ts';
import { type Facts, describe as put, labelFor, withoutMaker } from './describe.ts';

const NOW = '2026-01-01T00:00:00.000Z';
const IP = '10.20.0.70';
const facts = (clues: Clue[], f: Partial<Facts> = {}): Facts => ({ mac: '00:00:5e:00:53:46', ips: [IP], rtt: 1.2, maker: '', gateway: false, shared: '', self: false, machine: '', wifiVia: '', told: [], online: true, clues, ...f });
const label = (h: Host): string => labelFor(h, (k) => DEVICE_KINDS[k].one);

describe('putting a device together', () => {
  it('makes one tidy host out of everything it said', () => {
    const h = put(facts([
      clue(IP, 'dns', { name: 'BRW00005E005346.brewery.example' }),
      clue(IP, 'mdns', { name: 'Office printer', maker: 'Brother', model: 'Brother HL-L2350DW series', offers: ['mdns:_ipp._tcp'], services: [{ port: 631, proto: 'tcp', name: 'Printing', detail: '' }] }),
      clue(IP, 'web', { name: 'Brother HL-L2350DW series', link: `http://${IP}/`, services: [{ port: 80, proto: 'tcp', name: 'Web page', detail: 'Brother HL-L2350DW series' }] }),
      clue(IP, 'web', { services: [{ port: 9100, proto: 'tcp', name: 'Printing', detail: '' }] }),
    ], { maker: 'Brother' }), NOW);
    expect(Host.parse(h)).toEqual(h);
    expect(h).toMatchObject({ key: '00-00-5e-00-53-46', name: 'Office printer', maker: 'Brother', model: 'HL-L2350DW series', kind: 'printer', link: `http://${IP}/`, rtt: 1.2, online: true });
    expect(h.services.map((s) => s.port)).toEqual([80, 631, 9100]);
    expect(h.confidence).toBeGreaterThan(0.8);
    expect(h.names.map((n) => n.source)).toEqual(['mdns', 'dns']); // the page only says which model it is
  });
  it('trusts a product’s own word over whoever made its network chip, but not over its real maker', () => {
    const tv = clue(IP, 'upnp', { maker: 'Sony', model: 'KD-55X85J' });
    expect(put(facts([tv], { maker: 'Foxconn' }), NOW).maker).toBe('Sony');
    expect(put(facts([tv], { maker: 'Synology' }), NOW).maker).toBe('Synology');
    expect(put(facts([], { maker: 'Murata' }), NOW).maker).toBe('Murata');
  });
  it('knows that a console only looks makers up, as we do', () => {
    const console = clue(IP, 'unifi', { name: 'Porch light', maker: 'Espressif Inc.' });
    expect(put(facts([console, clue(IP, 'mdns', { maker: 'Shelly' })], { maker: 'Espressif' }), NOW).maker).toBe('Shelly');
    expect(put(facts([console], { maker: 'Sony' }), NOW).maker).toBe('Sony');
    expect(put(facts([console]), NOW).maker).toBe('Espressif'); // better than nothing
    expect(put(facts([clue(IP, 'unifi', { maker: 'Ubiquiti', model: 'U7-Pro' })]), NOW)).toMatchObject({ maker: 'Ubiquiti', model: 'U7-Pro' });
  });
  it('finds a model in a page title when nobody else gave one', () => {
    const phone = put(facts([clue(IP, 'web', { name: 'Yealink T46U Phone' })], { maker: 'Yealink' }), NOW);
    expect(phone).toMatchObject({ model: 'T46U', kind: 'phone' });
    expect(phone.name).toBe('');
    expect(put(facts([clue(IP, 'web', { said: ['NETGEAR R7000'] })], { maker: 'Netgear' }), NOW).model).toBe('R7000');
  });
  it('takes a name from a page title only when there is one in it', () => {
    const page = (title: string, maker: string): Host => put(facts([clue(IP, 'web', { name: title })], { maker }), NOW);
    expect(page('vm-1 - Proxmox Virtual Environment', 'Dell')).toMatchObject({ name: 'vm-1', names: [{ source: 'web', name: 'vm-1' }], kind: 'server' });
    expect(page('APC | Log On', 'APC')).toMatchObject({ name: '', names: [], kind: 'ups' });
  });
  it('does not repeat the maker in the model', () => {
    expect([withoutMaker('Brother HL-1', 'Brother'), withoutMaker('Sonos One', 'Sonos'), withoutMaker('Brother', 'Brother'), withoutMaker('Brotherly', 'Brother')]).toEqual(['HL-1', 'One', 'Brother', 'Brotherly']);
  });
  it('names this computer by its own name', () => {
    expect(put(facts([], { self: true, machine: 'brewhouse.brewery.example' }), NOW)).toMatchObject({ name: 'brewhouse', kind: 'computer', because: ['Farend is running on it'] });
    expect(put(facts([], { self: true, machine: 'sbc-vm1' }), NOW)).toMatchObject({ name: 'sbc-vm1', kind: 'server' });
  });
  it('passes on what a switch said, whether or not that settles what it is', () => {
    const told = [{ kind: null, because: 'sbc-core hears it on port 14' }, { kind: 'camera' as const, because: 'It announces itself as a camera' }];
    expect(put(facts([], { told }), NOW)).toMatchObject({ kind: 'camera', because: ['It announces itself as a camera', 'sbc-core hears it on port 14'] });
    expect(put(facts([], { told: told.slice(0, 1) }), NOW)).toMatchObject({ kind: 'other', because: ['sbc-core hears it on port 14'] });
  });
  it('calls every model in the equipment library what the library calls it, so the list of what was found and the record agree', () => {
    const wrong = LIBRARY.filter((t) => t.maker).flatMap((t) => [false, true].map((gateway) => ({ t, h: put(facts([clue(IP, 'snmp', { maker: t.maker, model: t.model })], { gateway }), NOW) })))
      .filter(({ t, h }) => h.kind !== t.kind).map(({ t, h }) => `${t.maker} ${t.model} is a ${t.kind}, not a ${h.kind}`);
    expect(wrong).toEqual([]);
  });
  it('says that something is the way out, whatever it is', () => {
    const at = (maker: string, model: string): Host => put(facts([clue(IP, 'snmp', { maker, model })], { gateway: true }), NOW);
    expect(at('Ubiquiti', 'UCG-Ultra')).toMatchObject({ kind: 'firewall', because: ['Its model is UCG-Ultra', 'It is this network’s way out'] });
    for (const h of [at('Ubiquiti', 'UDR7'), at('Cisco', 'C1200-24P-4G'), at('', 'Something else')]) expect(h.because.filter((b) => b === 'It is this network’s way out')).toHaveLength(1);
  });
  it('says so when it knows nothing', () => {
    expect(put(facts([]), NOW)).toMatchObject({ name: '', kind: 'other', because: [], confidence: 0 });
  });
  it('survives a device that says far too much', () => {
    const many = Array.from({ length: 500 }, (_, i) => clue(IP, 'mdns', { name: `${'n'.repeat(300)}${i}`, model: 'm'.repeat(500), system: 's'.repeat(500), offers: ['o'.repeat(500)], services: [{ port: i + 1, proto: 'tcp', name: 'x', detail: 'd'.repeat(900) }] }));
    expect(() => Host.parse(put(facts(many), NOW))).not.toThrow();
  });
});

describe('what to call a device without a name', () => {
  it('uses what it is, and always says where it is', () => {
    expect(label(put(facts([], { maker: 'Brother' }), NOW))).toBe(`Brother printer, ${IP}`);
    expect(label(put(facts([clue(IP, 'upnp', { model: 'BRAVIA KD-55X85J' })], { maker: 'Sony' }), NOW))).toBe(`Sony BRAVIA KD-55X85J, ${IP}`);
    expect(label(put(facts([], { gateway: true }), NOW))).toBe(`Router, ${IP}`);
    expect(label(put(facts([clue(IP, 'ubnt', { offers: ['ubnt'], maker: 'Ubiquiti' })], { told: [{ kind: 'access-point', because: 'x' }] }), NOW))).toBe(`Ubiquiti Wi-Fi access point, ${IP}`);
    expect(label(put(facts([], { maker: 'Samsung', told: [{ kind: 'tv', because: 'x' }] }), NOW))).toBe(`Samsung TV or streamer, ${IP}`);
    expect(label(put(facts([], { maker: 'Murata' }), NOW))).toBe(`Murata, ${IP}`);
    expect(label(put(facts([]), NOW))).toBe(IP);
    expect(label(put(facts([], { ips: [] }), NOW))).toBe('00:00:5e:00:53:46');
  });
});
