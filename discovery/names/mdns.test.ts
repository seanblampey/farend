import { type Answer, encode } from 'dns-packet';
import { describe, expect, it } from 'vitest';
import { damaged } from '../net/testing/fuzz.ts';
import { bytesKept } from '../net/testing/memory.ts';
import { bestName } from './choose.ts';
import type { Clue } from './clues.ts';
import { mdnsNotes, mdnsQuestions } from './mdns.ts';
import { askDns, readRecords } from './records.ts';

const reply = (...answers: Answer[]): Buffer => encode({ type: 'response', id: 0, flags: 0x0400, answers });
const ptr = (name: string, data: string): Answer => ({ type: 'PTR', name, data, ttl: 10 });
const a = (name: string, data: string): Answer => ({ type: 'A', name, data, ttl: 10 });
const srv = (name: string, target: string, port: number): Answer => ({ type: 'SRV', name, data: { target, port, priority: 0, weight: 0 }, ttl: 10 });
const txt = (name: string, ...data: string[]): Answer => ({ type: 'TXT', name, data, ttl: 10 });
/** Everything about one announcement, the way a well-behaved device sends it. */
const announce = (type: string, label: string, host: string, ip: string, port: number, ...text: string[]): Buffer =>
  reply(ptr(`${type}.local`, `${label}.${type}.local`), srv(`${label}.${type}.local`, host, port), txt(`${label}.${type}.local`, ...text), a(host, ip));

const PRINTER = announce('_ipp._tcp', 'Office printer', 'BRW00005E005331.local', '10.20.0.31', 631, 'txtvers=1', 'ty=Brother HL-L2350DW series', 'usb_MFG=Brother', 'note=Front office');
const LIVE = new Set(['10.20.0.1', '10.20.0.31', '10.20.0.32']);

const heard = (list: [string, Buffer][], live = LIVE): Clue[] => {
  const notes = mdnsNotes();
  for (const [from, data] of list) notes.read(from, data);
  return notes.clues(live);
};
const one = (type: string, label: string, ...text: string[]): Clue => heard([['10.20.0.31', announce(type, label, 'x.local', '10.20.0.31', 80, ...text)]])[0];
const nameOf = (clues: Clue[]): string => bestName(clues.filter((c) => c.name).map((c) => ({ source: c.source, name: c.name })));

