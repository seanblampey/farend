import { describe, expect, it } from 'vitest';
import { GENERIC } from './generic.ts';
import { LIBRARY, findModel } from './index.ts';

const real = LIBRARY.filter((t) => !GENERIC.includes(t));

describe('finding a model from what a device calls itself', () => {
  const found = (maker: string, model: string) => findModel(maker, model)?.id ?? null;

  it('knows the codes UniFi gear reports', () => {
    expect(found('Ubiquiti', 'US8P60')).toBe('ubnt-us-8-60w');
    expect(found('Ubiquiti', 'USL24P')).toBe('ubnt-usw-24-poe');
    expect(found('Ubiquiti', 'UDMPRO')).toBe('ubnt-udm-pro');
    expect(found('Ubiquiti', 'UDRULT')).toBe('ubnt-ucg-ultra');
    expect(found('Ubiquiti', 'U7PRO')).toBe('ubnt-u7-pro');
    expect(found('Ubiquiti Inc', 'UAP6MP')).toBe('ubnt-u6-pro');
    expect(found('', 'USPM48P')).toBe('ubnt-usw-pro-max-48-poe');
  });

  it('knows UniFi recorders, storage and phones, and both colours of the same box', () => {
    expect(found('Ubiquiti', 'UNVR')).toBe('ubnt-unvr');
    expect(found('Ubiquiti', 'UNVR-G2')).toBe('ubnt-unvr-g2');
    expect(found('Ubiquiti', 'UNVRAI8')).toBe('ubnt-unvr-g2-pro');
    expect(found('Ubiquiti', 'UNASPRO')).toBe('ubnt-unas-pro');
    expect(found('Ubiquiti', 'UNAS-Pro-8')).toBe('ubnt-unas-pro-8');
    expect(found('Ubiquiti', 'UNAS2B')).toBe('ubnt-unas-2');
    expect(found('Ubiquiti', 'UNAS-2-W')).toBe('ubnt-unas-2');
    expect(found('Ubiquiti', 'UCKG2')).toBe('ubnt-uck-g2');
    expect(found('Ubiquiti', 'UTP-Touch-White')).toBe('ubnt-utp-touch');
    expect(found('Ubiquiti', 'UNAS')).toBeNull();
  });

  it('tells the newest UniFi switches and access points apart', () => {
    expect(found('Ubiquiti', 'USWED45')).toBe('ubnt-usw-pro-xg-24');
    expect(found('Ubiquiti', 'USW Pro XG 24 PoE')).toBe('ubnt-usw-pro-xg-24-poe');
    expect(found('Ubiquiti', 'USWED72')).toBe('ubnt-usw-pro-hd-24-poe');
    expect(found('Ubiquiti', 'US48P750')).toBe('ubnt-us-48-750w');
    expect(found('Ubiquiti', 'UAPA6A4')).toBe('ubnt-u7-pro-xgs');
    expect(found('Ubiquiti', 'U7-Pro-Outdoor-AU')).toBe('ubnt-u7-pro-outdoor');
    expect(found('Ubiquiti', 'U7MSH')).toBe('ubnt-uap-ac-mesh');
    expect(found('Ubiquiti', 'UAP-AC-M-PRO')).toBe('ubnt-uap-ac-mesh-pro');
    expect(found('Ubiquiti', 'UDM-Beast')).toBe('ubnt-udm-beast');
  });

  it('ignores case, spaces, dashes and the name of the maker', () => {
    expect(found('Ubiquiti', 'USW-24-PoE')).toBe('ubnt-usw-24-poe');
    expect(found('', 'usw 24 poe')).toBe('ubnt-usw-24-poe');
    expect(found('Ubiquiti Networks', 'UniFi USW-24-POE')).toBe('ubnt-usw-24-poe');
    expect(found('', 'UCG Ultra')).toBe('ubnt-ucg-ultra');
    expect(found('Ubiquiti', 'USW-Pro-24-PoE-EU')).toBe('ubnt-usw-pro-24-poe');
    expect(found('Ubiquiti', 'USW-24-PoE, 6.6.61, Linux 3.6.5')).toBe('ubnt-usw-24-poe');
  });

  it('knows order codes, and the Wi-Fi version of a box with the same sockets', () => {
    expect(found('Fortinet, Inc.', 'FGT60F')).toBe('fortinet-60f');
    expect(found('', 'FortiGate-61F')).toBe('fortinet-60f');
    expect(found('Fortinet', 'FortiWiFi 40F')).toBe('fortinet-40f');
    expect(found('Sophos Ltd', 'XGS116w')).toBe('sophos-xgs-116');
    expect(found('SonicWall', 'TZ 370W')).toBe('sonicwall-tz370');
    expect(found('Cisco Meraki', 'MX68CW')).toBe('meraki-mx68');
    expect(found('Cisco Meraki', 'Meraki MS120-24P Cloud Managed Switch')).toBe('meraki-ms120-24p');
  });

  it('reads the long descriptions Cisco gear gives over the network', () => {
    expect(found('', 'Cisco CBS350-24P-4G')).toBe('cisco-cbs350-24p-4g');
    expect(found('Cisco Systems, Inc.', 'CBS350-24P-4G 24-Port Gigabit PoE Managed Switch')).toBe('cisco-cbs350-24p-4g');
    expect(found('Cisco', 'Cisco Catalyst 1300 Series Managed Switch, 24-port GE, PoE, 4x1G SFP (C1300-24P-4G)')).toBe('cisco-c1300-24p-4g');
    expect(found('Cisco', 'cisco C9300-48P-A')).toBe('cisco-c9300-48p');
    expect(found('Cisco', 'C9200L-24P-4X-E')).toBe('cisco-c9200l-24p-4x');
    expect(found('Cisco', 'CBS350-24P')).toBeNull(); // could have either kind of uplink
  });

  it('reads the order code and name that Aruba switches give together', () => {
    expect(found('Hewlett Packard', 'HP J9773A 2530-24G-PoEP Switch, revision YA.15.12.0007, ROM YA.15.06')).toBe('aruba-2530-24g-poe');
    expect(found('', 'Aruba JL253A 2930F-24G-4SFP+ Switch, revision WC.16.10.0009')).toBe('aruba-2930f-24g-4sfp-plus');
    expect(found('', 'Aruba Instant On 1930 24G 4SFP/SFP+ Switch JL682A, InstantOn_1930_2.5.0')).toBe('aruba-1930-24g');
    expect(found('Hewlett Packard Enterprise', 'JL677A PL.10.07.0021')).toBe('aruba-6100-24g-poe');
    expect(found('', 'Aruba JL253A 2930F-48G-4SFP+ Switch')).toBeNull(); // the code and the name disagree
  });

  it('knows the order codes and descriptions of Juniper and Ruckus switches', () => {
    expect(found('Juniper Networks', 'Juniper Networks, Inc. ex2300-24p Ethernet Switch, kernel JUNOS 18.2R3-S2.9')).toBe('juniper-ex2300-24p');
    expect(found('', 'EX2300-48T-VC')).toBe('juniper-ex2300-48t');
    expect(found('Juniper', 'ex2300-c-12p')).toBe('juniper-ex2300-c-12p');
    expect(found('Ruckus Wireless', 'ICX7150-24P-4X1G')).toBe('ruckus-icx7150-24p');
    expect(found('', 'Ruckus ICX 7150-48PF')).toBe('ruckus-icx7150-48p');
    expect(found('Ruckus', 'ICX7150-48ZP')).toBeNull(); // half its ports are faster, so it is another switch
  });

  it('knows Netgear names, order codes and later hardware versions', () => {
    expect(found('NETGEAR', 'GS724Tv4 ProSafe 24-port Gigabit Ethernet Smart Switch, 6.3.0.9, B1.0.0.4')).toBe('netgear-gs724t');
    expect(found('NETGEAR', 'GS108v4')).toBe('netgear-gs108');
    expect(found('', 'M4250-26G4F-PoE++')).toBe('netgear-m4250-26g4f-poe-plus-plus');
    expect(found('', 'Netgear GSM4212P')).toBe('netgear-m4250-10g2f-poe-plus');
    expect(found('NETGEAR', 'GS108PEv3')).toBeNull(); // half its jacks give power, so it is another switch
  });

  it('knows TP-Link and MikroTik gear by its new, old and short names', () => {
    expect(found('TP-LINK TECHNOLOGIES CO.,LTD.', 'JetStream 28-Port Gigabit Smart Switch with 24-Port PoE+, TL-SG2428P')).toBe('tplink-sg2428p');
    expect(found('', 'TP-Link ER605 v2.0')).toBe('tplink-er605');
    expect(found('Routerboard.com', 'RouterOS CRS326-24G-2S+')).toBe('mikrotik-crs326-24g-2s');
    expect(found('MikroTik', 'RB4011iGS+')).toBe('mikrotik-rb4011');
    expect(found('MikroTik', 'RB4011')).toBe('mikrotik-rb4011');
    expect(found('', 'RB750Gr3')).toBe('mikrotik-hex');
    expect(found('MikroTik', 'hEX S')).toBe('mikrotik-hex-s');
    expect(found('MikroTik', 'CRS326-24S+2Q+RM')).toBeNull(); // same number, but made for fibre
  });

  it('knows D-Link and Dell switches from how they describe themselves', () => {
    expect(found('D-Link Corporation', 'DGS-1210-28P 6.20.007')).toBe('dlink-dgs-1210-28p');
    expect(found('', 'DLink DGS-1100-08V2')).toBe('dlink-dgs-1100-08v2');
    expect(found('D-Link', 'DGS-1210-28/ME')).toBeNull(); // a different switch, made for internet providers
    expect(found('Dell Inc.', 'Dell Networking N1524P, 6.3.2.9, Linux 3.6.5-601ddeab')).toBe('dell-n1524p');
    expect(found('', 'Dell EMC Networking N2248PX-ON, 6.7.1.9, Linux 4.14.174')).toBe('dell-n2248px-on');
  });

  it('knows storage boxes, and that a plus on the end makes it another model', () => {
    expect(found('Synology Incorporated', 'DS923+')).toBe('synology-ds923-plus');
    expect(found('', 'Synology DiskStation DS223')).toBe('synology-ds223');
    expect(found('Synology', 'DS223j')).toBe('synology-ds223j');
    expect(found('', 'RackStation RS1221RP+')).toBe('synology-rs1221rp-plus');
    expect(found('Synology', 'DS923')).toBeNull();
    expect(found('QNAP Systems, Inc.', 'Linux TS-464 5.1.0')).toBe('qnap-ts-464');
    expect(found('', 'QNAP TS-473A-8G')).toBe('qnap-ts-473a'); // the memory size does not change the box
    expect(found('QNAP', 'TS-464U')).toBe('qnap-ts-464u');
    expect(found('QNAP', 'TS-X64')).toBeNull(); // the whole range at once
  });

  it('knows servers by name', () => {
    expect(found('Dell Inc.', 'PowerEdge R650')).toBe('dell-r650');
    expect(found('', 'PowerEdge R650xs')).toBe('dell-r650xs');
    expect(found('Hewlett Packard Enterprise', 'ProLiant DL360 Gen10')).toBe('hpe-dl360-gen10');
    expect(found('HPE', 'ProLiant MicroServer Gen10 Plus v2')).toBe('hpe-microserver-gen10-plus-v2');
    expect(found('HPE', 'ProLiant DL360 Gen10 Plus')).toBeNull(); // no network jacks of its own, so it is another server
    expect(found('', 'R650')).toBeNull();
  });

  it('knows battery backups and power strips by their order codes', () => {
    expect(found('APC', 'SMT1500RMI2UC')).toBe('apc-smt1500rmi2uc');
    expect(found('', 'APC Smart-UPS SMT3000RMI2UC')).toBe('apc-smt3000rmi2uc');
    expect(found('Schneider Electric', 'SRT2200RMXLI-NC')).toBe('apc-srt2200rmxli-nc');
    expect(found('American Power Conversion', 'AP7920B')).toBe('apc-ap7920b');
    expect(found('APC', 'Smart-UPS 1500')).toBeNull(); // could be any of a dozen
    expect(found('Cyber Power Systems', 'PR1500ERT2U')).toBe('cyberpower-pr1500ert2u');
    expect(found('', 'CyberPower OR1000ERM1U')).toBe('cyberpower-or1000erm1u-au');
  });

  it('knows camera recorders, with or without the letters Dahua puts in front', () => {
    expect(found('Hangzhou Hikvision Digital Technology Co.,Ltd.', 'DS-7608NI-I2/8P')).toBe('hikvision-ds-7608ni-i2-8p');
    expect(found('', 'HIKVISION DS-7616NI-I2/16P(C)')).toBe('hikvision-ds-7616ni-i2-16p');
    expect(found('Hikvision', 'DS-7616NI-I2')).toBe('hikvision-ds-7616ni-i2');
    expect(found('Hikvision', 'DS-7616NXI-I2/16P/S')).toBe('hikvision-ds-7616nxi-i2-16p-s');
    expect(found('Hikvision', 'DS-7608NI-I2/16P')).toBeNull(); // no such thing
    expect(found('Zhejiang Dahua Technology Co., Ltd.', 'DHI-NVR4216-16P-4KS2/L')).toBe('dahua-nvr4216-16p-4ks2-l');
    expect(found('Dahua', 'NVR4104HS-P-4KS2')).toBe('dahua-nvr4104hs-p-4ks2');
    expect(found('Dahua', 'NVR4216-16P')).toBeNull(); // sold in several versions
  });

  it('knows phones by the short name on the screen, once it is sure who made them', () => {
    expect(found('YEALINK(XIAMEN) NETWORK TECHNOLOGY CO.,LTD.', 'SIP-T54W')).toBe('yealink-sip-t54w');
    expect(found('', 'Yealink SIP-T46U 108.86.0.20')).toBe('yealink-sip-t46u');
    expect(found('Yealink', 'T43U')).toBe('yealink-sip-t43u');
    expect(found('Yealink', 'T53')).toBe('yealink-sip-t53w'); // the same phone without Wi-Fi
    expect(found('', 'T54W')).toBeNull();
    expect(found('Yealink', 'T54')).toBeNull();
  });

  it('knows nbn boxes', () => {
    expect(found('nbn', 'Fibre connection box with 4 ports')).toBe('nbn-fibre-box-4-port');
    expect(found('', 'nbn fibre connection box with 1 port')).toBe('nbn-fibre-box-1-port');
    expect(found('nbn', 'Fibre connection box')).toBeNull();
  });

  it('needs to know the maker before it trusts a short name', () => {
    expect(found('WatchGuard Technologies, Inc.', 'T40')).toBe('watchguard-t40');
    expect(found('', 'Firebox T40-W')).toBe('watchguard-t40');
    expect(found('', 'T40')).toBeNull(); // could be anyone's
    expect(found('Yealink', 'T40')).toBeNull();
  });

  it('keeps models apart when one name is the start of another', () => {
    expect(found('Ubiquiti', 'USW-24')).toBe('ubnt-usw-24');
    expect(found('Ubiquiti', 'USW-Pro-24')).toBe('ubnt-usw-pro-24');
    expect(found('Ubiquiti', 'USW-Pro-Max-24')).toBe('ubnt-usw-pro-max-24');
    expect(found('Ubiquiti', 'U6+')).toBe('ubnt-u6-plus');
    expect(found('Ubiquiti', 'U6-Pro')).toBe('ubnt-u6-pro');
    expect(found('Ubiquiti', 'U7LR')).toBe('ubnt-uap-ac-lr'); // the code an AC LR reports
    expect(found('Ubiquiti', 'U7-LR')).toBe('ubnt-u7-lr'); // a different, newer access point
    expect(found('Ubiquiti', 'U7IW')).toBe('ubnt-uap-ac-iw');
    expect(found('Ubiquiti', 'U7-IW')).toBe('ubnt-u7-iw');
  });

  it('says it does not know rather than guess', () => {
    for (const [maker, model] of [['', ''], ['Ubiquiti', ''], ['Ubiquiti', 'USW'], ['Ubiquiti', 'USW-Pro'], ['Ubiquiti', 'USW-24-PoE-Gen9'], ['Ubiquiti', 'Switch'],
      ['Cisco', 'WS-C2960X-24PS-L'], ['Acme', 'Thing 3000'], ['', '24'], ['Netgear', 'UDMPRO']]) {
      expect(found(maker, model), `${maker} ${model}`).toBeNull();
    }
  });

  it('finds every model by the name printed on it', () => {
    for (const t of real) {
      expect(found(t.maker, t.model), t.model).toBe(t.id);
      expect(found('', `${t.maker} ${t.model}`), t.model).toBe(t.id);
    }
  });
});
