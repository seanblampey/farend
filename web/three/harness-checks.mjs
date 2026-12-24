// Checks what the 3D rack does in a real browser, on the test page. Start a web server first, then:
//   node web/three/harness-checks.mjs [http://127.0.0.1:4881] [only checks with this in their name]
// The maths has its own tests beside the code; this is for what only shows up with a graphics card, a mouse and fingers.
import assert from 'node:assert/strict';
import { launch } from '../../test/shot.mjs';

const [base = 'http://127.0.0.1:4881', only = ''] = process.argv.slice(2);
const SIZE = { width: 1440, height: 900 };
const checks = [];
const check = (name, query, fn, options = {}) => checks.push({ name, query, fn, options });
const wait = (p, ms) => p.waitForTimeout(ms);
const port = (deviceId, portId) => ({ type: 'port', deviceId, portId, side: 'front' });
const locate = (p, pick) => p.evaluate((x) => window.scene.locate(x), pick);
const heard = (p, name) => p.evaluate((n) => window.heard.filter((h) => h[0] === n).map((h) => h[1]), name);
const drawn = (p) => p.evaluate(() => window.scene.viewer.renderer.info.render.frame);
/** How many pictures are drawn in this long. */
const drawnIn = async (p, ms) => { const a = await drawn(p); await wait(p, ms); return (await drawn(p)) - a; };
const pose = (p) => p.evaluate(() => window.scene.rig.pose);
async function drag(p, from, to, midway) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 8 });
  await midway?.();
  await p.mouse.move(to.x, to.y, { steps: 8 });
  await wait(p, 120);
  await p.mouse.up();
}
/**
 * Runs steps on the page, one a frame, and compares each picture with the one before it. Differences are the average over the
 * whole picture, 0 to 255: the biggest between two frames, all of them added up, and from the first picture to the last.
 */
const changes = (p, steps, step) => p.evaluate(async ([n, code]) => {
  const act = new Function('i', 'n', code);
  const [w, h] = [360, 225];
  const small = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  const apart = (a, b) => { let sum = 0; for (let k = 0; k < a.length; k++) if (k % 4 < 3) sum += Math.abs(a[k] - b[k]); return sum / (w * h * 3); };
  let [first, last, most, sum] = [null, null, 0, 0];
  for (let i = 0; i <= n; i++) {
    act(i, n);
    // The browser wipes the canvas once it has shown it, so every step needs its own picture to look at.
    window.scene.dirty = true; window.scene.ask();
    await new Promise((done) => requestAnimationFrame(done));
    small.drawImage(document.querySelector('canvas'), 0, 0, w, h);
    const now = small.getImageData(0, 0, w, h).data;
    if (last) { const by = apart(last, now); most = Math.max(most, by); sum += by; }
    first ??= now; last = now;
  }
  return { most, sum, whole: apart(first, last) };
}, [steps, step]);

/* ---- drawing no more than it has to ---- */

check('rests once a picture has settled', '', async (p) => {
  await wait(p, 1200);
  assert.equal(await drawnIn(p, 1000), 0);
  const at = await locate(p, { type: 'device', deviceId: 'server' });
  await p.mouse.move(at.x, at.y);
  await wait(p, 300);
  assert.equal(await drawnIn(p, 800), 0);
});
check('keeps the light moving while the lights are off', 'lights=off', async (p) => {
  assert.ok((await drawnIn(p, 1000)) > 40);
});
check('stays still with the lights off for people who ask for less movement', 'lights=off&still', async (p) => {
  await wait(p, 600);
  assert.equal(await drawnIn(p, 1000), 0);
});
check('takes 50 new versions of the site without holding on to the old ones', '', async (p) => {
  const memory = () => p.evaluate(() => { const { geometries, textures } = window.scene.viewer.renderer.info.memory; return { geometries, textures }; });
  const swap = (n) => p.evaluate(async (times) => {
    for (let i = 0; i < times; i++) {
      const site = window.demoSite();
      // Every other version is missing some things, so there is always something to throw away.
      window.scene.setSite(i % 2 ? site : { ...site, cables: site.cables.slice(0, 20), devices: site.devices.slice(0, -2) });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }
  }, n);
  await swap(2);
  const before = await memory();
  await swap(50);
  assert.deepEqual(await memory(), before);
});
check('swaps in a new version without a flash', '', async (p) => {
  await wait(p, 1000);
  const { most } = await changes(p, 24, 'if (i === 4) scene.setSite(demoSite())');
  // The first picture of a new version hasn't had its edges smoothed yet, which is worth about one level in 255.
  assert.ok(most < 2, `one picture differs from the next by ${most.toFixed(2)}`);
});

