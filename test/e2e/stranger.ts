// Somebody with nothing but the code from the sign on a rack door, on the lab's brewery. They can follow any cable there on
// their phone, and learn nothing that the people who look after the place wrote down for each other.
import { privateMac } from '../lab/makers.ts';
import type { Person } from './people.ts';
import { newcomer, setsUp, startFarend, step, theEnd } from './story.ts';

const ME = '10.20.0.10';
/** Written down about the main switch, and never for anyone with only the code. */
const OURS = {
  serial: 'SG04KJ9912', asset: 'SALT-0042', notes: 'The spare key hangs behind the third keg.', link: 'https://switch.brewery.example/',
  flag: 'The left fan rattles', portNote: 'Leave it alone while the bar is open.', caption: 'After the tidy-up',
};
/** A tablet somebody asked Farend to leave out. Nobody else hears about it, however much is shared. */
const HIDDEN = ['Taproom-iPad', 'Taproom iPad', '10.20.0.171', privateMac(1)];
const ADDRESS = /\b10\.20\.0\.\d+|\b[0-9a-f]{2}([:-][0-9a-f]{2}){5}\b|brewery\.example/i;

await startFarend(ME);
const sam = await newcomer('Sam');
const panel = sam.page.getByRole('complementary');
const site = (): string => /\/sites\/[^/?]+/.exec(sam.page.url())![0];
const opens = async (words: string, first: string | RegExp): Promise<void> => {
  await sam.page.keyboard.press('Control+k');
  await sam.types('Find anything', words, sam.page.getByRole('dialog'));
  await sam.page.getByRole('option', { name: first }).first().click();
};
const picks = (item: string): Promise<void> => sam.page.getByRole('menuitem', { name: item }).click();
const shares = async (more: boolean): Promise<void> => {
  await sam.page.getByRole('checkbox', { name: 'Show addresses and photos too' }).setChecked(more, { force: true });
  await sam.sees(more ? 'The code shows addresses and photos too' : 'Addresses and photos are private again');
};

let ash: Person;
/** Everything Farend has sent to Ash's phone since it was last looked at. */
let sent: Promise<string>[] = [];
const toldAsh = async (): Promise<string> => {
  const all = [...await Promise.all(sent), await ash.page.content()].join('\n').replaceAll(`http://${ME}:4870`, ''); // the page's own address is on the sign
  sent = [];
  return all;
};
/** Their phone asks for news once a minute, and at once when it is back on the network. Not in its first few seconds, when it has only just asked. */
const hearsNews = async (): Promise<void> => {
  await ash.page.waitForTimeout(5_000);
  await ash.page.evaluate(() => { dispatchEvent(new Event('online')); });
};
const neverSays = (all: string, ...things: (string | RegExp)[]): void => {
  for (const x of things) {
    const at = typeof x === 'string' ? all.indexOf(x) : all.search(x);
    if (at >= 0) throw new Error(`Ash was told ${x}: …${all.slice(Math.max(0, at - 60), at + 80)}…`);
  }
};
const finds = async (words: string, row: string | RegExp): Promise<void> => {
  await ash.types('Search this site', words);
  await ash.presses(row);
};

await step('Sam writes down everything at the brewery and puts it in its rack', async () => {
  await setsUp(sam);
  await sam.types('What is this place called?', 'Saltbush Brewing');
  await sam.presses('Scan this network');
  await sam.sees('things answered', undefined, 90_000);
  await sam.presses(/^Add all \d+ to the record$/);
  await sam.sees(/^Added 35 devices and \d+ cables to the record$/);
  await sam.follows('Put the gear in its rack');
  await sam.presses('Put all 8 in Main rack');
  await sam.sees(/^10 devices, \d+ units? free$/);
});

await step('They note down things about the main switch that are nobody else’s business', async () => {
  await opens('sbc-core', /^sbc-core/);
  await sam.presses('Edit', panel);
  const box = sam.page.getByRole('dialog', { name: 'Edit sbc-core' });
  await sam.types('Serial number', OURS.serial, box);
  await sam.types('Asset number', OURS.asset, box);
  await sam.types('Link to its page', OURS.link, box);
  await sam.types('Notes', OURS.notes, box);
  await sam.presses('Save changes', box);
  await box.waitFor({ state: 'hidden' });
  await sam.presses('More', panel);
  await picks('Flag it for a look');
  await sam.types('What needs a look?', OURS.flag, panel);
  await sam.presses('Flag it', panel);
  await sam.sees(OURS.flag, panel);
});

