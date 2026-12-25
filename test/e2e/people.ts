// People with browsers. Each one notices trouble the way a careful tester would: a page that throws, an error in the
// console, a refusal nobody expected, or anything at all asked of another website.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type Locator, type Page, devices } from 'playwright-core';
import { undecided } from './undecided.ts';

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
  /** Picks something from the menu that is open, or from the answers under a search box. */
  picks(item: string | RegExp): Promise<void>;
  types(box: string | RegExp, text: string, within?: Locator): Promise<void>;
  /** Waits until the keyboard is on the title of the page they moved to, or in the card they opened, so that a screen reader says where they are. */
  lands(title: string): Promise<void>;
  picture(file: string): Promise<void>;
  /** Waits until racks are really drawn in the 3D view, and not only a bare wall. */
  seesRacks(): Promise<void>;
  /** Says so if the page is wider than the screen, which on a phone means sliding it about to read it, if there is anything to press beside the screen, or if the racks have no room to be seen in. */
  checksFit(): Promise<void>;
  /** Says so if the look of anything hangs on which stylesheet happened to load last. */
  checksStyles(): Promise<void>;
  /** Sets how large letters are in their browser, as somebody does who can't read small ones. Browsers come with 16. */
  readsAt(letters: number): Promise<void>;
  /** Says so if there is anything to use that a screen reader couldn't name, such as a button that is only a picture, or if the page hasn't got one title. */
  checksNames(): Promise<void>;
  leaves(): Promise<void>;
};

/** Runs in the page. What sticks out of the screen to the left or the right, unless it is in a box that slides sideways, and a 3D view that has no size. */
function outside(): string[] {
  const { clientWidth, scrollWidth } = document.documentElement;
  const slides = (e: Element | null): boolean => !!e && ((/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth) || slides(e.parentElement));
  const stuck = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')].filter((e) => {
    const { left, right, width } = e.getBoundingClientRect();
    return width > 2 && (left < -1 || right > clientWidth + 1) && e.checkVisibility({ visibilityProperty: true }) && !slides(e.parentElement);
  });
  const flattened = [...document.querySelectorAll('[data-state]:has(> canvas)')].filter((e) => e.checkVisibility() && (e.clientHeight < 100 || e.clientWidth < 100));
  return [
    ...flattened.map((e) => `The 3D view is only ${e.clientWidth} by ${e.clientHeight}`),
    ...(scrollWidth > clientWidth ? [`The page is ${scrollWidth - clientWidth}px wider than the screen`] : []),
    ...stuck.slice(0, 5).map((e) => `“${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}” is outside the screen, from ${Math.round(e.getBoundingClientRect().left)} to ${Math.round(e.getBoundingClientRect().right)} of ${clientWidth}`),
  ];
}

/** Runs in the page. How many titles it has. An open window has one of its own, and nothing behind it counts. */
const titles = (): number => (document.querySelector('dialog:modal') ? 1 : [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length > 0).length);

/** Runs in the page. How many shades a picture has. */
async function shades(png: string): Promise<number> {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
  const drawn = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
  drawn.drawImage(bitmap, 0, 0);
  return new Set(new Uint32Array(drawn.getImageData(0, 0, bitmap.width, bitmap.height).data.buffer)).size;
}

export type Where = { browser: Browser; home: string; pictures: string; /** Everyone double-clicks every button and link, as many people do. It has to come to the same as pressing once. */ double: boolean };