/* ---- lights ---- */

for (const quality of ['high', 'low']) check(`lights the floor evenly where nothing stands on it, ${quality}`, `quality=${quality}&still`, async (p) => {
  await wait(p, 1200);
  const row = await p.evaluate(async () => {
    const picture = await createImageBitmap(await window.scene.picture(1440, 900));
    const pen = Object.assign(document.createElement('canvas'), { width: 1440, height: 900 }).getContext('2d', { willReadFrequently: true });
    pen.drawImage(picture, 0, 0);
    // In front of both racks, right across the picture.
    return Array.from({ length: 34 }, (_, i) => pen.getImageData(40 + i * 40, 850, 1, 1).data[1]);
  });
  assert.ok(Math.min(...row) > Math.max(...row) * 0.93, `it goes from ${Math.min(...row)} to ${Math.max(...row)}`);
});

for (const theme of ['light', 'dark']) check(`fades the lights without popping or flashing, ${theme}`, `theme=${theme}&still`, async (p) => {
  await wait(p, 1000);
  const { most, sum, whole } = await changes(p, 60, 'scene.setLightsMix(i / n)');
  assert.ok(whole > 8, `it only changed by ${whole.toFixed(1)}`);
  // An even fade would do 1/60 of it each step. Easing makes the middle steeper, but nothing should come close to a jump.
  assert.ok(most < whole * 0.06, `one step did ${((most / whole) * 100).toFixed(1)}% of it`);
  // Anything that brightened and then darkened again would make the steps add up to a lot more than the whole.
  assert.ok(sum < whole * 1.3, `the steps add up to ${(sum / whole).toFixed(2)} times the whole`);
});

/* ---- camera ---- */

