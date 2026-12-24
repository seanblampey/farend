import { describe, expect, it } from 'vitest';
import { cablesToCsv, devicesToCsv } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { applyOps } from '../ops.ts';
import type { Op } from '../schema.ts';
import { load, wired } from './test-kit.ts';

const site = demoSite();

describe('writing spreadsheets', () => {
  it('writes files a spreadsheet opens cleanly: BOM, CRLF, plain headings', () => {
    const text = cablesToCsv(site);
    expect(text.startsWith('\uFEFFFrom device,From port,To device,To port,Label,Type,Colour,Length (m),Speed,Power (W),VLAN,Status,Flagged because,Notes,From place,To place\r\n')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(text.split('\r\n').length).toBe(site.cables.length + 2);
    expect(text).toContain('Core switch,17,Patch panel A,17,A-17,Cat 6,Yellow,0.5,1 Gb,11.4,,Confirmed,,,"Main rack, unit 22","Main rack, unit 24"\r\n');
    expect(text).toContain('Patch panel A,17 back,Taproom access point,LAN,A-17,Cat 6,Blue,26,,,,Confirmed,,,"Main rack, unit 24","Taproom, Ceiling, above the bar"\r\n');
    expect(text).toContain('Fibre box,Fibre,Internet,,STREET FIBRE,"Fibre, single-mode",Yellow,40,,,,Confirmed,,,"Main rack, unit 16","Fibre to the premises, 250/100"\r\n');
  });
  it('leaves the cell empty where nobody has said, and reads that back as nobody having said', () => {
    const bare = applyOps(site, [{ op: 'cable.update', id: 'lead-core-17', patch: { kind: 'unknown', color: null } }]).site;
    const text = cablesToCsv(bare);
    expect(text).toContain('Core switch,17,Patch panel A,17,A-17,,,0.5,1 Gb,11.4,,Confirmed,,,"Main rack, unit 22","Main rack, unit 24"\r\n');
    expect(load({ ...bare, cables: [] }, text).site.cables.find((c) => c.label === 'A-17' && c.meters === 0.5)).toMatchObject({ kind: 'unknown', color: null });
    expect(load(bare, text).plan).toMatchObject({ ops: [], problems: [] });
  });
  it('lists every device with its details in words', () => {
    const rows = devicesToCsv(site).split('\r\n');
    expect(rows[0]).toBe('\uFEFFName,Kind,Maker,Model,Place,Status,Flagged because,IP,Hardware address (MAC),Hostname,Serial number,Asset tag,Firmware,Web page,Notes');
    expect(rows.length).toBe(site.devices.length + 2);
    expect(rows).toContain('Core switch,Switch,,48-port PoE switch,"Main rack, unit 22",Confirmed,,10.20.0.2,00:00:5e:00:53:01,sbc-core,SAMPLE-CORE-01,,7.1.66,https://10.20.0.2,');
    expect(rows.find((r) => r.startsWith('Car park camera'))).toContain(',Flagged,Drops out when it rains. Check the pole joint.,');
  });
  it('quotes what needs quoting, and never lets a cell run as a formula', () => {
    const nasty = ['=HYPERLINK("http://example.com","Click")', '+61 400 000 000', '-1', '@SUM(A1)', '\tTab first', '\rReturn first', '\nLine first', "'=already quoted", 'He said "no", twice;\nand left', ' space first'];
    const odd = applyOps(site, nasty.map((notes, i): Op => ({ op: 'cable.update', id: site.cables[i].id, patch: { notes } }))).site;
    const named2 = applyOps(odd, [{ op: 'device.update', id: 'core', patch: { name: '=1+1' } }]).site;
    for (const text of [cablesToCsv(named2), devicesToCsv(named2)]) {
      // Take the file apart the way a spreadsheet would, and look at how each cell starts.
      const cells = [...text.slice(1).matchAll(/(?:^|,|\r\n)(?:"((?:[^"]|"")*)"|([^",\r\n]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"'));
      expect(cells.filter((c) => /^[=+\-@\t\r\n]/.test(c))).toEqual([]);
      expect(cells).toContain("'=1+1");
    }
    expect(cablesToCsv(named2)).toContain('"He said ""no"", twice;\nand left"');
    const back = load({ ...named2, cables: [] }, cablesToCsv(named2));
    expect(back.plan.problems).toEqual([]);
    expect(back.site.cables.map((c) => c.notes).slice(0, nasty.length)).toEqual(nasty.map((n) => n.replace(/\r/g, '\n')));
  });
  it('never makes a live cell, even where the file is split at semicolons', () => {
    // In much of Europe Excel splits a .csv file at semicolons, whatever really separates its cells.
    const names = ['Printer;=2+3;', 'a;b;-1', 'x; =1+1', 'x;"=1+1"', "x;'=1+1", 'x;\t@SUM(A1)', 'x;＝1+1', 'plain; and simple', "it's; fine", ';+61 400', 'x;;=1'];
    const notes = ['first\n=1+1', 'two\r\n+3', '- one\n- two', '=1;=2\n=3', "'\n'=4"];
    const odd = applyOps(site, [
      ...names.map((name, i): Op => ({ op: 'device.update', id: site.devices[i].id, patch: { name } })),
      ...notes.map((n, i): Op => ({ op: 'cable.update', id: site.cables[i].id, patch: { notes: n, label: `L${i};=9` } })),
    ]).site;
    for (const text of [cablesToCsv(odd), devicesToCsv(odd)]) for (const separator of [',', ';', '\t']) {
      // Quotes only count at the start of a cell, the way a spreadsheet reads them.
      const cells: string[] = [];
      for (let i = 1; i < text.length;) {
        let cell = '';
        if (text[i] === '"') {
          for (i++; i < text.length && (text[i] !== '"' || text[i + 1] === '"'); i++) { if (text[i] === '"') i++; cell += text[i]; }
          i++;
        }
        while (i < text.length && text[i] !== separator && text[i] !== '\r' && text[i] !== '\n') cell += text[i++];
        cells.push(cell);
        i += text.startsWith('\r\n', i) ? 2 : 1;
      }
      expect(cells.filter((c) => /^\s*[=+\-@＝＋－＠]/.test(c)), JSON.stringify(separator)).toEqual([]);
    }
    const back = load({ ...odd, cables: [] }, cablesToCsv(odd));
    expect(back.plan.problems).toEqual([]);
    expect(back.site.cables.slice(0, notes.length).map((c) => [c.notes, c.label])).toEqual(notes.map((n, i) => [n.replace(/\r\n/g, '\n'), `L${i};=9`]));
    expect(wired(back.site)).toEqual(wired(odd));
  });
});
