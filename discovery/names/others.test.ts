import { describe, expect, it } from 'vitest';
import { damaged } from '../net/testing/fuzz.ts';
import { mikrotikReply, netbiosReply, ubiquitiAddress, ubiquitiReply, upnpDescription, upnpReply, wsdDescription, wsdReply } from '../net/testing/packets.ts';
import { MIKROTIK_QUESTION, UBIQUITI_QUESTIONS, readMikrotik, readUbiquiti } from './gear.ts';
import { NETBIOS_QUESTION, readNetbios } from './netbios.ts';
import { pageOn, readDescription, readUpnp, upnpQuestion } from './upnp.ts';
import { readWsd, readWsdDetails, wsdDetailsRequest, wsdQuestions } from './wsd.ts';

const IP = '10.20.0.9';
const MAC = '00:00:5e:00:53:09';

describe('NetBIOS', () => {
  const pc = netbiosReply([['SBC-PC1', 0x00], ['WORKGROUP', 0x00, true], ['SBC-PC1', 0x20], ['WORKGROUP', 0x1e, true]], MAC);
  it('asks the standard question', () => {
    expect(NETBIOS_QUESTION).toHaveLength(50);
    expect(NETBIOS_QUESTION.subarray(-5)).toEqual(Buffer.from([0, 0, 0x21, 0, 1]));
  });
  it('reads the computer’s name rather than its workgroup, its hardware address and what it shares', () => {
    expect(readNetbios(IP, pc)).toMatchObject({ ip: IP, source: 'netbios', name: 'SBC-PC1', mac: MAC, offers: ['netbios:files', 'netbios:computer'] });
  });
  it('knows a domain controller, and ignores Samba’s empty hardware address', () => {
    expect(readNetbios(IP, netbiosReply([['SBC-SERVER', 0x00], ['BREWERY', 0x1c, true]]))).toMatchObject({ name: 'SBC-SERVER', mac: '', offers: ['netbios:domain-controller', 'netbios:computer'] });
  });
  it('ignores questions and other answers', () => {
    expect(readNetbios(IP, Buffer.concat([NETBIOS_QUESTION, Buffer.alloc(40)]))).toBeNull();
  });
});

describe('Ubiquiti and MikroTik', () => {
  const ap = ubiquitiReply(2, [[2, ubiquitiAddress(MAC, IP)], [1, Buffer.from('00005e005309', 'hex')], [11, 'Taproom'], [12, 'U7PRO'], [21, 'U7-Pro'], [22, '8.0.62.16301']]);
  const bridge = ubiquitiReply(1, [[2, ubiquitiAddress(MAC, IP)], [11, 'Silo link'], [12, 'LAP-120'], [20, 'LiteAP AC'], [3, 'WA.ar934x.v8.7.11.46972.220614.0420'], [13, 'sbc-link']]);
  const router = mikrotikReply(MAC, [[5, 'sbc-shed'], [7, '7.16.1 (stable)'], [8, 'MikroTik'], [12, 'RB5009UG+S+']]);
  it('reads both versions of Ubiquiti’s greeting', () => {
    expect(readUbiquiti(IP, ap)).toMatchObject({ source: 'ubnt', name: 'Taproom', maker: 'Ubiquiti', model: 'U7-Pro', mac: MAC, system: 'Firmware 8.0.62.16301' });
    expect(readUbiquiti(IP, bridge)).toMatchObject({ name: 'Silo link', model: 'LiteAP AC', system: 'Firmware 8.7.11' });
    expect(UBIQUITI_QUESTIONS.every((q) => q.length === 4)).toBe(true);
  });
  it('reads MikroTik’s greeting, and not our own question coming back', () => {
    expect(readMikrotik(IP, router)).toMatchObject({ source: 'mndp', name: 'sbc-shed', maker: 'MikroTik', model: 'RB5009UG+S+', mac: MAC, system: 'RouterOS 7.16.1 (stable)' });
    expect(readMikrotik(IP, MIKROTIK_QUESTION)).toBeNull();
  });
  it('never throws on damaged packets', () => {
    let n = 0;
    for (const p of damaged([ap, bridge, router, netbiosReply([['SBC-PC1', 0]], MAC)])) {
      for (const c of [readUbiquiti(IP, p), readMikrotik(IP, p), readNetbios(IP, p)]) if (c) { expect(`${c.name}${c.model}${c.system}`).not.toMatch(/[\u0000-\u001f]/); expect(c.name.length).toBeLessThanOrEqual(160); }
      n++;
    }
    expect(n).toBeGreaterThan(6000);
  });
});