check('zooms towards whatever is under the pointer', '', async (p) => {
  const pick = port('core', 'lan-30');
  const before = await locate(p, pick);
  const was = await pose(p);
  await p.mouse.move(before.x, before.y);
  for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -240); await wait(p, 40); }
  await wait(p, 900);
  const after = await locate(p, pick);
  assert.ok((await pose(p)).distance < was.distance * 0.5);
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 6, `it slid ${Math.hypot(after.x - before.x, after.y - before.y).toFixed(1)} pixels`);
});
check('never goes under the floor or into the gear', '', async (p) => {
  const middle = { x: 420, y: 420 };
  const eye = () => p.evaluate(() => { const { target: t, yaw, pitch, distance } = window.scene.rig.pose; return [t[0] + Math.sin(yaw) * Math.cos(pitch) * distance, t[1] + Math.sin(pitch) * distance, t[2] + Math.cos(yaw) * Math.cos(pitch) * distance]; });
  for (let i = 0; i < 3; i++) await drag(p, { x: 420, y: 850 }, { x: 420, y: 60 });
  await wait(p, 700);
  assert.ok((await eye())[1] > 0);
  await p.mouse.move(middle.x, middle.y);
  for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, -240); await wait(p, 16); }
  await wait(p, 900);
  const [x, y, z] = await eye();
  const inside = await p.evaluate(([a, b, c]) => [...window.scene.built.layout.devices.values()].some(({ box: { min, max } }) => a > min[0] && a < max[0] && b > min[1] && b < max[1] && c > min[2] && c < max[2]), [x, y, z]);
  assert.equal(inside, false);
});
check('eases to a new view in 500 to 800 ms, and lets go the moment someone takes over', '', async (p) => {
  const took = await p.evaluate(() => new Promise((done) => {
    const start = performance.now();
    let last = window.scene.rig.pose, still = 0, end = start;
    window.scene.setView({ type: 'device', deviceId: 'firewall' });
    const look = () => {
      const now = window.scene.rig.pose;
      if (now !== last) { last = now; end = performance.now(); still = 0; } else still++;
      if (still > 20) done(end - start); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }));
  assert.ok(took > 450 && took < 850, `${took.toFixed(0)} ms`);
  await p.evaluate(() => window.scene.setView({ type: 'home' }));
  await wait(p, 200);
  await p.mouse.move(700, 450);
  await p.mouse.down();
  await p.mouse.move(760, 450, { steps: 6 });
  // It takes a moment to glide to a stop. After that it has to stay put, well short of where it was going.
  await wait(p, 700);
  const held = await pose(p);
  await wait(p, 500);
  assert.deepEqual(await pose(p), held);
  const home = await p.evaluate(() => { window.scene.setView({ type: 'home' }, true); return new Promise((done) => setTimeout(() => done(window.scene.rig.pose), 100)); });
  assert.ok(held.distance < home.distance * 0.8);
  await p.mouse.up();
});
check('jumps straight to a view when asked, or for people who ask for less movement', 'still', async (p) => {
  const [a, b] = await p.evaluate(async () => {
    window.scene.setView({ type: 'device', deviceId: 'firewall' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const first = window.scene.rig.pose.distance;
    await new Promise((done) => setTimeout(done, 900));
    return [first, window.scene.rig.pose.distance];
  });
  assert.equal(a, b);
});
check('keeps the racks clear of panels', '', async (p) => {
  const middle = async () => { const [a, b] = [await locate(p, { type: 'rack', rackId: 'rack-main' }), await locate(p, { type: 'rack', rackId: 'rack-pack' })]; return (a.x + b.x) / 2; };
  const before = await middle();
  await p.evaluate(() => window.scene.setPadding({ top: 0, right: 520, bottom: 0, left: 0 }));
  await wait(p, 1000);
  const after = await middle();
  assert.ok(after < before - 180 && after < (SIZE.width - 520) / 2 + 80, `${before.toFixed(0)} then ${after.toFixed(0)}`);
});
check('lines up exactly at both ends of a scroll', 'passive', async (p) => {
  const ends = await p.evaluate(async () => {
    const [from, to] = [{ type: 'home' }, { type: 'device', deviceId: 'core' }];
    const rest = () => new Promise((done) => setTimeout(done, 900));
    const at = () => { const { target, yaw, pitch, distance, fov } = window.scene.rig.pose; return [...target, yaw, pitch, distance, fov].map((v) => Math.round(v * 100) / 100); };
    const out = [];
    for (const [v, t] of [[from, 0], [to, 1]]) {
      window.scene.setView(v, true); await rest(); const plain = at();
      window.scene.setViewBetween(from, to, 0.5); await rest();
      window.scene.setViewBetween(from, to, t); await rest(); out.push([plain, at()]);
    }
    return out;
  });
  for (const [plain, scrolled] of ends) assert.deepEqual(scrolled, plain);
});

/* ---- pointing, clicking, dragging ---- */

check('tells a click from a drag, and says nothing about hovering during one', 'view=device:core', async (p) => {
  const at = await locate(p, port('core', 'lan-30'));
  await p.mouse.move(at.x, at.y, { steps: 3 });
  await wait(p, 100);
  assert.deepEqual((await heard(p, 'hover')).at(-1)?.pick, port('core', 'lan-30'));
  await p.mouse.down(); await p.mouse.up();
  await wait(p, 60);
  assert.deepEqual((await heard(p, 'pick')).at(-1), port('core', 'lan-30'));
  let during = null;
  await drag(p, { x: 700, y: 520 }, { x: 900, y: 560 }, async () => { during = (await heard(p, 'hover')).at(-1); });
  assert.equal(during, null);
  assert.equal((await heard(p, 'pick')).length, 1);
});
check('takes a tap from a finger, and zooms with two', 'view=rack:rack-main', async (p) => {
  const at = await locate(p, { type: 'device', deviceId: 'firewall' });
  await p.touchscreen.tap(at.x, at.y);
  await wait(p, 100);
  const got = (await heard(p, 'pick')).at(-1);
  assert.equal(got?.deviceId ?? got?.cableId, 'firewall');
  const before = (await pose(p)).distance;
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, apart) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 700 - apart, y: 450, id: 1 }, { x: 700 + apart, y: 450, id: 2 }] });
  await touch('touchStart', 60);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', 60 + i * 12); await wait(p, 16); }
  await touch('touchEnd');
  await wait(p, 500);
  assert.ok((await pose(p)).distance < before * 0.7);
  assert.equal((await heard(p, 'pick')).length, 1);
}, { hasTouch: true });
check('ignores the mouse when the page is driving', 'passive', async (p) => {
  const at = await locate(p, { type: 'device', deviceId: 'server' });
  await p.mouse.click(at.x, at.y);
  await p.mouse.wheel(0, -400);
  await wait(p, 400);
  assert.deepEqual([await heard(p, 'pick'), await heard(p, 'hover')], [[], []]);
});
check('shows where a device could go, says when it can’t, and leaves the record alone', 'mode=edit&view=rack:rack-main', async (p) => {
  const from = await locate(p, { type: 'device', deviceId: 'firewall' });
  const place = (u) => locate(p, { type: 'space', rackId: 'rack-main', u });
  const before = await p.evaluate(() => JSON.stringify(window.site));
  await drag(p, from, await place(8));
  const good = (await heard(p, 'move')).at(-1);
  assert.deepEqual([good.deviceId, good.rackId, good.u, good.ok, good.done], ['firewall', 'rack-main', 8, true, true]);
  await wait(p, 1500);
  await drag(p, from, await place(2));
  const bad = (await heard(p, 'move')).at(-1);
  assert.deepEqual([bad.ok, bad.done], [false, true]);
  assert.equal((await heard(p, 'move')).filter((m) => m.done).length, 2);
  assert.equal(await p.evaluate(() => JSON.stringify(window.site)), before);
  // Nobody changed the record, so it has gone home and its leads are back.
  await wait(p, 1500);
  assert.equal(await p.evaluate(() => window.scene.grip.carrying), false);
});
check('pulls a cable from one jack to another', 'mode=connect&view=device:core', async (p) => {
  await drag(p, await locate(p, port('core', 'lan-30')), await locate(p, port('panel-a', 'p-16')));
  const made = async () => (await heard(p, 'connect')).filter((c) => c.done);
  assert.deepEqual(await made(), [{ from: { deviceId: 'core', portId: 'lan-30', side: 'front' }, to: { deviceId: 'panel-a', portId: 'p-16', side: 'front' }, done: true }]);
  // It says where the cable is on the way, but only when that changes.
  const told = (await heard(p, 'connect')).map((c) => c.to?.portId ?? null);
  assert.ok(told.length < 30 && told[0] === null && told.every((id, i) => i === 0 || i === told.length - 1 || id !== told[i - 1]), told.join());
  // Let go over nothing and nothing is joined.
  await drag(p, await locate(p, port('core', 'lan-32')), { x: 700, y: 60 });
  assert.deepEqual((await made()).map((c) => c.to?.portId ?? null), ['p-16', null]);
});

