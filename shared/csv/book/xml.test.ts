import { describe, expect, it } from 'vitest';
import { readXml, textOf, unescape } from './xml.ts';

/** What was read, as one line: '<row r=1>' for a tag, '</row>' for its end and the text as it is. */
function told(xml: string, attributes: string[] = []): string {
  let out = '';
  readXml(xml, { open: (t) => { out += `<${t.name}${attributes.map((a) => (t.get(a) ? ` ${a}=${t.get(a)}` : '')).join('')}>`; }, close: (name) => { out += `</${name}>`; }, text: (s) => { out += s; } });
  return out;
}
const whyNot = (xml: string): string => { try { told(xml); return 'fine'; } catch (e) { return String((e as { why?: string }).why ?? e); } };

describe('reading XML', () => {
  it('reads tags, attributes and text', () => {
    expect(told('<?xml version="1.0"?>\n<a><b r="1" s=\'2\'>Hi</b><c/></a>', ['r', 's'])).toBe('\n<a><b r=1 s=2>Hi</b><c></c></a>');
    expect(told('<a\n  r = "1"\n/>', ['r'])).toBe('<a r=1></a>');
  });
  it('leaves off prefixes, whichever ones a program likes', () => expect(told('<x:row xmlns:x="u" x:r="7"><x:c r="A7"/></x:row>', ['r'])).toBe('<row r=7><c r=A7></c></row>'));
  it('reads a sign inside quotes as part of what is quoted', () => expect(told('<sheet name="Rack > 1 / 2" r="3"/>', ['name', 'r'])).toBe('<sheet name=Rack > 1 / 2 r=3></sheet>'));
  it('reads text that is marked as it is, and leaves out comments', () => expect(told('<t>a<!-- <b> --><![CDATA[<b> & c]]></t>')).toBe('<t>a<b> & c</t>'));
  it('knows the plain signs and characters by number', () => {
    expect(unescape('R&amp;D &lt;1&gt; &quot;x&quot; &apos;y&apos; caf&#233; &#x1F37A;')).toBe('R&D <1> "x" \'y\' café 🍺');
    expect(unescape('a &nbsp; b & c &#0; &#xD800; &#x110000;')).toBe('a &nbsp; b & c   ');
    expect(unescape('&amp;lt;')).toBe('&lt;');
  });
  it('has no time for a file that brings its own entities', () => {
    expect(whyNot('<!DOCTYPE lolz [<!ENTITY a "ha"><!ENTITY b "&a;&a;&a;">]><t>&b;</t>')).toBe('damaged');
    expect(whyNot('<!DOCTYPE t SYSTEM "file:///etc/passwd"><t/>')).toBe('damaged');
    expect(told('<t>&b;</t>')).toBe('<t>&b;</t>');
  });
  it.each(['<a>', '<a></b>', '<a', '<a b="1', '</a>', '<a><!-- ', '<a><![CDATA[x', '<>', '<a></a></a>', '<a><', '<a>'.repeat(300) + '</a>'.repeat(300)])('says that %j is damaged', (xml) => expect(whyNot(xml)).toBe('damaged'));
  it('is damaged wherever it is cut off', () => {
    const whole = '<?xml version="1.0"?><a r="1"><b>Hi &amp; bye</b><!-- x --><c/></a>';
    for (let i = 22; i < whole.length; i++) expect(whyNot(whole.slice(0, i)), whole.slice(0, i)).toBe('damaged');
  });
  it('stops when it is told that there is enough', () => {
    let rows = 0;
    readXml(`<a>${'<row/>'.repeat(3)}<row></row>${'<row></row>'.repeat(50)}`, { open: () => {}, text: () => {}, close: (name) => { if (name === 'row') rows++; }, done: () => rows >= 10 });
    expect(rows).toBe(10);
  });
  it('is not slowed down by a file made to be slow', () => {
    const started = performance.now();
    for (const slow of [`<a ${'b="1" '.repeat(100_000)}/>`, `<a ${' '.repeat(300_000)}/>`, `<a ${'b'.repeat(300_000)}/>`, `<a ${'b='.repeat(150_000)}/>`, `<a>${'&#1'.repeat(100_000)}</a>`, `<a>${'<'.repeat(100_000)}`]) {
      try { readXml(slow, { open: (t) => void t.get('zz'), close: () => {}, text: () => {} }); } catch { /* It may well be damaged. */ }
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('the letters of a file', () => {
  it('reads UTF-8, both kinds of wide letters and an older table when the file says so', () => {
    const xml = '<t>Café Größe</t>';
    const wide = (big: boolean): Uint8Array => { const s = `\ufeff${xml}`; const view = new DataView(new ArrayBuffer(s.length * 2)); [...s].forEach((c, i) => view.setUint16(i * 2, c.charCodeAt(0), !big)); return new Uint8Array(view.buffer); };
    expect(textOf(new TextEncoder().encode(xml))).toBe(xml);
    expect(textOf(wide(false))).toBe(xml);
    expect(textOf(wide(true))).toBe(xml);
    const old = `<?xml version="1.0" encoding="ISO-8859-1"?>${xml}`;
    expect(textOf(Uint8Array.from(old, (c) => c.charCodeAt(0)))).toBe(old);
  });
});