describe('UPnP', () => {
  const door = { ip: IP, port: 1400, secure: false };
  it('asks in the way the standard wants', () => {
    expect(upnpQuestion('239.255.255.250').toString()).toBe('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: upnp:rootdevice\r\n\r\n');
  });
  it('takes the description’s address only from the device itself', () => {
    expect(readUpnp(IP, upnpReply(`http://${IP}:1400/xml/device_description.xml`))?.page).toEqual({ ip: IP, port: 1400, secure: false, path: '/xml/device_description.xml' });
    for (const bad of ['http://10.20.0.1/x.xml', 'http://evil.example/x.xml', 'file:///etc/passwd', `http://user:pass@${IP}/x`, 'nonsense', '', `ftp://${IP}/x`]) expect(pageOn(IP, bad)).toBeNull();
    expect(readUpnp(IP, upnpReply('http://10.20.0.1/x.xml', 'x', 'urn:schemas-upnp-org:device:MediaRenderer:1'))).toMatchObject({ page: null, clue: { offers: ['upnp:mediarenderer'] } });
  });
  it('ignores other people’s questions', () => expect(readUpnp(IP, upnpQuestion('239.255.255.250'))).toBeNull());
  it('reads what a device is', () => {
    expect(readDescription(IP, door, upnpDescription({ friendlyName: '[TV] Menu screen', manufacturer: 'Samsung Electronics', modelName: 'QN55Q80T', deviceType: 'MediaRenderer', services: ['RenderingControl'] })))
      .toMatchObject({ name: '[TV] Menu screen', maker: 'Samsung', model: 'QN55Q80T', offers: ['upnp:mediarenderer', 'upnp:renderingcontrol'] });
    expect(readDescription(IP, door, upnpDescription({ friendlyName: '10.20.0.9 - Sonos Play:1 - RINCON_00005E00530901400', roomName: 'Taproom', manufacturer: 'Sonos, Inc.', modelName: 'Sonos Play:1', modelNumber: 'S12', deviceType: 'ZonePlayer' })))
      .toMatchObject({ name: 'Taproom', maker: 'Sonos', model: 'Sonos Play:1 S12', offers: ['upnp:zoneplayer'] });
    expect(readDescription(IP, door, upnpDescription({ friendlyName: 'Hue Bridge (10.20.0.9)', manufacturer: 'Signify', modelName: 'Philips hue bridge 2015', modelNumber: 'BSB002', presentationURL: 'index.html' }))).toMatchObject({ link: `http://${IP}:1400/index.html`, maker: 'Philips Hue' });
  });
  it('does not mistake a program for the maker of the computer', () => {
    const c = readDescription(IP, door, upnpDescription({ friendlyName: 'SBC-PC1: admin:', manufacturer: 'Microsoft Corporation', modelName: 'Windows Media Player Sharing', deviceType: 'MediaServer' }));
    expect(c).toMatchObject({ name: 'SBC-PC1', maker: '', model: '', offers: ['upnp:mediaserver'] });
    expect(readDescription(IP, door, upnpDescription({ friendlyName: 'WPS Access Point', manufacturer: 'MiniUPnP', modelName: 'Linux' }))).toMatchObject({ name: '', maker: '', model: '' });
  });
  it('ignores pages that describe nothing', () => expect(readDescription(IP, door, '<html><title>404</title></html>')).toBeNull());
});