/* ---- following ---- */

check('draws a followed run in a bit at a time', 'follow=core/lan-17&view=device:core', async (p) => {
  const yellow = (t) => p.evaluate(async (share) => {
    window.scene.setFollowProgress(share);
    await new Promise((done) => setTimeout(done, 500));
    const pen = Object.assign(document.createElement('canvas'), { width: 1440, height: 900 }).getContext('2d', { willReadFrequently: true });
    window.scene.dirty = true; window.scene.ask();
    await new Promise((done) => requestAnimationFrame(done));
    pen.drawImage(document.querySelector('canvas'), 0, 0);
    const { data } = pen.getImageData(0, 0, 1440, 900);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 170 && data[i + 1] > 110 && data[i + 2] < 70) n++;
    return n;
  }, t);
  const seen = [await yellow(0), await yellow(0.1), await yellow(0.2), await yellow(1)];
  assert.ok(seen[0] < seen[1] && seen[1] < seen[2] && seen[2] <= seen[3], seen.join(', '));
});

check('folds away a label that somebody is behind', 'site=home&view=home&still', async (p) => {
  await wait(p, 800);
  const { labels, differ } = await p.evaluate(async () => {
    const pen = Object.assign(document.createElement('canvas'), { width: 2880, height: 1800 }).getContext('2d', { willReadFrequently: true });
    // Large enough for labels to be read, so they are unfolded.
    const look = async () => { pen.drawImage(await createImageBitmap(await window.scene.picture(2880, 1800)), 0, 0); return pen.getImageData(0, 0, 2880, 1800).data; };
    const before = await look();
    // The same again with nothing left of the labels that face the wall.
    let labels = 0;
    window.scene.viewer.stage.lit.traverse((m) => {
      if (m.material?.defines?.FLAG === undefined) return;
      const turn = m.geometry.attributes.iTurn;
      for (let i = 0; i < turn.count; i++) if (turn.getX(i) < 0) { turn.setZ(i, 0); labels++; }
      turn.needsUpdate = true;
    });
    const after = await look();
    let differ = 0;
    // Two pictures of the same thing differ by up to about 40 here and there, where soft shadows settled another way.
    for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) > 60) differ++;
    return { labels, differ };
  });
  assert.ok(labels > 0, 'no label faces the wall, so this shows nothing');
  assert.ok(differ < 10, `${differ} dots of it still show`);
});

