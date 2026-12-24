// Takes pictures of a page, so changes can be looked at and not just compiled.
//   node test/shot.mjs <url> <out.png> [--size 1440x900] [--dark] [--phone] [--full] [--wait 1500] [--scale 1]
//                      [--reduced] [--do "<step>"]...
// Steps run in order: click:<selector> | text:<visible text> | hover:<selector> | at:<x,y> | hoverat:<x,y> | key:<Key>
//   | type:<text> | drag:<x1,y1,x2,y2> | wheel:<dy> | scroll:<y> | wait:<ms> | shot:<file.png> | eval:<js>
// Prints console errors and failed requests. Exits 1 if the page threw.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, firefox } from 'playwright-core';

export function findChrome() {
  if (process.env.FAREND_CHROME) return process.env.FAREND_CHROME;
  const root = join(homedir(), '.cache', 'ms-playwright');
  for (const d of existsSync(root) ? readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse() : []) {
    for (const p of ['chrome-linux64/chrome', 'chrome-linux/chrome']) if (existsSync(join(root, d, p))) return join(root, d, p);
  }
  return undefined;
}
export const launch = () => chromium.launch({ executablePath: findChrome(), args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] });

/** The Firefox that is installed on this computer, with a profile of its own that is thrown away. It opens windows, because without one it has no 3D. */
export const launchFirefox = () => firefox.launch({
  channel: 'moz-firefox', headless: false, executablePath: process.env.FAREND_FIREFOX || ['/usr/lib/firefox/firefox', '/usr/lib64/firefox/firefox', '/snap/bin/firefox', '/usr/bin/firefox'].find((p) => existsSync(p)),
  firefoxUserPrefs: {
    // Nothing goes out by itself: no updates, no counting, no asking whether the internet is there.
    ...Object.fromEntries(['app.update.enabled', 'datareporting.policy.dataSubmissionEnabled', 'toolkit.telemetry.enabled', 'network.captive-portal-service.enabled', 'network.connectivity-service.enabled'].map((x) => [x, false])),
    // Playwright loses sight of a page that comes back from memory instead of loading again. In Chromium it turns that off by itself.
    'browser.sessionhistory.max_total_viewers': 0,
  },
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const [url, out] = args;
  const flag = (n) => args.includes(`--${n}`);
  const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
  const steps = args.flatMap((a, i) => (a === '--do' ? [args[i + 1]] : []));
  const [width, height] = opt('size', '1440x900').split('x').map(Number);
  const b = await launch();
  const c = await b.newContext({
    ...(flag('phone') ? devices['iPhone 15'] : { viewport: { width, height }, deviceScaleFactor: Number(opt('scale', '1')) }),
    colorScheme: flag('dark') ? 'dark' : 'light', reducedMotion: flag('reduced') ? 'reduce' : 'no-preference',
  });
  const p = await c.newPage();
  let threw = 0;
  p.on('pageerror', (e) => { threw++; console.log('PAGE ERROR', String(e.stack ?? e).slice(0, 600)); });
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`console ${m.type()}:`, m.text().slice(0, 400)); });
  p.on('requestfailed', (r) => console.log('request failed:', r.url().slice(0, 160), r.failure()?.errorText));
  p.on('response', (r) => { if (r.status() >= 400) console.log('http', r.status(), r.url().slice(0, 160)); });
  await p.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await p.waitForTimeout(Number(opt('wait', '1500')));
  for (const s of steps) {
    const at = s.indexOf(':');
    const [k, v] = [s.slice(0, at), s.slice(at + 1)];
    const n = v.split(',').map(Number);
    if (k === 'click') await p.locator(v).first().click({ timeout: 6000 });
    else if (k === 'text') await p.getByText(v, { exact: true }).first().click({ timeout: 6000 });
    else if (k === 'hover') await p.locator(v).first().hover({ timeout: 6000 });
    else if (k === 'at') await p.mouse.click(n[0], n[1]);
    else if (k === 'hoverat') await p.mouse.move(n[0], n[1], { steps: 6 });
    else if (k === 'key') await p.keyboard.press(v);
    else if (k === 'type') await p.keyboard.type(v);
    else if (k === 'drag') { await p.mouse.move(n[0], n[1]); await p.mouse.down(); await p.mouse.move(n[2], n[3], { steps: 14 }); await p.mouse.up(); }
    else if (k === 'wheel') await p.mouse.wheel(0, n[0]);
    else if (k === 'scroll') await p.evaluate((y) => window.scrollTo(0, y), n[0]);
    else if (k === 'wait') await p.waitForTimeout(n[0]);
    else if (k === 'shot') await p.screenshot({ path: v });
    else if (k === 'eval') console.log('eval:', JSON.stringify(await p.evaluate(v))?.slice(0, 3000));
    else throw new Error(`Unknown step ${k}`);
    await p.waitForTimeout(250);
  }
  await p.screenshot({ path: out, fullPage: flag('full') });
  await b.close();
  if (threw) process.exitCode = 1;
}
