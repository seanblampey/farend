import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { NetworkChoice } from '../../shared/schema.ts';
import type { Gateway } from './gateway.ts';
import { adapterType, chooseNetworks, isTunnel, parseHardwarePorts, parseWindowsDrivers, readAdapters } from './interfaces.ts';

const v4 = (address: string, netmask = '255.255.255.0', mac = '00:00:5e:00:53:39', internal = false): NetworkInterfaceInfo =>
  ({ address, netmask, mac, internal, family: 'IPv4', cidr: null });
const NONE = '00:00:00:00:00:00';
const way = (ip: string, adapter: string, metric = 0): Gateway => ({ ip, adapter, local: '', metric });
const choose = (list: Record<string, NetworkInterfaceInfo[]>, gateways: Gateway[] = [], wifi: string[] = []): NetworkChoice[] => {
  const out = chooseNetworks(readAdapters(list, new Set(wifi)), gateways);
  for (const n of out) expect(NetworkChoice.parse(n)).toEqual(n);
  expect(out.filter((n) => n.suggested)).toHaveLength(out.length ? 1 : 0);
  return out;
};

describe('what kind of adapter it is, from its name', () => {
  const cases: [NetworkChoice['type'], string[]][] = [
    ['wired', ['eth0', 'enp3s0', 'eno1', 'ens18', 'enx00005e005301', 'end0', 'en0', 'em1', 'p2p1', 'bond0', 'br0', 'br-lan', 'vmbr0', 'Ethernet', 'Ethernet 2', 'LAN-Verbindung', 'Local Area Connection', 'Connexion au réseau local', 'Conexión de área local', '以太网', '乙太網路 2', '本地连接', '區域連線', 'イーサネット', 'ローカル エリア接続', '로컬 영역 연결']],
    ['wifi', ['wlan0', 'wlp2s0', 'wlx00005e005301', 'ath0', 'Wi-Fi', 'Wi-Fi 2', 'WiFi', 'WLAN', 'Wireless Network Connection', 'Drahtlosnetzwerkverbindung', 'Connexion réseau sans fil', 'Conexión de red inalámbrica', '無線網路連線', 'ワイヤレス ネットワーク接続']],
    ['vpn', ['tailscale0', 'Tailscale', 'wg0', 'wg-office', 'tun0', 'tap0', 'utun4', 'ppp0', 'ipsec0', 'ztabcdef12', 'feth1234', 'ZeroTier One [abcdef12]', 'nordlynx', 'NordLynx', 'proton0', 'OpenVPN TAP-Windows6', 'WireGuard Tunnel', 'Cisco AnyConnect', 'CloudflareWARP']],
    ['virtual', ['docker0', 'br-0123456789ab', 'veth12ab34c', 'virbr0', 'vmnet8', 'vboxnet0', 'lxcbr0', 'lxdbr0', 'cni0', 'flannel.1', 'podman0', 'bridge100', 'vEthernet (WSL)', 'vEthernet (Default Switch)', 'VMware Network Adapter VMnet8', 'VirtualBox Host-Only Network', 'Local Area Connection* 1', 'LAN-Verbindung* 12', 'Hyper-V Virtual Ethernet Adapter']],
    ['other', ['Bluetooth Network Connection', 'Mobile', 'something0', 'Langaton verkkoyhteys']],
  ];
  for (const [type, names] of cases) it(type, () => { for (const name of names) expect(adapterType(name), name).toBe(type); });

  it('trusts the operating system over the name when it knows which ones are Wi-Fi', () => {
    expect(readAdapters({ en0: [v4('10.20.0.57')] }, new Set(['en0']))[0].type).toBe('wifi');
    expect(readAdapters({ en0: [v4('10.20.0.57')] })[0].type).toBe('wired');
    const text = ['', 'Hardware Port: Ethernet Adapter (en4)', 'Device: en4', 'Ethernet Address: 00:00:5e:00:53:04', '', 'Hardware Port: Wi-Fi', 'Device: en0', 'Ethernet Address: 00:00:5e:00:53:39', '', 'Hardware Port: Thunderbolt Bridge', 'Device: bridge0', 'Ethernet Address: 00:00:5e:00:53:05', '', 'VLAN Configurations', '==================='].join('\n');
    expect([...parseHardwarePorts(text)]).toEqual(['en0']);
    expect([...parseHardwarePorts('')]).toEqual([]);
  });
  it('knows a VPN or a virtual machine’s network by its hardware address or its driver, because Windows calls them all “Ethernet 2”', () => {
    const type = (mac: string, drivers?: Map<string, string>): string => readAdapters({ 'Ethernet 2': [v4('10.20.0.57', '255.255.255.0', mac)] }, undefined, drivers)[0].type;
    for (const mac of ['00:05:9A:3C:7A:00', '00:09:0f:aa:00:01', '02:50:41:00:00:01', '00:ff:5e:00:53:01', '02:05:85:7f:00:01']) expect(type(mac), mac).toBe('vpn');
    expect(type('0a:00:27:00:00:0b')).toBe('virtual');
    const text = [
      'Schnittstellenliste', ' 11...00 00 5e 00 53 39 ......Check Point Virtual Network Adapter For Endpoint VPN Client', '  7...00 00 5E 00 53 3A ......Example PCIe GbE Family Controller',
      '  4...00 00 5e 00 53 3b ......Microsoft Hyper-V Network Adapter', '  1...........................Software Loopback Interface 1',
    ].join('\r\n');
    const drivers = parseWindowsDrivers(text);
    expect([...drivers.keys()]).toEqual(['00:00:5e:00:53:39', '00:00:5e:00:53:3a', '00:00:5e:00:53:3b']);
    expect([...drivers.keys()].map((mac) => type(mac, drivers))).toEqual(['vpn', 'wired', 'wired']); // the last is an ordinary cable, inside a virtual machine
    expect([...parseWindowsDrivers('')]).toEqual([]);
  });
  it('treats an unknown adapter with no hardware address as a tunnel', () => {
    const [a, b] = readAdapters({ mystery0: [v4('100.101.102.103', '255.192.0.0', NONE)], other1: [v4('10.9.0.2')] });
    expect([a.type, isTunnel(a), b.type, isTunnel(b)]).toEqual(['vpn', true, 'other', false]);
  });
});