/* ---- pictures, and things going wrong ---- */

check('saves a picture at the size asked for, see-through when it should be', 'clear', async (p) => {
  const got = await p.evaluate(async () => {
    const blob = await window.scene.picture(800, 500);
    const image = await createImageBitmap(blob);
    const pen = Object.assign(document.createElement('canvas'), { width: 800, height: 500 }).getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0);
    const at = (x, y) => pen.getImageData(x, y, 1, 1).data[3];
    let solid = 0;
    const { data } = pen.getImageData(0, 0, 800, 500);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 250) solid++;
    return { type: blob.type, w: image.width, h: image.height, corner: at(3, 3), solid: solid / 400000 };
  });
  assert.deepEqual([got.type, got.w, got.h, got.corner], ['image/png', 800, 500, 0]);
  assert.ok(got.solid > 0.08, `only ${got.solid} of it is solid`);
});
check('says so when the graphics card gives up, and stops', '', async (p) => {
  await p.evaluate(() => window.scene.viewer.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await wait(p, 300);
  assert.equal((await heard(p, 'lost')).length, 1);
  // Pages may still be talking to it while they switch to the flat drawing.
  await p.evaluate(() => { window.scene.setView({ type: 'front' }); window.scene.setSite(window.demoSite()); window.scene.resize(); window.scene.dispose(); window.scene.dispose(); });
});
check('explains itself when there is no 3D to be had', '', async (p) => {
  const said = await p.evaluate(async () => {
    const { createScene } = await import('/three/scene.ts');
    const canvas = document.createElement('canvas');
    canvas.getContext = () => null;
    try { createScene({ canvas, reducedMotion: false }); return ''; } catch (e) { return e instanceof Error ? e.message : 'not an Error'; }
  });
  assert.match(said, /can’t draw in 3D/);
});
check('puts everything away', '', async (p) => {
  const left = await p.evaluate(() => { const { info } = window.scene.viewer.renderer; window.scene.dispose(); return { geometries: info.memory.geometries, textures: info.memory.textures }; });
  assert.deepEqual(left, { geometries: 0, textures: 0 });
});

const browser = await launch();
let failed = 0;
for (const c of checks.filter((x) => x.name.includes(only))) {
  const context = await browser.newContext({ viewport: SIZE, ...c.options });
  const page = await context.newPage();
  // Keeps the web server from reloading the page half way through because somebody saved a file.
  await page.routeWebSocket(/.*/, () => {});
  const threw = [];
  page.on('pageerror', (e) => threw.push(String(e.stack ?? e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.location().url.endsWith('favicon.ico')) threw.push(m.text()); });
  try {
    await page.goto(`${base}/three/harness.html?${c.query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.heard?.some((h) => h[0] === 'ready'), null, { timeout: 15_000 });
    await c.fn(page);
    assert.deepEqual(threw, []);
    console.log(`  ok    ${c.name}`);
  } catch (e) {
    failed++;
    console.log(`  WRONG ${c.name}\n        ${String(e.message ?? e).slice(0, 700).replaceAll('\n', '\n        ')}`);
  }
  await context.close();
}
await browser.close();
console.log(failed ? `${failed} went wrong.` : 'All good.');
process.exitCode = failed ? 1 : 0;
