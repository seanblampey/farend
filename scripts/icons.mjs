// Draws the home screen icons from the logo: the jack and its eight wires on jacket yellow. Run it again if the logo changes.
//   node scripts/icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { launch } from '../test/shot.mjs';

const logo = readFileSync(new URL('../web/public/favicon.svg', import.meta.url), 'utf8').replace(/^<svg[^>]*>|<\/svg>$/g, '');
const browser = await launch();
// Phones cut icons into circles and rounded squares, so everything that matters stays in the middle.
for (const [file, size, share] of [['apple-touch-icon.png', 180, 0.62], ['icon-192.png', 192, 0.56], ['icon-512.png', 512, 0.56]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const [w, left] = [size * share, (size * (1 - share)) / 2];
  await page.setContent(`<style>body{margin:0;background:#ffc61a}svg{position:absolute;left:${left}px;top:${left}px;width:${w}px;height:${w}px}</style><svg viewBox="0 0 28 28">${logo}</svg>`);
  writeFileSync(new URL(`../web/public/${file}`, import.meta.url), await page.screenshot());
  await page.close();
}
await browser.close();