await step('They pin a photo to it', async () => {
  const choosing = sam.page.waitForEvent('filechooser');
  await sam.presses('Add', panel);
  await (await choosing).setFiles({ name: 'switch.jpg', mimeType: 'image/jpeg', buffer: await sam.page.screenshot({ type: 'jpeg' }) });
  await sam.sees('Photo added');
  await sam.presses('Open the photo', panel);
  const viewer = sam.page.getByRole('dialog', { name: 'Photo' });
  await sam.types('What does it show?', OURS.caption, viewer);
  const width = await viewer.getByRole('img').evaluate(async (img: HTMLImageElement) => { await img.decode(); return img.naturalWidth; });
  if (width !== 1360) throw new Error(`The photo came back ${width} wide`);
  await sam.presses('Close', viewer);
  await sam.sees('Caption saved');
});

await step('They label the port the taproom’s Wi-Fi is on, and hide a tablet', async () => {
  await opens('sbc-core port 17', /port 17/);
  await sam.presses('More', panel);
  await picks('Label this port');
  const box = sam.page.getByRole('dialog', { name: 'Label port 17 on sbc-core' });
  await sam.types('What is written on the label', 'BAR WIFI', box);
  await sam.types('Note', OURS.portNote, box);
  await sam.presses('Save the changes', box);
  await sam.sees('Port 17 is now labelled BAR WIFI');
  await sam.follows('Network');
  await sam.types('Search what was found', 'ipad');
  await sam.presses(/^Taproom.iPad/);
  await sam.presses('Hide it', panel);
  await sam.sees('Hidden from the list');
});

let sign = '';
await step('They make a code for the rack door', async () => {
  await sam.page.goto(`${site()}/share`);
  await sam.sees('A sign for the rack door');
  await sam.presses('Make a code');
  await sam.sees('The code is ready to print');
  await sam.sees('On, not opened yet');
  await sam.sees(/^The code uses this computer’s address, http:\/\/10\.20\.0\.10:4870/);
  sign = await sam.page.getByRole('link', { name: 'See what they see' }).getAttribute('href') ?? '';
  if (!/^http:\/\/10\.20\.0\.10:4870\/s\/[\w-]{22}$/.test(sign)) throw new Error(`The code opens ${sign}`);
});

await step('Ash, who has never heard of Farend, scans it and sees the rack', async () => {
  ash = await newcomer('Ash', { phone: true });
  ash.page.on('response', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) sent.push(r.text().catch(() => '')); });
  await ash.page.goto(sign);
  await ash.sees('Saltbush Brewing');
  await ash.sees('View only');
  await ash.sees('or tap a port on the rack');
  await ash.seesRacks();
});

await step('Somebody else has a phone that is too old, and is told so instead of seeing half a page', async () => {
  const lou = await newcomer('Lou', { phone: true });
  await lou.page.addInitScript(() => { Reflect.deleteProperty(HTMLElement.prototype, 'showPopover'); });
  await lou.page.goto(sign);
  await lou.sees('This browser is too old for Farend');
  await lou.checksFit();
  await lou.checksNames();
  await lou.leaves();
});

await step('They look for the taproom, and are told which port it is in', async () => {
  await finds('taproom', /^Taproom access point/);
  await ash.sees('sbc-core port BAR WIFI');
  await ash.sees('is plugged into');
  await ash.sees('Linked at 1 Gb');
  await ash.presses('Close');
  await ash.presses(/^Taproom access point/); // what was found is still there to pick from
  await ash.sees('is plugged into');
  await ash.page.goBack();
  await finds('sbc-core', /^sbc-core/);
  await ash.sees('On the network');
  await ash.sees('Flagged for a look'); // but not why
  await ash.sees(/^\d+ of \d+ in use$/);
  for (const name of ['Edit', 'Add', 'Connect a cable']) if (await ash.page.getByRole('button', { name, exact: true }).count()) throw new Error(`Ash was offered ${name}`);
});

await step('Nothing private was sent to their phone, not even out of sight', async () => {
  const all = await toldAsh();
  for (const word of ['BAR WIFI', 'Taproom access point', 'Battery backup']) if (!all.includes(word)) throw new Error(`Ash should have been told ${word}`);
  neverSays(all, ADDRESS, ...Object.values(OURS), ...HIDDEN, 'Sam Okafor', 'sam@example.com');
});

