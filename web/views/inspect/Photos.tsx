// Photos pinned to a rack, device, port or cable.
import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Photo, PhotoOn } from '../../../shared/schema.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { Button, Dialog, Field, TextInput, say } from '../../ui/index.ts';
import s from './inspect.module.css';
import { Section } from './parts.tsx';

const LONGEST = 2400;

/** Shrinks a photo before it is sent, turned the right way up. Phones take pictures far bigger than a label needs. */
async function prepare(file: File): Promise<{ file: Blob; width: number; height: number }> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
  if (!blob) throw new Error('That photo could not be read.');
  return { file: blob, width: canvas.width, height: canvas.height };
}

const sameThing = (a: PhotoOn, b: PhotoOn): boolean => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());

export function Photos({ on }: { on: PhotoOn }) {
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const siteId = useSite((x) => x.site.id);
  const all = useSite((x) => x.site.photos);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const photos = all.filter((p) => sameThing(p.on, on));
  if (!photos.length && !canEdit) return null;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let added = 0;
    for (const f of files) {
      const ready = await prepare(f).catch(() => null);
      if (!ready) { say(`${f.name} isn’t a photo this browser can read.`, { tone: 'bad' }); continue; }
      try { await backend.addPhoto(siteId, { on, caption: '', ...ready }); added++; } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); break; }
    }
    setBusy(false);
    if (added) say(added === 1 ? 'Photo added' : `${added} photos added`);
  };
  const shown = photos.find((p) => p.id === open);
  return (
    <Section title="Photos" end={canEdit && <Button size="small" icon={<ImagePlus size={15} />} busy={busy} onClick={() => input.current?.click()}>Add</Button>}>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      {photos.length
        ? <ul className={s.photos}>{photos.map((p) => <li key={p.id}><button type="button" onClick={() => setOpen(p.id)} aria-label={p.caption || 'Open the photo'}><img src={backend.photoUrl(siteId, p.id)} alt={p.caption} loading="lazy" decoding="async" /></button></li>)}</ul>
        : <p className="quiet">A photo of the real thing helps the next person find it.</p>}
      {shown && <Viewer photo={shown} url={backend.photoUrl(siteId, shown.id)} onClose={() => setOpen(null)} />}
    </Section>
  );
}

function Viewer({ photo, url, onClose }: { photo: Photo; url: string; onClose: () => void }) {
  const canEdit = useCanEdit();
  const change = useSite((x) => x.change);
  const now = useNow();
  const [caption, setCaption] = useState(photo.caption);
  const save = () => { if (caption.trim() !== photo.caption) void change([{ op: 'photo.update', id: photo.id, patch: { caption: caption.trim() } }], 'Caption saved'); };
  return (
    <Dialog title={photo.caption || 'Photo'} width={920} onClose={() => { save(); onClose(); }} onSubmit={() => { save(); onClose(); }}
      foot={<>{canEdit && <Button look="danger" icon={<Trash2 size={16} />} onClick={() => { void change([{ op: 'photo.remove', id: photo.id }], 'Photo removed'); onClose(); }}>Remove</Button>}<Button type="submit">Close</Button></>}>
      <img src={url} alt={photo.caption || 'The photo'} width={photo.width} height={photo.height} className={s.bigPhoto} />
      {canEdit && <Field label="What does it show?"><TextInput value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} /></Field>}
      <p className="quiet">Added {ago(photo.takenAt, now)}{photo.by && ` by ${photo.by}`}</p>
    </Dialog>
  );
}