describe('networks this computer is on', () => {
  it('suggests the wired network with a way out, and lists the rest after it', () => {
    const list = choose({
      lo: [v4('127.0.0.1', '255.0.0.0', NONE, true)],
      docker0: [v4('172.17.0.1', '255.255.0.0')],
      wlan0: [v4('10.30.0.8')],
      tailscale0: [v4('100.101.102.103', '255.255.255.255', NONE)],
      eth0: [v4('10.20.0.57'), { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', mac: '00:00:5e:00:53:39', internal: false, family: 'IPv6', cidr: null, scopeid: 2 }],
    }, [way('10.20.0.1', 'eth0', 100), way('10.30.0.1', 'wlan0', 600)]);
    expect(list.map((n) => [n.adapter, n.type, n.cidr, n.gateway, n.size, n.suggested])).toEqual([
      ['eth0', 'wired', '10.20.0.0/24', '10.20.0.1', 254, true],
      ['wlan0', 'wifi', '10.30.0.0/24', '10.30.0.1', 254, false],
      ['docker0', 'virtual', '172.17.0.0/16', '', 65_534, false],
      ['tailscale0', 'vpn', '100.101.102.103/32', '', 1, false],
    ]);
  });
  it('lists a network once when two adapters are on it, wired first', () => {
    const list = choose({ wlan0: [v4('10.20.0.58')], eth0: [v4('10.20.0.57')] }, [way('10.20.0.1', 'wlan0')]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ adapter: 'eth0', type: 'wired', ip: '10.20.0.57', gateway: '10.20.0.1' });
  });
  it('prefers Wi-Fi with a way out over a cable that leads nowhere', () => {
    expect(choose({ eth0: [v4('10.20.0.57')], wlan0: [v4('10.30.0.8')] }, [way('10.30.0.1', 'wlan0')])[0]).toMatchObject({ adapter: 'wlan0', suggested: true });
  });
  it('still suggests the real network when a VPN is carrying everything', () => {
    expect(choose({ eth0: [v4('10.20.0.57')], tun0: [v4('10.8.0.2', '255.255.255.0', NONE)] }, [way('10.8.0.1', 'tun0')])[0]).toMatchObject({ adapter: 'eth0', suggested: true });
  });
  it('never suggests a VPN while there is a real network, even one with no way out of its own', () => {
    const vpn = { 'Ethernet 2': [v4('10.212.134.200', '255.255.255.0', '00:09:0f:aa:00:01')] };
    const through = { ip: '10.212.134.201', adapter: '', local: '10.212.134.200', metric: 1 };
    for (const name of ['Ethernet', 'Wi-Fi', 'Połączenie lokalne']) {
      expect(choose({ ...vpn, [name]: [v4('10.20.0.57')] }, [through, { ip: '10.20.0.1', adapter: '', local: '10.20.0.57', metric: 50 }]).map((n) => n.adapter), name).toEqual([name, 'Ethernet 2']);
      expect(choose({ ...vpn, [name]: [v4('10.20.0.57')] }, [through]).map((n) => n.adapter), name).toEqual([name, 'Ethernet 2']);
    }
  });
  it('goes by the route in use when two networks are otherwise alike', () => {
    const two = { Ethernet: [v4('192.168.1.7')], 'Ethernet 2': [v4('10.20.0.7')] };
    const routes = (one: number, other: number): Gateway[] => [{ ip: '192.168.1.1', adapter: '', local: '192.168.1.7', metric: one }, { ip: '10.20.0.1', adapter: '', local: '10.20.0.7', metric: other }];
    expect(choose(two, routes(5, 300))[0].adapter).toBe('Ethernet');
    expect(choose(two, routes(300, 5))[0].adapter).toBe('Ethernet 2');
    expect(choose(two)[0].adapter).toBe('Ethernet 2'); // nothing to go by, but the same every time
  });
  it('offers the part around this computer when a network is too big for one scan', () => {
    expect(choose({ eth0: [v4('10.55.3.7', '255.0.0.0')] }, [way('10.0.0.1', 'eth0')])).toEqual([
      { adapter: 'eth0', ip: '10.55.3.7', cidr: '10.55.3.0/24', gateway: '10.0.0.1', size: 254, type: 'wired', suggested: true },
    ]);
    expect(choose({ eth0: [v4('172.20.9.7', '255.255.0.0')] })[0].cidr).toBe('172.20.0.0/16'); // as big as a scan can be
  });
  it('matches Windows routes by this computer’s own address', () => {
    const list = choose({ 'vEthernet (WSL)': [v4('172.20.0.1', '255.255.240.0')], 'Wi-Fi': [v4('10.20.0.57')] }, [{ ip: '10.20.0.1', adapter: '', local: '10.20.0.57', metric: 25 }]);
    expect(list[0]).toMatchObject({ adapter: 'Wi-Fi', gateway: '10.20.0.1', suggested: true });
    expect(list[1]).toMatchObject({ type: 'virtual', gateway: '' });
  });
  it('picks a Hyper-V switch when that is where the real network lives', () => {
    expect(choose({ 'vEthernet (Default Switch)': [v4('172.20.0.1', '255.255.240.0')], 'vEthernet (External)': [v4('10.20.0.57')] }, [{ ip: '10.20.0.1', adapter: '', local: '10.20.0.57', metric: 25 }])[0]).toMatchObject({ cidr: '10.20.0.0/24', suggested: true });
    // Even beside a cable to the cameras, which leads nowhere else.
    expect(choose({ 'vEthernet (External)': [v4('10.20.0.57')], 'Ethernet 2': [v4('10.30.0.5')] }, [{ ip: '10.20.0.1', adapter: '', local: '10.20.0.57', metric: 25 }])[0]).toMatchObject({ cidr: '10.20.0.0/24', suggested: true });
  });
  it('marks a network where nobody hands out addresses, and only suggests it when there is nothing else', () => {
    const own = { eth0: [v4('169.254.7.9', '255.255.0.0')] };
    expect(choose(own)[0]).toMatchObject({ type: 'other', cidr: '169.254.0.0/16', suggested: true });
    expect(choose({ ...own, wlan0: [v4('10.30.0.8')] }).map((n) => [n.adapter, n.suggested])).toEqual([['wlan0', true], ['eth0', false]]);
  });
  it('only gives a network the router that is really on it', () => {
    const list = choose({ eth0: [v4('10.20.0.57'), v4('10.40.0.57')] }, [way('10.20.0.1', 'eth0')]);
    expect(list.map((n) => n.gateway)).toEqual(['10.20.0.1', '']);
  });
  it('copes with no networks, and with masks that make no sense', () => {
    expect(choose({})).toEqual([]);
    expect(choose({ lo: [v4('127.0.0.1', '255.0.0.0', NONE, true)], eth0: [v4('10.20.0.57', '255.0.255.0')] })).toEqual([]);
  });
});
