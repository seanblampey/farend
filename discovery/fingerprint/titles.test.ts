import { describe, expect, it } from 'vitest';
import { modelInTitle, nameInTitle, saysNothing } from './titles.ts';

describe('finding a name in the title of a web page', () => {
  const cases: [title: string, maker: string, model: string, name: string][] = [
    // The device's own name, beside the name of the software.
    ['vm-1 - Proxmox Virtual Environment', 'Dell', '', 'vm-1'],
    ['files - Synology DiskStation', 'Synology', '', 'files'],
    ['sbc-nas - Synology NAS', 'Synology', 'DS920+', 'sbc-nas'],
    ['attic - LuCI', 'TP-Link', '', 'attic'],
    ['fw.brewery.example - Login', '', '', 'fw.brewery.example'],
    ['Login | Cellar gateway', 'Netgear', '', 'Cellar gateway'],
    ['Intranet', 'HPE', '', 'Intranet'],
    ['S7-1200 station', 'Siemens', '', 'S7-1200 station'],
    ['AXIS Camera 3', 'Axis', '', 'AXIS Camera 3'],
    ['Warehouse - Line 2 - Live view', '', '', 'Warehouse - Line 2 - Live view'],
    // What it is, not what it is called.
    ['APC | Log On', 'APC', '', ''],
    ['AXIS', 'Axis', '', ''],
    ['AXIS A1001', 'Axis', '', ''],
    ['AXIS P3245-LV Network Camera', 'Axis', '', ''],
    ['Yealink T46U Phone', 'Yealink', 'T46U', ''],
    ['Yealink T46U Phone', 'Yealink', '', ''],
    ['Brother HL-L2350DW series', 'Brother', 'HL-L2350DW series', ''],
    ['HP LaserJet Pro M404n - Status', 'HP', '', ''],
    ['Netgear Router Login', 'Netgear', '', ''],
    ['Example Jet 4000', '', 'Example Jet 4000', ''],
    ['UniFi OS', 'Ubiquiti', 'UDM-Pro', ''],
    ['Aruba Instant On', 'HPE', '', ''],
    ['OpenWrt - LuCI', '', '', ''],
    ['Sign in to your account', '', '', ''],
    // Something a person installed is a fair thing to call the computer it is on, when there is nothing else.
    ['Home Assistant', 'Raspberry Pi', '', 'Home Assistant'],
    ['TrueNAS - 10.20.0.5', 'Supermicro', '', 'TrueNAS'],
    ['Login - Pi-hole', '', '', 'Pi-hole'],
    ['attic-pi - Home Assistant', '', '', 'attic-pi'],
    ['', 'HP', '', ''],
  ];
  for (const [title, maker, model, name] of cases) it(`${title || 'nothing'} from ${maker || 'nobody in particular'}`, () => expect(nameInTitle(title, maker, model)).toBe(name));
});

describe('finding a model in what a web page says', () => {
  it('needs the maker beside it', () => {
    const cases: [string, string, string][] = [
      ['NETGEAR GS110TP', 'Netgear', 'GS110TP'], ['Netgear Router Login', 'Netgear', ''], ['My blog', 'Netgear', ''], ['Netgear', 'Netgear', ''], ['anything 42', '', ''],
      ['HP LaserJet Pro M404n - Status', 'HP', 'LaserJet Pro M404n'], ['HP Color LaserJet MFP M281fdw', 'HP', 'Color LaserJet MFP M281fdw'],
      ['AXIS P3245-LV Network Camera', 'Axis', 'P3245-LV'], ['ASUS Wireless Router RT-AX88U - General', 'Asus', 'RT-AX88U'], ['TP-LINK Wireless N Router WR841N', 'TP-Link', 'WR841N'],
      ['NETGEAR GS110TP Web Management v2', 'Netgear', 'GS110TP'], ['AXIS Camera 3', 'Axis', ''], // the third one, not a model
      ['HP HTTP Server; HP ENVY 4520 series - F0V63A; Serial Number: SAMPLE; Built: Wed', 'HP', 'ENVY 4520'],
      ['ASUS RT-AX88U UPnP/1.1 MiniUPnPd/2.2', 'Asus', 'RT-AX88U'], ['Synology/DSM/7.2', 'Synology', ''], ['SSH-2.0-Cisco-1.25', 'Cisco', ''],
      ['Shopping 4000', 'HP', ''], // the letters of a maker inside another word are not the maker
    ];
    for (const [title, maker, model] of cases) expect(modelInTitle(title, maker), title).toBe(model);
  });
});

it('knows an empty title when it sees one', () => {
  for (const t of ['index', 'Login', 'Log On', 'WEB SERVICE', '404 Not Found', 'Please sign in', 'Dashboard', '10.20.0.5']) expect(saysNothing(t), t).toBe(true);
  for (const t of ['Cellar gateway', 'Home Assistant', 'Loginov family']) expect(saysNothing(t), t).toBe(false);
});
