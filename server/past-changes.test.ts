// Undo from the history: what is kept for it, for how long, and who gets to see it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCable, makeDevice, makeGroup, makeSite, makeTemplate, portEnd } from '../shared/make.ts';
import { PastChange } from '../shared/past-change.ts';
import { special } from '../shared/routes.ts';
import type { Activity, Op, Site } from '../shared/schema.ts';
import { STEPS, openDb, type Db } from './db.ts';
import type { Events } from './events.ts';
import type { Photos } from './photos.ts';
import { MOST_PAST, createSites, type SiteStore } from './sites.ts';
import { JPG, form } from './test-pictures.ts';
import { DAY, addSite, change, read, startKit, type Answer, type Kit } from './testkit.ts';

const camera = makeTemplate({ id: 'camera', maker: 'Generic', model: 'Camera', kind: 'camera', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 1 })] });
const cam = (id: string, name = `Camera ${id}`) => makeDevice({ id, name, templateId: 'camera', kind: 'camera', place: { type: 'room', roomId: null, spot: '' } });
const START: Op[] = [{ op: 'template.put', template: camera }, { op: 'device.add', device: cam('a') }, { op: 'device.add', device: cam('b') }, { op: 'cable.add', cable: makeCable({ id: 'c', a: portEnd('a', 'lan-1'), b: portEnd('b', 'lan-1') }) }];

describe('undo from the history', () => {
  let kit: Kit;
  let site: Site;
  beforeEach(async () => { kit = await startKit(); site = await addSite(kit); await change(kit.editor, site.id, START); });
  afterEach(() => kit.close());
  const history = async (id = site.id): Promise<Activity[]> => (await kit.viewer.call('activity', { id })).body;
  const past = (entry: number | string, id = site.id, who = kit.editor): Promise<Answer> => who.call('pastChange', { id, entry: String(entry) });
  const said = (r: Answer): [number, string] => [r.status, r.body.error];

  it('can go back on any change that is kept, and says which those are', async () => {
    await change(kit.editor, site.id, [{ op: 'device.remove', id: 'a' }]);
    const list = await history();
    expect(list.map((a) => a.canUndo)).toEqual([true, true, false]); // starting a site isn't a change to it
    const { body } = await past(list[0].id);
    expect(PastChange.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ undo: [{ op: 'device.add' }, { op: 'cable.add' }], left: { version: 3, devices: [], cables: [] }, lost: 0 });
    await change(kit.admin, site.id, body.undo);
    const { site: now } = await read(kit.viewer, site.id);
    expect([now.devices.map((d: { id: string }) => d.id).sort(), now.cables.length]).toEqual([['a', 'b'], 1]);
  });
  it('is still there after a restart', async () => {
    await change(kit.editor, site.id, [{ op: 'device.remove', id: 'a' }]);
    await kit.restart();
    const [newest] = await history();
    expect(newest.canUndo).toBe(true);
    expect((await past(newest.id)).body.undo).toHaveLength(2);
  });
  it('is only for people who can edit, and only for the site they ask about', async () => {
    const [newest, first] = await history();
    expect(said(await past(newest.id, site.id, kit.viewer))).toEqual([403, 'not-allowed']);
    expect(said(await past(newest.id, site.id, kit.stranger()))).toEqual([401, 'signed-out']);
    const other = await addSite(kit, 'Another');
    for (const r of [await past(newest.id, other.id), await past(first.id), await past(0), await past(-1), await past(1e12), await past('soon'), await past('1 OR 1=1'), await past(newest.id, 'nowhere')]) expect(said(r)).toEqual([404, 'not-found']);
    expect((await past(first.id)).body.message).toBe('That change was too long ago. Farend no longer has what it takes to undo it.');
  });
  it('brings a photo back for a week, and then says that it can’t', async () => {
    const meta = JSON.stringify({ on: { type: 'device', deviceId: 'a' }, caption: 'Up the ladder', width: 8, height: 16 });
    const photo = (await kit.editor.send('POST', special.addPhoto(site.id), form([{ name: 'meta', value: meta }, { name: 'photo', value: JPG, file: 'a.jpg', type: 'image/jpeg' }]))).body;
    await change(kit.editor, site.id, [{ op: 'photo.update', id: photo.id, patch: { caption: 'Above the door' } }, { op: 'device.remove', id: 'a' }]);
    const [newest] = await history();
    expect((await past(newest.id)).body).toMatchObject({ undo: [{ op: 'device.add' }, { op: 'cable.add' }, { op: 'photo.add' }, { op: 'photo.update' }], lost: 0 });
    // It clears up as it starts. The first time it only looks round, because it can't tell yet how long nobody has needed them.
    for (let n = 0; n < 2; n++) { kit.clock.pass(8 * DAY); await kit.restart(); }
    const editor = await kit.signIn('eddie@example.com');
    const { body } = await past(newest.id, site.id, editor);
    expect(body).toMatchObject({ undo: [{ op: 'device.add' }, { op: 'cable.add' }], lost: 1 });
    expect((await change(editor, site.id, body.undo)).status).toBe(200);
  });
});

