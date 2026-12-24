// One person's first day with Farend, on the lab's brewery.
import { cpSync, readFileSync, renameSync, rmSync } from 'node:fs';
import type { Person } from './people.ts';
import { data, everyone, newcomer, onScreen, startFarend, step, stopFarend, theEnd } from './story.ts';

const ME = '10.20.0.10';
await startFarend(ME);
const sam = await newcomer('Sam');
let jo: Person;

await step('A new Farend asks for its first person, and wants the code from the screen it was started on', async () => {
  await sam.page.goto('/');
  await sam.sees('Follow any cable to its far end');
  await sam.follows('Set up Farend');
  await sam.sees('You’re the first one in');
  const code = /the code is (\S+)/.exec(onScreen())?.[1] ?? '';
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

await step('Before anything is written down, every page has a title and offers the first thing to do', async () => {
  for (const [page, title] of [['Racks', 'The racks at Saltbush Brewing'], ['Map', 'How everything at Saltbush Brewing connects'], ['Devices', 'Devices']] as const) {
    await sam.follows(page);
    await sam.lands(title);
    await sam.page.getByRole('button', { name: 'Add equipment', exact: true }).waitFor(); // one, and in plain sight
    await sam.checksFit();
    await sam.checksNames();
  }
  await sam.follows('Cables');
  await sam.presses('Connect a cable');
  await sam.sees('There is nothing to plug into yet.');
  await sam.presses('Cancel');
  await sam.follows(/^Network/); // and how much there is to look at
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
  await sam.sees(/^8 devices and (a shelf|\d+ shelves) put in Main rack, which is now \d+ units tall$/);
  await sam.seesNo('Not in a rack yet');
  // The message about adding everything has gone by now, so there is only one Undo, and it is this one's.
  await sam.presses('Undo', sam.page.getByRole('status'));
  await sam.sees('Undone: put 8 devices in Main rack');
  await sam.sees('8 devices to put in a rack');
  await sam.presses('Put all 8 in Main rack');
  await sam.sees(/^10 devices, \d+ units? free$/); // the recorder and the storage each stand on a shelf, which counts as one
  await sam.presses('Done');
  await sam.seesNo('Drag gear to move it. Pick an empty unit to fill it.');
  await sam.seesRacks();
});

await step('They search for the access point in the taproom, and follow its cable to the switch', async () => {
  await sam.page.keyboard.press('Control+k');
  await sam.types('Find anything', 'taproom', sam.page.getByRole('dialog'));
  await sam.sees('Sbc-core port 17 to Taproom access point');
  await sam.page.keyboard.press('Enter');
  await sam.lands('Taproom access point');
  const panel = sam.page.getByRole('complementary');
  await sam.sees('Wi-Fi access point, Ubiquiti U7-Pro', panel);
  await sam.presses(/^sbc-core\s*17/, panel);
  await sam.sees('Linked at 1 Gb', panel);
  await sam.sees('PoE+, up to 30 W', panel);
});

await step('A menu keeps its keys to itself, and Escape puts away the menu but not the card behind it', async () => {
  const panel = sam.page.getByRole('complementary');
  await sam.presses('More', panel);
  const menu = sam.page.getByRole('menu');
  await menu.waitFor();
  await sam.page.keyboard.press('e'); // would start moving equipment about
  await sam.page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await sam.sees('Linked at 1 Gb', panel);
  await sam.seesNo('Drag gear to move it. Pick an empty unit to fill it.');
});

await step('They unplug it by mistake, and one Undo plugs it back in', async () => {
  const panel = sam.page.getByRole('complementary');
  await sam.presses('Unplug it', panel);
  await sam.sees(/but no cable is recorded\./, panel);
  await sam.presses('Undo', sam.page.getByRole('status'));
  await sam.sees('Linked at 1 Gb', panel);
});

await step('They write down what that cable looks like, which no scan can tell', async () => {
  const panel = sam.page.getByRole('complementary');
  await sam.seesNo('Cat 6');
  await sam.presses(/^Cable/, panel);
  await sam.sees('Not written down', panel);
  await sam.presses('Edit', panel);
  const box = sam.page.getByRole('dialog', { name: /^Edit/ });
  await box.getByLabel('Type').selectOption({ label: 'Cat 6' });
  await box.getByRole('radio', { name: 'Yellow' }).check({ force: true });
  await sam.presses('Save the changes', box);
  await sam.sees('Yellow Cat 6', panel);
  await sam.seesNo('Not written down');
});

await step('They run a new lead to a jack in the wall, and closing the window by mistake loses nothing', async () => {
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
  await sam.page.goBack(); // one step back, and not out of the window
  await sam.presses('Use these words', box);
  await sam.presses('Close', box);
  await sam.sees('Close without saving?');
  await sam.presses('Keep editing');
  await sam.presses('Connect', box);
  await sam.sees('sbc-core port 24 now goes to Wall jack behind the bar');
  await sam.sees('33 cables');
  await sam.sees('BAR-1', sam.page.getByRole('complementary'));
  await sam.sees('Written down by hand', sam.page.getByRole('complementary'));
});

await step('They print labels for the cables, and only the ones that came out count as printed', async () => {
  // This browser has no print window. A page hears the same two things from one whether somebody printed or changed their mind.
  await sam.page.evaluate(() => { window.print = () => { for (const heard of ['beforeprint', 'afterprint']) dispatchEvent(new Event(heard)); }; });
  await sam.follows('Share and print');
  await sam.page.getByRole('radio', { name: 'Cable labels' }).check({ force: true });
  const unprinted = async (n: number): Promise<void> => { await sam.page.getByRole('option', { name: `Only new or changed ones (${n})`, includeHidden: true }).waitFor({ state: 'attached' }); };
  await unprinted(33);
  await sam.presses(/^Print \d+ sheets?$/);
  await sam.sees('Did the labels come out right?');
  await sam.presses('No');
  await sam.seesNo('Did the labels come out right?');
  await unprinted(33);
  await sam.presses(/^Print \d+ sheets?$/);
  await sam.presses('Yes, they did');
  await sam.sees('33 cables marked as labelled');
  await unprinted(0);
  // The message about the new lead may still be up, with an Undo of its own.
  await sam.presses('Undo', sam.page.getByRole('status').locator('> div', { hasText: 'marked as labelled' }));
  await unprinted(33);
});

await step('They look for the tills in the list of devices, and going back returns to the one they opened before', async () => {
  await sam.follows('Devices');
  await sam.sees('35 devices on the network');
  await sam.types('Find a device', 'till');
  await sam.sees('3 of 37 devices');
  const card = (name: RegExp): Promise<void> => sam.page.getByRole('complementary', { name }).waitFor();
  for (const till of [/^till-1/i, /^till-2/i]) { await sam.presses(till); await card(till); }
  await sam.page.goBack();
  await card(/^till-1/i);
  await sam.page.goForward();
  await card(/^till-2/i);
  await sam.sees('3 of 37 devices');
});

await step('They walk the map with the keys alone, into a card and back out of it', async () => {
  const { keyboard } = sam.page;
  await sam.page.getByRole('link', { name: 'Map', exact: true }).first().press('Enter');
  await sam.lands('How everything at Saltbush Brewing connects');
  await keyboard.press('ArrowDown');
  const place = sam.page.locator('main li button:focus');
  const name = (await place.textContent())!.split(',')[0]!;
  await keyboard.press('Enter');
  await sam.lands(name);
  await keyboard.press('Escape');
  await place.filter({ hasText: name }).waitFor({ state: 'attached' });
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
  await jo.lands('Sites');
  await jo.follows('Saltbush Brewing');
  await jo.page.waitForURL('**/sites/*');
  await jo.lands('The racks at Saltbush Brewing');
  await jo.follows('Devices');
  await jo.sees('35 devices');
  const add = jo.page.getByRole('button', { name: /add equipment/i });
  if (await add.count()) throw new Error('Someone who can only look was offered Add equipment');
  jo.expects();
});

await step('With letters half as large again, nothing is out of reach on a small laptop or a small phone', async () => {
  const site = new URL(jo.page.url()).pathname.replace('/devices', '');
  for (const [who, width, height] of [[sam, 1280, 800], [jo, 360, 740]] as const) {
    const [before, at] = [who.page.viewportSize()!, who.page.url()];
    await who.page.setViewportSize({ width, height });
    await who.readsAt(24);
    for (const to of [site, `${site}/map`, `${site}/devices`, `${site}/cables`, `${site}/network`, `${site}/history`, `${site}/share`, '/sites', '/equipment', '/equipment?as=list', '/settings', '/welcome']) {
      await who.page.goto(to);
      await who.page.locator('h1').first().waitFor({ state: 'attached' });
      if (to === site) await who.seesRacks();
      await who.checksFit();
    }
    await who.readsAt(16);
    await who.page.setViewportSize(before);
    await who.page.goto(at);
  }
});

await step('Jo is allowed to change things, and then not any more, and the phone in their hand knows at once', async () => {
  const may = sam.page.getByRole('combobox', { name: 'What Jo Marsh can do' });
  const add = jo.page.getByRole('button', { name: 'Add equipment' });
  await may.selectOption('editor');
  await jo.sees('You’re now an editor. You can change sites and scan.');
  await add.waitFor();
  await may.selectOption('viewer');
  await jo.sees('You’re now a viewer. You can look, but not change anything.');
  await add.waitFor({ state: 'detached' });
});

await step('Farend is stopped and started again, and nothing is lost', async () => {
  await sam.page.goto('/sites');
  await sam.follows('Saltbush Brewing');
  await sam.follows('Devices');
  await stopFarend();
  for (const p of everyone) await p.sees('Reconnecting', undefined, 20_000);
  for (const p of everyone) await p.checksFit();
  await startFarend(ME);
  for (const p of everyone) await p.seesNo('Reconnecting');
  await sam.follows('Cables');
  await sam.follows('Devices');
  await sam.sees('35 devices');
});

await step('They remove the wrong thing, and find that out too late for Undo, but the history can still put it back', async () => {
  await sam.presses(/^sbc-core/);
  const panel = sam.page.getByRole('complementary');
  await sam.presses('More', panel);
  await sam.page.getByRole('menuitem', { name: 'Remove from the record' }).click();
  await sam.sees('You can undo this straight away, or later from History.');
  await sam.presses('Remove it');
  await sam.sees('34 devices');
  await sam.page.reload();
  await sam.sees('34 devices');
  await sam.follows('History');
  await sam.seesNo('Your last change'); // the page has forgotten, but Farend hasn't
  await sam.presses('Undo this', sam.page.getByRole('listitem').filter({ hasText: 'removed sbc-core' }));
  await sam.sees('Undo this change?');
  await sam.presses('Undo it');
  await sam.sees(/^Undone: removed sbc-core/);
  await sam.follows('Cables');
  await sam.sees('33 cables');
  await sam.follows('Devices');
  await sam.sees('35 devices');

  await jo.page.goto(sam.page.url().replace(/devices.*/, 'history'));
  await jo.sees('removed sbc-core');
  if (await jo.page.getByRole('button', { name: 'Undo this' }).count()) throw new Error('Someone who can only look was offered an undo');
  await jo.page.goBack();
  await jo.sees('35 devices');
});

await step('A copy of the data folder brings back what was there', async () => {
  await stopFarend();
  cpSync(data, `${data}-copy`, { recursive: true });
  await startFarend(ME);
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
  await startFarend(ME);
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
  await sam.sees('Add a copy of Saltbush Brewing?');
  await sam.sees(/37 devices, 33 cables/);
  await sam.presses('Add the copy');
  await sam.sees('Saltbush Brewing (copy) added');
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
  await sam.lands('The racks at Saltbush Brewing');
  await sam.seesRacks();
});

await theEnd();
