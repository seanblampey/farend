// People with browsers. Each one notices trouble the way a careful tester would: a page that throws, an error in the
// console, a refusal nobody expected, or anything at all asked of another website.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type Locator, type Page, devices } from 'playwright-core';

const PATIENCE = 10_000;
/** Whatever a person can press, pick or type in. */
const USED = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'option', 'menuitem', 'menuitemradio', 'tab', 'slider', 'spinbutton', 'dialog']);

export type Person = {
  name: string;
  page: Page;
  /** What has gone wrong in their browser so far. */
  troubles: string[];
  /** Refusals that are part of the story, such as signing in with the wrong password. */
  expects(...statuses: number[]): void;
  /** Waits until some words are showing. */
  sees(words: string | RegExp, within?: Locator, patience?: number): Promise<Locator>;
  /** Waits until some words are not showing anywhere. */
  seesNo(words: string | RegExp): Promise<void>;
  /** Presses a button, or something that acts like one. */
  presses(name: string | RegExp, within?: Locator): Promise<void>;
  follows(link: string | RegExp, within?: Locator): Promise<void>;
  types(box: string | RegExp, text: string, within?: Locator): Promise<void>;
  /** Waits until the keyboard is on the title of the page they moved to, or in the card they opened, so that a screen reader says where they are. */
  lands(title: string): Promise<void>;
  picture(file: string): Promise<void>;
  /** Says so if the page is wider than the screen, which on a phone means sliding it about to read it, or if there is anything to press beside the screen. */
  checksFit(): Promise<void>;
  /** Sets how large letters are in their browser, as somebody does who can't read small ones. Browsers come with 16. */
  readsAt(letters: number): Promise<void>;
  /** Says so if there is anything to use that a screen reader couldn't name, such as a button that is only a picture, or if the page hasn't got one title. */
  checksNames(): Promise<void>;
  leaves(): Promise<void>;
};

/** Runs in the page. What sticks out of the screen to the left or the right, unless it is in a box that slides sideways. */
function outside(): string[] {
  const { clientWidth, scrollWidth } = document.documentElement;
  const slides = (e: Element | null): boolean => !!e && ((/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth) || slides(e.parentElement));
  const stuck = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')].filter((e) => {
    const { left, right, width } = e.getBoundingClientRect();
    return width > 2 && (left < -1 || right > clientWidth + 1) && e.checkVisibility({ visibilityProperty: true }) && !slides(e.parentElement);
  });
  return [
    ...(scrollWidth > clientWidth ? [`The page is ${scrollWidth - clientWidth}px wider than the screen`] : []),
    ...stuck.slice(0, 5).map((e) => `“${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}” is outside the screen, from ${Math.round(e.getBoundingClientRect().left)} to ${Math.round(e.getBoundingClientRect().right)} of ${clientWidth}`),
  ];
}

/** Runs in the page. How many titles it has. An open window has one of its own, and nothing behind it counts. */
const titles = (): number => (document.querySelector('dialog:modal') ? 1 : [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length > 0).length);

export type Where = { browser: Browser; home: string; pictures: string };

export async function arrive({ browser, home, pictures }: Where, name: string, o: { phone?: boolean; still?: boolean } = {}): Promise<Person> {
  const context = await browser.newContext({ ...(o.phone ? devices['iPhone 15'] : { viewport: { width: 1360, height: 860 } }), locale: 'en-AU', acceptDownloads: true, reducedMotion: o.still ? 'reduce' : 'no-preference', baseURL: home });
  context.setDefaultTimeout(PATIENCE);
  const page = await context.newPage();
  const troubles: string[] = [];
  const fine = new Set<number>();
  page.on('pageerror', (e) => troubles.push(`The page threw: ${String(e.stack ?? e).slice(0, 500)}`));
  page.on('console', (m) => {
    // The browser logs every refusal itself. Those are judged below, by their number.
    if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) troubles.push(`The console says: ${m.text().slice(0, 500)}`);
  });
  page.on('request', (r) => { if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== new URL(home).origin) troubles.push(`Asked another website: ${r.url().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !fine.has(r.status())) troubles.push(`Refused with ${r.status()}: ${r.request().method()} ${new URL(r.url()).pathname}`); });

  const from = (within?: Locator): Page | Locator => within ?? page;
  const person: Person = {
    name, page, troubles,
    expects: (...statuses) => { fine.clear(); for (const s of statuses) fine.add(s); },
    async sees(words, within, patience = PATIENCE) {
      const it = from(within).getByText(words).filter({ visible: true }).first();
      await it.waitFor({ state: 'visible', timeout: patience });
      return it;
    },
    async seesNo(words) { await page.getByText(words).filter({ visible: true }).first().waitFor({ state: 'hidden' }); },
    async presses(label, within) { await from(within).getByRole('button', { name: label, exact: typeof label === 'string' }).filter({ visible: true }).first().click(); },
    async follows(label, within) { await from(within).getByRole('link', { name: label, exact: typeof label === 'string' }).filter({ visible: true }).first().click(); },
    async types(box, text, within) { await from(within).getByLabel(box, { exact: typeof box === 'string' }).filter({ visible: true }).first().fill(text); },
    async lands(title) { await page.locator('h1:focus', { hasText: title }).or(page.locator(`aside:focus[aria-label="${title}"]`)).waitFor({ state: 'attached' }); },
    async picture(file) { mkdirSync(pictures, { recursive: true }); await page.screenshot({ path: join(pictures, `${file}.png`) }); },
    async checksFit() {
      let wrong = await page.evaluate(outside);
      // A card on its way in gets a moment to arrive.
      if (wrong.length) { await page.waitForTimeout(600); wrong = await page.evaluate(outside); }
      const { pathname, search } = new URL(page.url());
      troubles.push(...wrong.map((what) => `${what}: ${pathname}${search}`));
    },
    async readsAt(letters) {
      // For as long as this stays open.
      const browser = await context.newCDPSession(page);
      await browser.send('Page.setFontSizes', { fontSizes: { standard: letters, fixed: Math.round((letters * 13) / 16) } });
    },
    async checksNames() {
      let named = await page.evaluate(titles);
      // A page that has only just been opened gets a moment too.
      if (named !== 1) { await page.waitForTimeout(600); named = await page.evaluate(titles); }
      if (named !== 1) troubles.push(`A page has one title, and this one has ${named}: ${new URL(page.url()).pathname}`);
      const browser = await context.newCDPSession(page);
      const { nodes } = await browser.send('Accessibility.getFullAXTree');
      for (const n of nodes) {
        if (n.ignored || !USED.has(String(n.role?.value)) || String(n.name?.value ?? '').trim()) continue;
        const { object } = await browser.send('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId });
        const { result } = await browser.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function () { return this.outerHTML.slice(0, 200); }', returnByValue: true });
        troubles.push(`A ${n.role?.value} without a name at ${new URL(page.url()).pathname}: ${String(result.value)}`);
      }
      await browser.detach();
    },
    async leaves() { await context.close(); },
  };
  return person;
}
