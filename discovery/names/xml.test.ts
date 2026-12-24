import { describe, expect, it } from 'vitest';
import { clue, pageLink } from './clues.ts';
import { first, leaves } from './xml.ts';

describe('reading XML from devices', () => {
  it('finds text by tag, whatever the prefix', () => {
    const list = leaves('<?xml version="1.0"?><s:Env xmlns:s="x"><s:Body><wsd:Types>dn:NetworkVideoTransmitter  tds:Device</wsd:Types><a/><b x="1">Tom &amp; Jerry&#39;s &#x1F4F7;</b></s:Body></s:Env>');
    expect(first(list, 'Types')).toBe('dn:NetworkVideoTransmitter  tds:Device');
    expect(first(list, 'b')).toBe('Tom & Jerry\'s 📷');
    expect(first(list, 'missing')).toBe('');
    expect(list[0].inside).toEqual(['Env', 'Body']);
  });
  it('reads CDATA, and steps over comments and DOCTYPE', () => {
    expect(first(leaves('<!DOCTYPE x><r><!-- <n>no</n> --><n><![CDATA[a <b> & c]]></n></r>'), 'n')).toBe('a <b> & c');
  });
  it('keeps the first of several', () => {
    const list = leaves('<device><friendlyName>Hub</friendlyName><deviceList><device><friendlyName>Part</friendlyName></device></deviceList></device>');
    expect(first(list, 'friendlyName')).toBe('Hub');
    expect(list.filter((l) => l.tag === 'friendlyName').map((l) => l.inside.length)).toEqual([1, 3]);
  });
  it('cuts endless text short, with more room for a list', () => {
    const list = leaves(`<name>${'x'.repeat(9000)}</name>`);
    expect([first(list, 'name').length, first(list, 'name', 4000).length]).toEqual([300, 4000]);
  });
  it('is quick and calm about broken, endless and hostile input', () => {
    for (const x of ['', '<', '<a', '<a>', '</a></a>', '<a><b>text', '&&&&', '<![CDATA[', '<!--', '<a>&bogus;&#0;&#x110000;</a>', `${'<a>'.repeat(50_000)}deep`, '<!ENTITY x SYSTEM "file:///etc/passwd"><a>&x;</a>', '<a>'.concat('&amp;'.repeat(100_000), '</a>')]) {
      const start = performance.now();
      expect(Array.isArray(leaves(x))).toBe(true);
      expect(performance.now() - start).toBeLessThan(300);
    }
    expect(first(leaves('<!ENTITY x SYSTEM "file:///etc/passwd"><a>&x;</a>'), 'a')).toBe('&x;');
    expect(leaves('<a>1</a>'.repeat(5000))).toHaveLength(2000);
  });
});

describe('building a clue', () => {
  it('cleans everything and keeps only sensible hardware addresses', () => {
    const c = clue('10.20.0.9', 'upnp', { name: ' Office\u0000printer ', maker: 'Brother Industries, Ltd.', mac: '00-00-5E-00-53-09', offers: ['a', 'a', ''], services: [{ port: 0, proto: 'tcp', name: 'x', detail: '' }, { port: 80, proto: 'tcp', name: 'Web page', detail: 'a\nb' }] });
    expect(c).toMatchObject({ name: 'Office printer', maker: 'Brother', mac: '00:00:5e:00:53:09', offers: ['a'], services: [{ port: 80, detail: 'a b' }] });
    expect(['00:00:00:00:00:00', 'ff:ff:ff:ff:ff:ff', '01:00:5e:00:00:01', 'rubbish', ''].map((mac) => clue('', 'dns', { mac }).mac)).toEqual(['', '', '', '', '']);
  });
  it('only ever makes links to the device itself', () => {
    expect([pageLink('10.20.0.9', 80), pageLink('10.20.0.9', 443, true), pageLink('10.20.0.9', 8443, true, '/admin/'), pageLink('10.20.0.9', 80, false, '//evil.example/')]).toEqual(['http://10.20.0.9/', 'https://10.20.0.9/', 'https://10.20.0.9:8443/admin/', 'http://10.20.0.9//evil.example/']);
    expect([pageLink('10.20.0.9', 80, false, '/<script>'), pageLink('10.20.0.9', 9100)]).toEqual(['http://10.20.0.9/', '']);
  });
});
