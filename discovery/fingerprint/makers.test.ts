import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { afterEach, describe, expect, it } from 'vitest';
import { makerOf, useMakers } from './makers.ts';
import { tidyMaker } from './tidy.ts';

const file = join(import.meta.dirname, 'makers.txt');

describe('makers from hardware addresses', () => {
  it('knows the common ones, whichever size of block they own', () => {
    expect(makerOf('24:a4:3c:00:00:01')).toBe('Ubiquiti');
    expect(makerOf('b8:27:eb:00:00:01')).toBe('Raspberry Pi');
    expect(makerOf('00:0c:29:00:00:01')).toBe('VMware');
    expect(makerOf('4c:5e:0c:00:00:01')).toBe('MikroTik');
    expect(makerOf('52:54:00:00:00:01')).toBe('QEMU');
    expect(makerOf('00:80:67:00:00:01')).toBe('Square D');
  });
  it('says nothing for unknown, invented or missing addresses', () => {
    expect(['', 'da:a1:19:00:00:01', '02:00:00:00:00:01', 'ff:ff:ff:ff:ff:ff'].map(makerOf)).toEqual(['', '', '', '']);
  });
  it('stays small and quick', async () => {
    expect((await stat(file)).size).toBeLessThan(1_500_000);
    makerOf('b8:27:eb:00:00:01');
    const start = performance.now();
    for (let i = 0; i < 100_000; i++) makerOf('b8:27:eb:00:00:01');
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('a list handed over as text', () => {
  afterEach(async () => useMakers(await readFile(file, 'utf8')));
  it('picks the smallest block that matches', () => {
    useMakers('# note\nBig\t00005e\nMiddle\t;00005e0\nSmall\t0c0c0c;;00005e005\nNobody\n');
    expect(['00:00:5e:00:53:01', '00:00:5e:01:00:01', '00:00:5e:f1:00:01', '0c:0c:0c:00:00:01'].map(makerOf)).toEqual(['Small', 'Middle', 'Big', 'Small']);
  });
  it('copes with an empty list', () => { useMakers(''); expect(makerOf('b8:27:eb:00:00:01')).toBe(''); });
});

describe('inside a single bundled file', () => {
  it('reads the list from beside the bundle, and does without when it is missing', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'farend-makers-'));
    try {
      const outfile = join(folder, 'bundle.mjs');
      await build({
        stdin: { contents: `import { makerOf } from ${JSON.stringify(join(import.meta.dirname, 'makers.ts'))}; console.log(JSON.stringify(makerOf('b8:27:eb:00:00:01')));`, resolveDir: folder },
        bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'silent',
      });
      const ask = async (): Promise<string> => JSON.parse((await promisify(execFile)(process.execPath, [outfile], { cwd: folder })).stdout) as string;
      expect(await ask()).toBe('');
      await copyFile(file, join(folder, 'makers.txt'));
      expect(await ask()).toBe('Raspberry Pi');
    } finally { await rm(folder, { recursive: true, force: true }); }
  });
});

describe('tidying company names', () => {
  const cases: [string, string][] = [
    ['Ubiquiti Inc', 'Ubiquiti'], ['Ubiquiti Networks Inc.', 'Ubiquiti'], ['HP Inc.', 'HP'], ['Hewlett Packard', 'HP'], ['Hewlett-Packard Company', 'HP'], ['Hewlett Packard Enterprise', 'HPE'],
    ['Cisco Systems, Inc', 'Cisco'], ['Cisco-Linksys, LLC', 'Linksys'], ['Cisco Meraki', 'Cisco Meraki'], ['TP-LINK TECHNOLOGIES CO.,LTD.', 'TP-Link'],
    ['Zhejiang Dahua Technology Co., Ltd.', 'Dahua'], ['Hangzhou Hikvision Digital Technology Co.,Ltd.', 'Hikvision'], ['Hon Hai Precision Ind. Co.,Ltd.', 'Foxconn'],
    ['YEALINK(XIAMEN) NETWORK TECHNOLOGY CO.,LTD.', 'Yealink'], ['Routerboard.com', 'MikroTik'], ['Seiko Epson Corporation', 'Epson'], ['AVM Audiovisuelles Marketing und Computersysteme GmbH', 'AVM'],
    ['Intelbras', 'Intelbras'], ['Intel Corporate', 'Intel'], ['SHENZHEN BILIAN ELECTRONIC CO.，LTD', 'Bilian Electronic'], ['Nokia Solutions and Networks GmbH & Co. KG', 'Nokia'],
    ['Peter Huber Kaeltemaschinenbau SE', 'Peter Huber Kaeltemaschinenbau'], ['NEC Platforms, Ltd.', 'NEC Platforms'], ['TATTILE SRL', 'Tattile'], ['Wilson Power Solution', 'Wilson Power Solution'],
    ['Shanghai Electronics Co., Ltd', 'Shanghai Electronics'], ['Co., Ltd.', 'Co'], ['', ''],
    ['Square Inc.', 'Square'], ['SQUARE D COMPANY', 'Square D'], ['PAX Computer Technology(Shenzhen) Ltd.', 'PAX'], ['Pax AB', 'Pax'], // switchgear and fans, not card terminals
  ];
  for (const [raw, tidy] of cases) it(`${raw || 'nothing'} becomes ${tidy || 'nothing'}`, () => expect(tidyMaker(raw)).toBe(tidy));
});