describe('what devices call out about themselves', () => {
  it('reads a printer: name, maker, model and what it offers', () => {
    const clues = heard([['10.20.0.31', PRINTER]]);
    expect(clues[0]).toMatchObject({ ip: '10.20.0.31', source: 'mdns', name: 'Office printer', maker: 'Brother', model: 'Brother HL-L2350DW series', offers: ['mdns:_ipp._tcp'], services: [{ port: 631, proto: 'tcp', name: 'Printing' }] });
    expect(nameOf(clues)).toBe('Office printer');
  });
  it('finds the good name behind serial numbers and hardware addresses', () => {
    expect(one('_googlecast._tcp', 'Chromecast-Ultra-0a1b2c3d4e5f60718293a4b5c6d7e8f9', 'md=Chromecast Ultra', 'fn=Menu screen')).toMatchObject({ name: 'Menu screen', model: 'Chromecast Ultra' });
    expect(one('_sonos._tcp', 'RINCON_00005E00533101400@Taproom').name).toBe('Taproom');
    expect(one('_raop._tcp', '00005E005331@Living room', 'am=AppleTV11,1')).toMatchObject({ name: 'Living room', maker: 'Apple', model: 'Apple TV (AppleTV11,1)' });
    expect(one('_workstation._tcp', 'sbc-server [00:00:5e:00:53:31]').name).toBe('sbc-server');
    expect(one('_spotify-connect._tcp', '3f2a9c81d04b7e65').name).toBe('');
  });
  it('reads what kind of thing it is', () => {
    expect(one('_hap._tcp', 'Back door', 'md=Outdoor Cam', 'ci=17')).toMatchObject({ name: 'Back door', model: 'Outdoor Cam', offers: ['mdns:_hap._tcp', 'hap:17'] });
    expect(one('_airplay._tcp', 'Tasting room', 'model=AudioAccessory5,1', 'osvers=18.1')).toMatchObject({ maker: 'Apple', model: 'HomePod (AudioAccessory5,1)', system: 'HomePod software 18.1' });
    expect(one('_esphomelib._tcp', 'cold-store', 'friendly_name=Cold store thermometer', 'version=2026.6.1', 'platform=ESP32')).toMatchObject({ name: 'Cold store thermometer', system: 'ESPHome 2026.6.1' });
    expect(one('_qdiscover._tcp', 'sbc-nas', 'accessType=https,accessPort=443,model=TS-X51,displayModel=TS-251,fwVer=5.1.0')).toMatchObject({ name: 'sbc-nas', maker: 'QNAP', model: 'TS-251', system: 'QTS 5.1.0' });
    expect(one('_http._tcp', 'sbc-nas', 'vendor=Synology', 'model=DS920+', 'version_major=7', 'version_minor=2')).toMatchObject({ maker: 'Synology', model: 'DS920+', system: 'DSM 7.2', link: 'http://10.20.0.31/' });
  });
  it('does not believe a file server that says it is a Mac', () => {
    for (const mac of ['Xserve', 'MacPro7,1@ECOLOR=226,226,224']) expect(one('_device-info._tcp', 'sbc-nas', `model=${mac}`)).toMatchObject({ name: 'sbc-nas', model: '', maker: '' });
    expect(one('_device-info._tcp', 'Front desk', 'model=MacPro7,1', 'ecolor=226,226,224')).toMatchObject({ maker: 'Apple', model: 'Mac Pro (MacPro7,1)' });
  });
  it('finds what an Amazon device was called', () => {
    expect(one('_amzn-wplay._tcp', 'amzn.dmgr:00005E:005331:1', 's=0', 'n=Kitchen Echo').name).toBe('Kitchen Echo');
  });
  it('makes links only to the device itself', () => {
    expect(heard([['10.20.0.31', announce('_http._tcp', 'Till', 'till.local', '10.20.0.31', 8080, 'path=/admin/')]])[0].link).toBe('http://10.20.0.31:8080/admin/');
    expect(one('_http._tcp', 'Till', 'path=javascript:alert(1)').link).toBe('http://10.20.0.31/');
  });
  it('learns the name a device answers to when asked about its own address', () => {
    expect(nameOf(heard([['10.20.0.32', reply(ptr('32.0.20.10.in-addr.arpa', 'front-desk.local'))]]))).toBe('front-desk');
  });
});