describe('what is kept for undoing', () => {
  const place = { ...makeSite({ name: 'Saltbush Brewing' }), id: 'site_1' };
  let dir: string;
  let db: Db;
  let sites: SiteStore;
  const open = (): void => {
    db = openDb(dir);
    sites = createSites({ db, now: Date.now, events: { send: () => {}, cutSite: () => {} } as unknown as Events, photos: { follow: () => {} } as unknown as Photos });
  };
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-past-')); open(); sites.add(place, 'Sam', 'Started this site'); });
  afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const all = (id = place.id): Activity[] => {
    const list: Activity[] = [];
    for (let page = sites.activity(id, undefined); page.length; page = sites.activity(id, list.at(-1)!.id)) list.push(...page);
    return list;
  };
  const kept = (id = place.id): string[] => all(id).filter((a) => a.canUndo).map((a) => a.text);
  const rename = (name: string, id = place.id) => sites.change(id, [{ op: 'site.update', patch: { name } }], 'Sam', 'x');
  /** Long notes on so many cameras, to fill things up with. */
  const write = (cams: number, letter: string) => sites.change(place.id, Array.from({ length: cams }, (_, i): Op => ({ op: 'device.update', id: `cam-${i}`, patch: { notes: letter.repeat(4000) } })), 'Sam', 'x');
  const addCams = (n: number) => sites.change(place.id, [{ op: 'template.put', template: camera }, ...Array.from({ length: n }, (_, i): Op => ({ op: 'device.add', device: cam(`cam-${i}`) }))], 'Sam', 'x');

  it('is no more than so many changes, each site for itself', () => {
    sites.add({ ...place, id: 'site_2' }, 'Sam', 'Started this site');
    rename('Another', 'site_2');
    for (let i = 0; i < MOST_PAST.changes + 3; i++) rename(`Name ${i}`);
    const list = all();
    expect(list).toHaveLength(MOST_PAST.changes + 4);
    expect(list.map((a) => a.canUndo)).toEqual([...Array(MOST_PAST.changes).fill(true), ...Array(4).fill(false)]);
    expect(kept('site_2')).toHaveLength(1);
  });
  it('is no more than so many letters, and one change too big for that doesn’t push out the others', () => {
    addCams(2200);
    write(2200, 'a'); // nearly 9 million, with nothing before it to put back
    expect(kept()).toHaveLength(2);
    write(2200, 'b'); // twice that
    expect(all()[0].canUndo).toBe(false);
    expect(kept()).toHaveLength(2);
    write(600, 'c'); // nearly 5 million
    expect(kept()).toHaveLength(3);
    write(600, 'd');
    expect(kept()).toHaveLength(2); // the first long one made room, and with it everything older
    rename('One');
    expect(kept()).toHaveLength(3);
    const { letters } = db.get<{ letters: number }>('SELECT sum(length(doc)) AS letters FROM past_changes')!;
    expect(letters).toBeLessThanOrEqual(MOST_PAST.letters);
    expect(db.get('SELECT sum(size) AS letters FROM past_changes')).toEqual({ letters });
  });
  it('isn’t there for a change that is refused', () => {
    expect(() => sites.change(place.id, [{ op: 'site.update', patch: { name: 'Kept out' } }, { op: 'device.remove', id: 'nobody' }], 'Sam', 'x')).toThrow();
    expect(db.all('SELECT * FROM past_changes')).toEqual([]);
  });
  it('goes when the site goes', () => {
    rename('One');
    expect(db.all('SELECT * FROM past_changes')).toHaveLength(1);
    sites.remove(place.id);
    expect(db.all('SELECT * FROM past_changes')).toEqual([]);
  });
  it('starts from now on a Farend that had been keeping history without it', () => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
    const old = openDb(dir, STEPS.slice(0, 3));
    old.run('INSERT INTO sites (id, version, doc) VALUES (?, ?, ?)', place.id, 2, JSON.stringify({ ...place, version: 2 }));
    old.run('INSERT INTO activity (site_id, at, who, text, version) VALUES (?, ?, ?, ?, ?)', place.id, place.updatedAt, 'Sam', 'Did a thing', 2);
    old.close();
    open();
    rename('One');
    expect(all().map((a) => [a.text, a.canUndo])).toEqual([[expect.stringContaining('One'), true], ['Did a thing', false]]);
  });
});
