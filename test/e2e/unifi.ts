// The day the key to the UniFi console arrives, on the lab's house full of UniFi. Its switches keep SNMP turned off, so
// until then nobody can say what is plugged in where.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { data, newcomer, onScreen, setsUp, startFarend, step, theEnd } from './story.ts';

const KEY = 'a-key-made-for-the-lab';
await startFarend('10.20.0.50');
const sam = await newcomer('Sam');

await step('A first scan finds everything in the house, but not what is plugged in where', async () => {
  await setsUp(sam);
  await sam.types('What is this place called?', 'Home');
  await sam.presses('Scan this network');
  await sam.sees('things answered', undefined, 90_000);
  await sam.presses(/^Add all \d+ to the record$/);
  await sam.sees(/^Added 11 devices to the record$/);
});

await step('The page says why, and leads to where a key goes', async () => {
  await sam.presses('Ask the switches');
  await sam.presses('Add a UniFi console');
  await sam.sees('Farend filled this in. It’s the address of “Gateway”.');
});

const box = sam.page.getByRole('dialog');
await step('The wrong key is refused, with what to do next', async () => {
  await sam.types('Paste the key here', 'a-key-for-some-other-console', box);
  await sam.presses('Save and try it', box);
  await sam.sees(/did not accept that key\. Make a new one on the console itself/, box, 40_000);
});

await step('The right key works, and the next scan uses it', async () => {
  await sam.types('Paste the key here', KEY, box);
  await sam.presses('Try again', box);
  await sam.sees('It works', undefined, 40_000);
  await sam.picture('it-works');
  await sam.presses('Scan now');
  await sam.sees('answered so far');
  await sam.sees('things answered', undefined, 90_000);
});

await step('Every cable the console knows about goes into the record', async () => {
  await sam.presses(/^Add all \d+/);
  await sam.sees(/^Added .*cables? to the record$/);
  await sam.follows('Devices');
  await sam.types('Find a device', 'lounge tv');
  await sam.presses(/^Lounge TV/);
  await sam.sees('Study switch', sam.page.getByRole('complementary'));
});

await step('What nobody could put a name to gets one, and then so do the cables that had to wait for it', async () => {
  await sam.follows(/^Network/);
  await sam.sees('The network knows what Device at 10.20.0.3 is');
  await sam.sees('The network has a name for TV or streamer at 10.20.0.32');
  await sam.picture('names-at-last');
  await sam.presses(/^Update all \d+$/);
  await sam.sees(/^Games console is plugged into Garage switch port 3/);
  await sam.picture('cables-that-waited');
  await sam.presses(/^Add (both|all \d+) to the record$/);
  await sam.sees(/^Nothing right now/);
  await sam.follows('Devices');
  await sam.presses('Show all'); // it was still looking for the television
  await sam.sees('Games console');
  await sam.seesNo(/ at 10\.20\.0\./);
  await sam.presses(/^Games console/);
  await sam.sees('Garage switch', sam.page.getByRole('complementary'));
});

await step('The key is for this house only, so no other site can use it', async () => {
  const house = sam.page.url();
  await sam.page.goto('/sites?new=1');
  const adding = sam.page.getByRole('dialog', { name: 'Add a site' });
  await sam.types('Name', 'Holiday house', adding);
  await sam.presses('Add the site', adding);
  await sam.lands('The racks at Holiday house');
  await sam.follows('Network');
  await sam.sees('Add a UniFi console');
  if (await sam.page.getByRole('list', { name: 'Saved logins' }).count()) throw new Error('The other site was offered the key to this house');
  sam.expects(400);
  const said = await sam.page.evaluate(async (home) => {
    const [login] = await (await fetch('/api/credentials')).json() as { id: string; siteId: string | null }[];
    const here = location.pathname.split('/')[2];
    const r = await fetch(`/api/sites/${here}/scan`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-farend': '1' }, body: JSON.stringify({ targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: [login.id] }) });
    return { isTheirs: home.includes(`/sites/${login.siteId}/`), isElsewhere: here !== login.siteId, answer: await r.text() };
  }, house);
  if (!said.isTheirs || !said.isElsewhere || !said.answer.includes('belongs to another site')) throw new Error(`It should have been refused: ${JSON.stringify(said)}`);
  sam.expects();
  await sam.page.goto(house);
  await sam.sees('Lounge TV');
});

await step('Nothing gives the key away', async () => {
  const pages = await sam.page.evaluate(async () => {
    const get = async (at: string): Promise<string> => (await fetch(at)).text();
    const id = location.pathname.split('/')[2];
    return Promise.all(['/api/state', '/api/credentials', '/api/sites', `/api/sites/${id}`, `/api/sites/${id}/activity`].map(get));
  });
  const files = readdirSync(data, { recursive: true }).map((f) => join(data, String(f))).filter((f) => statSync(f).isFile());
  const all: [string, string][] = [['the screen it was started on', onScreen()], ['the page', await sam.page.content()], ...pages.map((p, i): [string, string] => [`reply ${i}`, p]), ...files.map((f): [string, string] => [f, readFileSync(f, 'latin1')])];
  if (files.length < 2 || pages.some((p) => p.length < 20)) throw new Error('There was less to look through than there should be');
  const told = all.filter(([, words]) => words.includes(KEY)).map(([place]) => place);
  if (told.length) throw new Error(`The key can be read in ${told.join(', ')}`);
});

await theEnd();