export async function arrive({ browser, home, pictures, double }: Where, name: string, o: { phone?: boolean; still?: boolean } = {}): Promise<Person> {
  /** Only Chromium can say what it reads out loud, have its letters set, or be a phone. In Firefox a phone is a window as small as one. */
  const isChromium = browser.browserType().name() === 'chromium';
  const { viewport } = devices['iPhone 15'];
  const context = await browser.newContext({ ...(!o.phone ? { viewport: { width: 1360, height: 860 } } : isChromium ? devices['iPhone 15'] : { viewport }), locale: 'en-AU', acceptDownloads: true, reducedMotion: o.still ? 'reduce' : 'no-preference', baseURL: home });
  context.setDefaultTimeout(PATIENCE);
  const page = await context.newPage();
  const troubles: string[] = [];
  const fine = new Set<number>();
  page.on('pageerror', (e) => {
    // Firefox reports more this way than what a page throws: Playwright's own style for taking a picture, and that Farend is away for a moment.
    if (!isChromium && /blocked an inline style|establish a connection to the server|was interrupted while the page was loading/.test(String(e))) return;
    troubles.push(`The page threw: ${String(e.stack ?? e).slice(0, 500)}`);
  });
  page.on('console', (m) => {
    // The browser logs every refusal itself. Those are judged below, by their number.
    if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) troubles.push(`The console says: ${m.text().slice(0, 500)}`);
  });
  page.on('request', (r) => { if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== new URL(home).origin) troubles.push(`Asked another website: ${r.url().slice(0, 200)}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !fine.has(r.status())) troubles.push(`Refused with ${r.status()}: ${r.request().method()} ${new URL(r.url()).pathname}`); });

  const from = (within?: Locator): Page | Locator => within ?? page;
  let lastPress = 0;
  const press = async (it: Locator): Promise<void> => {
    // Nobody sees what a press has done and has pressed the next thing within half a second. Farend counts on that (web/ui/twice.ts).
    await it.waitFor();
    await page.waitForTimeout(Math.max(0, lastPress + 550 - Date.now()));
    await (double ? it.dblclick({ delay: 60 }) : it.click());
    lastPress = Date.now();
  };
  const person: Person = {
    name, page, troubles,
    expects: (...statuses) => { fine.clear(); for (const s of statuses) fine.add(s); },
    async sees(words, within, patience = PATIENCE) {
      const it = from(within).getByText(words).filter({ visible: true }).first();
      await it.waitFor({ state: 'visible', timeout: patience });
      return it;
    },
    async seesNo(words) { await page.getByText(words).filter({ visible: true }).first().waitFor({ state: 'hidden' }); },
    async presses(label, within) { await press(from(within).getByRole('button', { name: label, exact: typeof label === 'string' }).filter({ visible: true }).first()); },
    async follows(label, within) { await press(from(within).getByRole('link', { name: label, exact: typeof label === 'string' }).filter({ visible: true }).first()); },
    async picks(item) { await press(page.getByRole('menuitem', { name: item }).or(page.getByRole('option', { name: item })).filter({ visible: true }).first()); },
    async types(box, text, within) {
      const it = from(within).getByLabel(box, { exact: typeof box === 'string' }).filter({ visible: true }).first();
      if (isChromium) { await it.fill(text); return; }
      // Filling in a box in Firefox this way puts the words there without the page hearing of it, so here they really type.
      await it.click();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      await page.keyboard.type(text);
    },
    async lands(title) {
      // Everyone sits at a computer of their own, but here they share one, and Firefox gives the keyboard to one window at a time.
      if (!isChromium) await page.bringToFront();
      await page.locator('h1:focus', { hasText: title }).or(page.locator(`aside:focus[aria-label="${title}"]`)).waitFor({ state: 'attached' });
    },
    async seesRacks() {
      const view = page.locator('[data-state="ready"]:has(> canvas)');
      await view.waitFor({ state: 'visible' });
      // The wall is one shade. A rack with something in it has hundreds.
      const until = Date.now() + PATIENCE;
      let seen = 0;
      while ((seen = await page.evaluate(shades, (await view.screenshot()).toString('base64'))) < 200) {
        if (Date.now() > until) throw new Error(`The 3D view has only ${seen} shades, so there are no racks in it`);
        await page.waitForTimeout(250);
      }
    },
    async picture(file) { mkdirSync(pictures, { recursive: true }); await page.screenshot({ path: join(pictures, `${file}.png`) }); },
    async checksFit() {
      let wrong = await page.evaluate(outside);
      // A card on its way in gets a moment to arrive.
      if (wrong.length) { await page.waitForTimeout(600); wrong = await page.evaluate(outside); }
      const { pathname, search } = new URL(page.url());
      troubles.push(...wrong.map((what) => `${what}: ${pathname}${search}`));
    },
    async checksStyles() { troubles.push(...(await page.evaluate(undecided)).map((what) => `Stylesheets disagree, and the last one to load wins. ${what}`)); },
    async readsAt(letters) {
      if (!isChromium) return;
      // For as long as this stays open.
      const browser = await context.newCDPSession(page);
      await browser.send('Page.setFontSizes', { fontSizes: { standard: letters, fixed: Math.round((letters * 13) / 16) } });
    },
    async checksNames() {
      let named = await page.evaluate(titles);
      // A page that has only just been opened gets a moment too.
      if (named !== 1) { await page.waitForTimeout(600); named = await page.evaluate(titles); }
      if (named !== 1) troubles.push(`A page has one title, and this one has ${named}: ${new URL(page.url()).pathname}`);
      if (!isChromium) return;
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
