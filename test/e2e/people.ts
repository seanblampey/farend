// People with browsers. Each one notices trouble the way a careful tester would: a page that throws, an error in the
// console, a refusal nobody expected, or anything at all asked of another website.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type Locator, type Page, devices } from 'playwright-core';

const PATIENCE = 10_000;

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
  picture(file: string): Promise<void>;
  /** Says so if the page is wider than the screen, which on a phone means sliding it about to read it. */
  checksFit(): Promise<void>;
  leaves(): Promise<void>;
};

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
    async picture(file) { mkdirSync(pictures, { recursive: true }); await page.screenshot({ path: join(pictures, `${file}.png`) }); },
    async checksFit() {
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) troubles.push(`The page is ${over}px wider than the screen: ${new URL(page.url()).pathname}`);
    },
    async leaves() { await context.close(); },
  };
  return person;
}