describe('WS-Discovery', () => {
  it('asks for anything, then for cameras', () => {
    const [any, cameras] = wsdQuestions().map(String);
    expect(any).toContain('<d:Probe></d:Probe>');
    expect(cameras).toContain('NetworkVideoTransmitter');
    expect(any).not.toBe(String(wsdQuestions()[0])); // each question has its own number
  });
  it('reads a camera’s model from its scopes', () => {
    const scopes = 'onvif://www.onvif.org/type/video_encoder onvif://www.onvif.org/name/IP%20CAMERA onvif://www.onvif.org/hardware/IPC-HFW4431R-Z onvif://www.onvif.org/Profile/Streaming';
    const c = readWsd(IP, wsdReply('dn:NetworkVideoTransmitter tds:Device', `http://${IP}/onvif/device_service`, scopes));
    expect(c).toMatchObject({ clue: { source: 'wsd', model: 'IPC-HFW4431R-Z', offers: ['wsd:networkvideotransmitter', 'wsd:device'] }, details: null });
    expect(readWsd(IP, wsdReply('dn:NetworkVideoTransmitter', '', 'onvif://www.onvif.org/name/Loading%20dock onvif://www.onvif.org/hardware/DS-2CD2143'))?.clue.name).toBe('Loading dock');
  });
  it('finds the model behind a long list of what the camera can do', () => {
    const abilities = Array.from({ length: 25 }, (_, n) => `onvif://www.onvif.org/type/ability_${n}`).join(' ');
    expect(readWsd(IP, wsdReply('dn:NetworkVideoTransmitter', '', `${abilities} onvif://www.onvif.org/hardware/DS-2CD2143`))?.clue.model).toBe('DS-2CD2143');
  });
  it('asks a Windows computer for its name, but only at its own address', () => {
    const found = readWsd(IP, wsdReply('wsdp:Device pub:Computer', `http://${IP}:5357/00005e00-5300-1000-8000-000000000001/`));
    expect(found?.details).toEqual({ page: { ip: IP, port: 5357, secure: false, path: '/00005e00-5300-1000-8000-000000000001/' }, id: 'urn:uuid:00005e00-5300-1000-8000-000000000001' });
    expect(readWsd(IP, wsdReply('wsdp:Device pub:Computer', 'http://10.20.0.1:5357/x/'))?.details).toBeNull();
    expect(wsdDetailsRequest('urn:uuid:1')).toContain('<a:To>urn:uuid:1</a:To>');
    expect(readWsdDetails(IP, wsdDescription({ computer: 'SBC-PC1', name: 'Microsoft Publication Service Device Host', maker: 'Microsoft Corporation', model: 'Microsoft Publication Service' }))).toMatchObject({ name: 'SBC-PC1', maker: '', model: '', offers: ['wsd:computer'] });
    expect(readWsdDetails(IP, wsdDescription({ name: 'Office printer', maker: 'Brother', model: 'HL-L2350DW' }))).toMatchObject({ name: 'Office printer', maker: 'Brother', model: 'HL-L2350DW' });
  });
  it('ignores its own question and other nonsense', () => {
    expect(wsdQuestions().map((q) => readWsd(IP, q))).toEqual([null, null]);
    expect(readWsd(IP, Buffer.from('hello'))).toBeNull();
    expect(readWsdDetails(IP, '<html/>')).toBeNull();
  });
  it('never throws on damaged messages', () => {
    const wsd = wsdReply('wsdp:Device pub:Computer', `http://${IP}:5357/x/`, 'onvif://www.onvif.org/name/%E0%A4%A onvif://www.onvif.org/hardware/%%%');
    for (const p of damaged([wsd, upnpReply(`http://${IP}/x`), Buffer.from(upnpDescription({ friendlyName: 'a', manufacturer: 'b', modelName: 'c' }))], 11, 1500)) {
      readWsd(IP, p); readUpnp(IP, p); readDescription(IP, { ip: IP, port: 80, secure: false }, p.toString('latin1')); readWsdDetails(IP, p.toString('latin1'));
    }
  });
});
