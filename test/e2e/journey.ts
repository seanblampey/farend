// One person's first day with Farend. Runs on the lab's brewery, started by run.ts.
import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../shot.mjs';
import { type Person, type Where, arrive } from './people.ts';

const { FAREND_E2E_DIST: dist = '', FAREND_E2E_DATA: data = '', FAREND_E2E_PICTURES: pictures = '' } = process.env;
if (!dist) throw new Error('Start this with: node test/e2e/run.ts');

/** The address other things on the pretend network would use. */
const HOME = 'http://10.20.0.10:4870';
const everyone: Person[] = [];
let farend: ChildProcess | undefined;
let said = '';

async function startFarend(): Promise<void> {
  said = '';
  farend = spawn(process.execPath, [join(dist, 'farend.mjs')], { env: { ...process.env, FAREND_HOST: '0.0.0.0', FAREND_PORT: '4870', FAREND_DATA: data } });
  await new Promise<void>((ok, no) => {
    const hear = (b: Buffer): void => { said += String(b); if (said.includes('To stop it')) ok(); };
    farend!.stdout!.on('data', hear);
    farend!.stderr!.on('data', hear);
    farend!.once('exit', () => no(new Error(`Farend stopped: ${said}`)));
  });
}
async function stopFarend(): Promise<void> {
  if (!farend || farend.exitCode !== null) return;
  const gone = new Promise((ok) => { farend!.removeAllListeners('exit').once('exit', ok); });
  farend.kill('SIGTERM');
  await gone;
}

