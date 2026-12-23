// The few things an admin can set, and equipment people have described themselves.
import { LIBRARY } from '../shared/library/index.ts';
import type { Settings, Template } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Handlers } from './http.ts';
import { Refusal, badRequest, notFound } from './problems.ts';

export function readSettings(db: Db): Settings {
  const row = db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'publicUrl');
  return { publicUrl: row?.value ?? '' };
}

/** Keeps just the part that says where Farend is, so '?x=1' or a password in front of the name never ends up in a QR code. */
function tidyUrl(url: string): string {
  if (!url) return '';
  const u = new URL(url);
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}

export function settingsHandlers({ db }: { db: Db }): Pick<Handlers, 'saveSettings' | 'equipment' | 'saveEquipment' | 'removeEquipment'> {
  return {
    saveSettings: ({ body }) => {
      db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', 'publicUrl', tidyUrl(body.publicUrl));
      return readSettings(db);
    },
    equipment: () => db.all<{ doc: string }>('SELECT doc FROM equipment ORDER BY id').map((r) => JSON.parse(r.doc) as Template),
    saveEquipment: ({ params, body }) => {
      if (body.id !== params.id) throw badRequest('The equipment type doesn’t match the address it was sent to.');
      if (LIBRARY.some((t) => t.id === body.id)) throw new Refusal(409, 'exists', 'That is one of Farend’s own equipment types. Save yours under a new name.');
      const made: Template = { ...body, custom: true };
      db.run('INSERT INTO equipment (id, doc) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET doc = excluded.doc', made.id, JSON.stringify(made));
      return made;
    },
    removeEquipment: ({ params }) => {
      // Sites keep their own copy of everything they use, so nothing already drawn changes.
      if (db.run('DELETE FROM equipment WHERE id = ?', params.id) === 0) throw notFound('That equipment type has already been removed.');
      return { ok: true };
    },
  };
}