await step('The code opens that one page and no other door', async () => {
  ash.expects(400, 401, 403, 404, 405);
  const answers = await ash.page.evaluate(async ([id, token]) => {
    const asks: [string, string][] = [
      ['GET', '/api/sites'], ['GET', `/api/sites/${id}`], ['GET', `/api/sites/${id}/activity`], ['GET', `/api/sites/${id}/events`], ['GET', '/api/credentials'], ['GET', '/api/people'],
      ['PUT', `/api/sites/${id}/share`], ['POST', `/api/sites/${id}/ops`], ['POST', `/api/sites/${id}/scan`], ['DELETE', `/api/sites/${id}`], ['PUT', `/api/shared/${token}`], ['POST', `/api/shared/${token}`], ['DELETE', `/api/shared/${token}`],
    ];
    const said = await Promise.all(asks.map(async ([method, at]) => {
      const r = await fetch(at, { method, headers: { 'content-type': 'application/json', 'x-farend': '1' }, ...(method === 'GET' ? {} : { body: '{}' }) });
      return `${r.status} ${method} ${at}`;
    }));
    return said;
  }, [site().split('/')[2], sign.split('/s/')[1]]);
  const open = answers.filter((a) => !/^(401|404|405) /.test(a));
  if (open.length) throw new Error(`These should have been refused: ${open.join(', ')}`);
  await ash.page.goto('/sites');
  await ash.page.waitForURL('**/sign-in**');
  neverSays(await toldAsh(), ADDRESS, ...Object.values(OURS), 'Saltbush');
  ash.expects();
  await ash.page.goBack();
});

await step('Sam lets the code show addresses and photos, but what is private stays private', async () => {
  await sam.page.reload();
  await sam.sees('On, opened once');
  await shares(true);
  await ash.page.goto(sign);
  await finds('sbc-core', /^sbc-core/);
  await ash.sees('10.20.0.2');
  await ash.sees('Photos');
  const photo = ash.page.locator('section', { hasText: 'Photos' }).getByRole('img').last();
  await photo.scrollIntoViewIfNeeded(); // it only comes over once somebody gets there
  const width = await photo.evaluate(async (img: HTMLImageElement) => { if (!img.complete) await new Promise((ok) => { img.onload = img.onerror = ok; }); return img.naturalWidth; });
  if (width !== 1360) throw new Error(`Ash was sent a photo ${width} wide`);
  const { caption: _, ...rest } = OURS; // what a photo shows goes with it
  neverSays(await toldAsh(), ...Object.values(rest), ...HIDDEN, 'Sam Okafor', 'sam@example.com');
});

await step('They change their mind, and a phone that is already looking forgets the addresses', async () => {
  await shares(false);
  await toldAsh();
  await hearsNews();
  await ash.seesNo('10.20.0.2');
  await ash.seesNo('Photos');
  neverSays(await toldAsh(), ADDRESS, ...Object.values(OURS), ...HIDDEN);
});

await step('A new code shuts out everyone with the old one, at once', async () => {
  await sam.page.getByText('Stop old signs working').click();
  await sam.presses('Make a new code');
  await sam.presses('Make a new code', sam.page.getByRole('dialog'));
  await sam.sees('New code made. Print the signs again and swap them.');
  ash.expects(404);
  await hearsNews();
  await ash.sees('This code doesn’t open anything');
  await ash.checksNames();
  const old = sign;
  sign = await sam.page.getByRole('link', { name: 'See what they see' }).getAttribute('href') ?? '';
  if (sign === old) throw new Error('The new code is the old one');
  await ash.page.goto(sign);
  await ash.sees('or tap a port on the rack');
  ash.expects();
});

await step('Whoever looks after the place signs in from the same page, and lands at the same rack', async () => {
  await ash.types('Search this site', '');
  ash.expects(401);
  await ash.follows('Sign in to change it');
  await ash.types('Email', 'sam@example.com');
  await ash.types('Password', 'a lead from every port');
  await ash.presses('Sign in');
  await ash.page.waitForURL(/\/sites\/[^/]+\?at=rack\./);
  await ash.sees('Main rack');
  ash.expects();
});

await theEnd();
