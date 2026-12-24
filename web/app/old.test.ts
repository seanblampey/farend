// The script that runs before the website, in browsers that would only manage half of it.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const script = readFileSync(new URL('../public/old.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

type Node = { is: string; className?: string; children: (Node | string)[]; appendChild(x: Node | string): void };
const node = (is: string): Node => ({ is, children: [], appendChild(x) { this.children.push(x); } });
/** What a page with this script on it ends up with. `lacks` is what the browser has never heard of. */
function opened(...lacks: string[]): { marked: boolean; root: Node } {
  const root = node('div');
  let marked = false;
  class HTMLElement {}
  if (!lacks.includes('popovers')) (HTMLElement.prototype as { showPopover?: () => void }).showPopover = () => {};
  const URL = lacks.includes('canParse') ? {} : { canParse: () => true };
  const page = {
    HTMLElement, URL,
    document: {
      documentElement: { setAttribute: (name: string) => { marked ||= name === 'data-old'; } },
      createElement: node, createTextNode: (words: string) => words, getElementById: (id: string) => (id === 'root' ? root : null),
    },
  };
  runInNewContext(script, { ...page, window: page });
  return { marked, root };
}

describe('a browser that is too old', () => {
  it('leaves a browser alone that has everything', () => { expect(opened()).toMatchObject({ marked: false, root: { children: [] } }); });

  it.each(['popovers', 'canParse'])('says so in plain words when it lacks %s', (what) => {
    const { marked, root } = opened(what);
    expect(marked).toBe(true); // which keeps the rest of the website from starting
    const [main] = root.children as Node[];
    expect(main).toMatchObject({ is: 'main', className: 'old' });
    const said = (main.children as Node[]).map((x) => [x.is, x.children.join('')]);
    expect(said[0]).toEqual(['h1', 'This browser is too old for Farend']);
    expect(said.slice(1).map(([is]) => is)).toEqual(['p', 'p']);
    expect(said.flat().join(' ')).toMatch(/Safari 17\b.*Update this browser/);
  });

  it('is written so that such a browser can read it', () => {
    const code = script.replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/=>|`|\?\.|\?\?|\.\.\.|\b(const|let|class|async|of)\b/);
  });

  it('comes before the website itself, which such a browser may not get through', () => {
    const [old, main] = [html.indexOf('<script src="/old.js"></script>'), html.indexOf('type="module"')];
    expect(old).toBeGreaterThan(html.indexOf('id="root"'));
    expect(main).toBeGreaterThan(old);
  });
});