describe('working out which device an answer is about', () => {
  const says = (...list: [type: string, label: string, ...text: string[]][]): Clue[] => heard(list.map(([type, label, ...text]) => ['10.20.0.31', announce(type, label, 'x.local', '10.20.0.31', 80, ...text)]));
  const about = (clues: Clue[]): string[] => clues.flatMap((c) => [c.name, c.model, ...c.offers]).filter((t) => t && t !== 'x');
  const speaker: [string, string, ...string[]] = ['_googlecast._tcp', 'Google-Home-Mini-1', 'md=Google Home Mini', 'fn=Kitchen'];

  it('knows a group of speakers from the speaker that leads it', () => {
    const group: [string, string, ...string[]] = ['_googlecast._tcp', 'Google-Cast-Group-1', 'md=Google Cast Group', 'fn=Whole house'];
    expect(about(says(group, speaker))).toEqual(about(says(speaker)));
  });
  it('knows a computer from the devices it brings into Apple Home', () => {
    const bridge: [string, string, ...string[]] = ['_hap._tcp', 'HASS Bridge 215A', 'md=HASS Bridge', 'ci=2'];
    const lounge: [string, string, ...string[]] = ['_hap._tcp', 'Lounge TV', 'md=Lounge TV', 'ci=31'];
    expect(about(says(lounge, bridge, ['_home-assistant._tcp', 'Home', 'version=2026.6.1']))).toEqual(['mdns:_hap._tcp', 'hap:program', 'mdns:_hap._tcp', 'hap:program', 'mdns:_home-assistant._tcp']);
    expect(about(says(lounge, ['_hap._tcp', 'Ring 1A2B', 'md=homebridge', 'ci=2']))).toEqual(['mdns:_hap._tcp', 'hap:program', 'mdns:_hap._tcp', 'hap:program']);
    expect(about(says(lounge))).toEqual(['Lounge TV', 'Lounge TV', 'mdns:_hap._tcp', 'hap:31']);
    expect(about(says(['_hap._tcp', 'Heating bridge', 'md=IB01', 'ci=2']))).toEqual(['Heating bridge', 'IB01', 'mdns:_hap._tcp', 'hap:2']); // a box that is only a bridge
  });
  it('knows a computer from the printer it shares', () => {
    expect(says(['_ipp._tcp', 'Office printer @ front-desk', 'rp=printers/Office', 'ty=Brother HL-L2350DW series', 'usb_MFG=Brother'])[0]).toMatchObject({ name: 'front-desk', maker: '', model: '', offers: [], services: [{ port: 80, name: 'Printing' }] });
  });
  it('follows the address when a router passes answers on', () => {
    const clues = heard([['10.20.0.1', PRINTER]]);
    expect(new Set(clues.map((c) => c.ip))).toEqual(new Set(['10.20.0.31']));
  });
  it('drops devices on networks we were not asked about', () => {
    expect(heard([['10.20.0.1', announce('_ipp._tcp', 'Faraway printer', 'far.local', '10.99.0.4', 631)]])).toEqual([]);
  });
  it('uses the sender when nobody gives an address, but not when the sender passes on everyone’s', () => {
    const bare = (label: string): Buffer => reply(ptr('_hap._tcp.local', `${label}._hap._tcp.local`));
    expect(heard([['10.20.0.32', bare('Kitchen lamp')]])[0]).toMatchObject({ ip: '10.20.0.32', name: 'Kitchen lamp' });
    expect(heard([['10.20.0.1', PRINTER], ['10.20.0.1', reply(a('b.local', '10.99.0.5'))], ['10.20.0.1', bare('Kitchen lamp')]]).filter((c) => c.name === 'Kitchen lamp')).toEqual([]);
  });
});

describe('asking', () => {
  it('starts with what everyone understands', () => {
    const [opening, ...rest] = mdnsQuestions('10.20.0.31');
    expect(opening.subarray(2, 6)).toEqual(Buffer.from([0, 0, 0, 2]));
    expect(rest.length).toBeGreaterThan(0);
    for (const p of [opening, ...rest]) expect(p.length).toBeLessThan(512);
  });
  it('asks once more about anything missing, and never the same thing twice', () => {
    const notes = mdnsNotes();
    notes.read('10.20.0.32', reply(ptr('_services._dns-sd._udp.local', '_octoprint._tcp.local'), ptr('_services._dns-sd._udp.local', '_http._tcp.local'), ptr('_http._tcp.local', 'Sign printer._http._tcp.local')));
    const [first] = notes.followUps();
    expect(first.ip).toBe('10.20.0.32');
    const text = first.packets.map((p) => p.toString('latin1')).join('');
    expect(text).toContain('_octoprint');
    expect(text.match(/Sign printer/g)).toHaveLength(2); // where it is, and what it says about itself
    expect(notes.followUps()).toEqual([]);
  });
});