const browser = await launch();
const where: Where = { browser, home: HOME, pictures };
let steps = 0;
/** One thing that happens in the story. Later steps rely on earlier ones, so the first that goes wrong ends it. */
async function step(what: string, how: () => Promise<void>): Promise<void> {
  const began = performance.now();
  let wrong = '';
  try { await how(); } catch (e) { wrong = e instanceof Error ? e.stack ?? e.message : String(e); }
  for (const p of everyone) if (!p.page.isClosed()) await p.checksFit().catch(() => {});
  const troubles = everyone.flatMap((p) => p.troubles.splice(0).map((t) => `${p.name}: ${t}`));
  steps++;
  const name = `${String(steps).padStart(2, '0')}-${what.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
  for (const p of everyone) if (!p.page.isClosed()) await p.picture(`${name}-${p.name.toLowerCase()}`).catch(() => {});
  console.log(`  ${wrong || troubles.length ? 'FAIL' : 'ok  '}  ${what} (${((performance.now() - began) / 1000).toFixed(1)} s)`);
  if (!wrong && !troubles.length) return;
  for (const line of [wrong, ...troubles].filter(Boolean)) console.log(`        ${line.split('\n').slice(0, 12).join('\n        ')}`);
  for (const p of everyone) if (!p.page.isClosed()) console.log(`        ${p.name} is at ${p.page.url()}`);
  console.log(`        Pictures are in ${pictures}`);
  await finish(1);
}
async function finish(code: number): Promise<never> {
  await browser.close().catch(() => {});
  await stopFarend();
  process.exit(code);
}
const newcomer = async (name: string, o?: { phone?: boolean; still?: boolean }): Promise<Person> => {
  const p = await arrive(where, name, o);
  everyone.push(p);
  return p;
};

await startFarend();
const sam = await newcomer('Sam');
let jo: Person;

await step('A new Farend asks for its first person, and wants the code from the screen it was started on', async () => {
  await sam.page.goto('/');
  await sam.sees('Follow any cable to its far end');
  await sam.follows('Set up Farend');
  await sam.sees('You’re the first one in');
  const code = /the code is (\S+)/.exec(said)?.[1] ?? '';
  await sam.types('Setup code', code);
  await sam.types('Your name', 'Sam Okafor');
  await sam.types('Email', 'sam@example.com');
  await sam.types('Password', 'a lead from every port');
  await sam.presses('Set up Farend');
  await sam.page.waitForURL('**/sites');
  await sam.sees('Welcome, Sam');
});

await step('They name the place, and Farend starts looking around straight away', async () => {
  await sam.types('What is this place called?', 'Saltbush Brewing');
  await sam.presses('Scan this network');
  await sam.page.waitForURL('**/sites/*/network');
  await sam.sees('answered so far');
});

await step('The scan finishes, and nothing it found is in the record yet', async () => {
  await sam.sees('things answered', undefined, 90_000);
  await sam.sees('None of them is in the record yet.');
});

await step('One press writes everything down', async () => {
  await sam.presses(/^Add all \d+ to the record$/);
  await sam.sees(/^Added 35 devices and \d+ cables to the record$/);
  await sam.seesNo('None of them is in the record yet.');
});

await step('What was found goes into the rack, comes out with one Undo, and goes back in', async () => {
  await sam.follows('Put the gear in its rack');
  await sam.sees('8 devices to put in a rack');
  await sam.presses('Put all 8 in Main rack');
  // Nobody has said how tall the rack is, so it grows until all eight are in.
  await sam.sees(/^8 devices put in Main rack, which is now \d+ units tall$/);
  await sam.seesNo('Not in a rack yet');
  // The message about adding everything has gone by now, so there is only one Undo, and it is this one's.
  await sam.presses('Undo', sam.page.getByRole('status'));
  await sam.sees('Undone: put 8 devices in Main rack');
  await sam.sees('8 devices to put in a rack');
  await sam.presses('Put all 8 in Main rack');
  await sam.sees(/^10 devices, \d+ units? free$/); // the recorder and the storage each stand on a shelf, which counts as one
});

await step('They search for the access point in the taproom, and follow its cable to the switch', async () => {
  await sam.page.keyboard.press('Control+k');
  await sam.page.getByRole('combobox', { name: 'Find anything' }).fill('taproom');
  await sam.sees('Sbc-core port 17 to Taproom access point');
  await sam.page.keyboard.press('Enter');
  const panel = sam.page.getByRole('complementary');
  await sam.sees('Wi-Fi access point, Ubiquiti U7-Pro', panel);
  await sam.presses(/^sbc-core\s*17/, panel);
  await sam.sees('Linked at 1 Gb', panel);
  await sam.sees('PoE+, up to 30 W', panel);
});

await step('They unplug it by mistake, and one Undo plugs it back in', async () => {
  const panel = sam.page.getByRole('complementary');
  await sam.presses('Unplug it', panel);
  await sam.sees(/but no cable is recorded\./, panel);
  await sam.presses('Undo', sam.page.getByRole('status'));
  await sam.sees('Linked at 1 Gb', panel);
  await sam.sees('Blue Cat 6', panel);
});

await step('They run a new lead to a jack in the wall, and write it down', async () => {
  await sam.follows('Cables');
  await sam.sees('32 cables');
  await sam.presses('Connect a cable');
  const box = sam.page.getByRole('dialog', { name: 'Connect a cable' });
  await sam.types('Find a device or a port', 'sbc-core', box);
  await sam.page.keyboard.press('Enter');
  await sam.sees(/^\d+ free ports, all with PoE/, box);
  await sam.presses('24', box);
  await box.getByRole('radio', { name: 'In words' }).check({ force: true });
  await sam.types('Where is it?', 'Wall jack behind the bar', box);
  await sam.presses('Use these words', box);
  await sam.types('Label', 'BAR-1', box);
  await sam.presses('Connect', box);
  await sam.sees('sbc-core port 24 now goes to Wall jack behind the bar');
  await sam.sees('33 cables');
  await sam.sees('Written down by hand', sam.page.getByRole('complementary'));
});

await step('They look for the tills in the list of devices', async () => {
  await sam.follows('Devices');
  await sam.sees('35 devices on the network');
  await sam.types('Find a device', 'till');
  await sam.sees('3 of 37 devices');
});

await step('They add someone who can only look, who signs in on a phone', async () => {
  await sam.page.goto('/settings');
  await sam.presses('Add someone');
  await sam.types('Name', 'Jo Marsh');
  await sam.types('Email', 'jo@example.com');
  const password = await sam.page.getByLabel('Password to give them').inputValue();
  await sam.presses('Add them');
  await sam.sees('Jo Marsh can sign in now');
  await sam.presses('Copy all three');
  await sam.sees('Copied');
  await sam.presses('Done');

  jo = await newcomer('Jo', { phone: true });
  jo.expects(401); // asking who they are before signing in
  await jo.page.goto('/sites');
  await jo.types('Email', 'jo@example.com');
  await jo.types('Password', 'not the right words');
  await jo.presses('Sign in');
  await jo.sees(/don’t match|not right|didn’t work|wrong/i);
  await jo.types('Password', password);
  await jo.presses('Sign in');
  await jo.follows('Saltbush Brewing');
  await jo.page.waitForURL('**/sites/*');
  await jo.follows('Devices');
  await jo.sees('35 devices');
  const add = jo.page.getByRole('button', { name: /add equipment/i });
  if (await add.count()) throw new Error('Someone who can only look was offered Add equipment');
  jo.expects();
});

await step('Farend is stopped and started again, and nothing is lost', async () => {
  await sam.page.goto('/sites');
  await sam.follows('Saltbush Brewing');
  await sam.follows('Devices');
  await stopFarend();
  for (const p of everyone) await p.sees('Reconnecting', undefined, 20_000);
  for (const p of everyone) await p.checksFit();
  await startFarend();
  for (const p of everyone) await p.seesNo('Reconnecting');
  await sam.follows('Cables');
  await sam.follows('Devices');
  await sam.sees('35 devices');
});

await step('A copy of the data folder brings back what was there', async () => {
  await stopFarend();
  cpSync(data, `${data}-copy`, { recursive: true });
  await startFarend();
  await sam.page.goto('/sites');
  await sam.presses('More for Saltbush Brewing');
  await sam.page.getByRole('menuitem', { name: 'Remove this site' }).click();
  await sam.types('Type Saltbush Brewing to go ahead', 'saltbush brewing');
  jo.expects(404); // their page has the site open, and asks why it was cut off
  await sam.presses('Remove it for good');
  await sam.sees('Welcome, Sam');
  await jo.sees('Saltbush Brewing has been removed');
  await jo.picture('removed-while-open');
  await stopFarend();
  rmSync(data, { recursive: true });
  renameSync(`${data}-copy`, data);
  await startFarend();
  await sam.page.goto('/sites');
  await sam.sees('Saltbush Brewing');
  await jo.follows('See all sites');
  await jo.follows('Saltbush Brewing');
  await jo.follows('Devices');
  await jo.sees('35 devices');
  jo.expects();
});

await step('A site saved to a file can be brought back beside itself', async () => {
  await sam.presses('More for Saltbush Brewing');
  const saving = sam.page.waitForEvent('download');
  await sam.page.getByRole('menuitem', { name: 'Save to a file' }).click();
  const file = await (await saving).path();
  const choosing = sam.page.waitForEvent('filechooser');
  await sam.presses('Bring back a saved site');
  await (await choosing).setFiles({ name: 'saltbush-brewing.farend.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await sam.sees('Add a second Saltbush Brewing?');
  await sam.sees(/37 devices, 33 cables/);
  await sam.presses('Add a second copy');
  await sam.sees('Saltbush Brewing is back');
  await sam.page.waitForURL('**/sites/*');
});

await step('They sign out, and the door is shut', async () => {
  const inside = sam.page.url();
  await sam.page.goto('/');
  await sam.page.waitForURL('**/sites'); // no front page for someone who is already in
  sam.expects(401);
  await sam.presses('You and Farend');
  await sam.page.getByRole('menuitem', { name: 'Sign out' }).click();
  await sam.page.waitForURL('**/sign-in');
  await sam.page.goto('/');
  await sam.follows('Sign in');
  await sam.page.waitForURL('**/sign-in');
  await sam.page.goto(inside);
  await sam.types('Email', 'sam@example.com');
  await sam.types('Password', 'a lead from every port');
  await sam.presses('Sign in');
  await sam.page.waitForURL(inside);
});

await finish(0);