describe('answers that are broken, invented or endless', () => {
  it('keeps the good records before a bad one', () => {
    expect(readRecords(PRINTER.subarray(0, PRINTER.length - 5)).map((r) => r.type)).toEqual(['PTR', 'SRV', 'TXT']);
    expect(readRecords(askDns([{ name: '_ipp._tcp.local', type: 'PTR' }]))).toEqual([]);
  });
  it('never throws and never dawdles', () => {
    const notes = mdnsNotes();
    const start = performance.now();
    let n = 0;
    for (const packet of damaged([PRINTER, announce('_http._tcp', 'sbc-nas', 'sbc-nas.local', '10.20.0.32', 80, 'model=x')])) { notes.read(`10.20.0.${n++ % 250}`, packet); }
    for (const c of notes.clues(LIVE)) for (const s of [c.name, c.model, c.maker, ...c.offers]) expect(s).not.toMatch(/[\u0000-\u001f]/);
    notes.followUps();
    expect(n).toBeGreaterThan(6000);
    expect(performance.now() - start).toBeLessThan(4000);
  });
  it('keeps only a few names for one address, the device’s own first', () => {
    const liar = Array.from({ length: 100 }, (_, i): [string, Buffer] => ['10.20.0.1', reply(a(`h${i}.local`, '10.20.0.32'))]);
    const names = heard([...liar, ['10.20.0.32', reply(a('Front-Desk.local', '10.20.0.32'))]]).map((c) => c.name);
    expect(names).toHaveLength(8);
    expect(names[0]).toBe('Front-Desk');
  });
  it('is not worn down by a device that announces thousands of things or claims thousands of records', () => {
    const notes = mdnsNotes();
    for (let i = 0; i < 2000; i++) notes.read('10.20.0.32', announce('_http._tcp', `thing ${i}`, `h${i}.local`, '10.20.0.32', 80));
    expect(notes.clues(LIVE).length).toBeLessThan(5000);
    const greedy = Buffer.alloc(9000);
    greedy.set([0, 0, 0x84, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    const start = performance.now();
    for (let i = 0; i < 200; i++) notes.read('10.20.0.32', greedy);
    expect(performance.now() - start).toBeLessThan(500);
  });
  it('keeps only so much, however many addresses the answers claim to come from', () => {
    const ip = (n: number): string => `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const long = Array.from({ length: 60 }, (_, i) => `${i}=${'x'.repeat(240)}`);
    const claims = (n: number): Buffer => reply(
      ptr('_services._dns-sd._udp.local', `_t${n}a._tcp.local`), ptr('_services._dns-sd._udp.local', `_t${n}b._tcp.local`),
      ...Array.from({ length: 12 }, (_, i) => ptr('_http._tcp.local', `thing ${(n * 12 + i) % 5000}._http._tcp.local`)),
      ...Array.from({ length: 12 }, (_, i) => a(`h${(n * 12 + i) % 5000}.local`, ip(n * 12 + i))), ...(n < 5000 ? [txt(`thing ${n}._http._tcp.local`, ...long)] : []),
    );
    expect(bytesKept(() => { const notes = mdnsNotes(); for (let n = 0; n < 60_000; n++) notes.read(ip(n), claims(n)); return notes; })).toBeLessThan(70e6);
  });
  it('still knows a router from a device after all that, and still asks for what is missing', () => {
    const notes = mdnsNotes();
    const bare = (label: string): Buffer => reply(ptr('_hap._tcp.local', `${label}._hap._tcp.local`));
    notes.read('10.20.0.1', reply(...Array.from({ length: 300 }, (_, i) => a(`h${i}.local`, `10.99.${i >> 8}.${i & 255}`))));
    notes.read('10.20.0.1', bare('Kitchen lamp'));
    notes.read('10.20.0.32', reply(...Array.from({ length: 300 }, (_, i) => a(`own${i}.local`, '10.20.0.32'))));
    notes.read('10.20.0.32', bare('Shed lamp'));
    const named = (): string[] => notes.clues(LIVE).filter((c) => c.offers.length).map((c) => `${c.name} at ${c.ip}`);
    expect(named()).toEqual(['Shed lamp at 10.20.0.32']);
    for (let n = 0; n < 12; n++) notes.read(`10.20.1.${n}`, bare('Shed lamp')); // passed on by far too many
    expect(notes.followUps().filter((f) => f.packets.some((p) => p.includes('Shed lamp')))).toHaveLength(8);
  });
});
