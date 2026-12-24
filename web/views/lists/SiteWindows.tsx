// The windows for a site that is already here, or is on its way back: rename, remove, and bring back from a file.
import { Check, FileDown } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import type { SiteFile } from '../../../shared/routes.ts';
import type { Site, SiteCard } from '../../../shared/schema.ts';
import { count, fileName, listOf } from '../../../shared/words.ts';
import type { Backend } from '../../app/backend.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { createSiteStore } from '../../app/site-store.ts';
import { ago, useNow } from '../../app/time.ts';
import { Button, Dialog, Field, TextInput, saveFile, say, startHere, useChanged } from '../../ui/index.ts';
import { AboutSite, isTaken, nameSlip, TWICE, type Typed } from './NewSite.tsx';
import { openSiteFile, wrongFromOutside } from './site-file.ts';
import s from './sites.module.css';
import { copyName, MOST, partsOf, sameName } from './sites.ts';

/** The whole site in one file. True when it was handed over. */
export async function saveSite(backend: Backend, c: { id: string; name: string }): Promise<boolean> {
  try {
    return saveFile(fileName(c.name, '.farend.json'), JSON.stringify(await backend.exportSite(c.id)), 'application/json');
  } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); return false; }
}

/** No site is open here, so one is opened for just long enough to change it. That way the change saves, undoes and explains itself like any other. */
export function RenameSite({ card, others, onChanged, onClose }: { card: SiteCard; others: SiteCard[]; onChanged: () => void; onClose: () => void }) {
  const { backend } = useSession();
  const [typed, setTyped] = useState<Typed>({ name: card.name, code: card.code, address: card.address });
  const changed = useChanged(typed);
  const [slip, setSlip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const wrong = nameSlip(typed);
    setSlip(wrong);
    if (wrong) return;
    const next = { name: typed.name.trim(), code: typed.code.trim(), address: typed.address.trim() };
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== card[k as keyof Typed]));
    if (!Object.keys(patch).length) { onClose(); return; }
    setBusy(true);
    try {
      const deaf: Backend = Object.create(backend, { listen: { value: () => () => {} } }) as Backend; // no need to follow along with everyone else's changes
      const store = createSiteStore(deaf, await backend.site(card.id));
      store.subscribe((now, before) => { if (!now.saving && before.saving) onChanged(); }); // also when someone presses Undo in the message
      if (await store.getState().change([{ op: 'site.update', patch }], patch.name ? `Renamed to ${patch.name}` : 'Site details changed')) onClose();
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); } finally { setBusy(false); }
  };
  return (
    <Dialog title={`Change ${card.name}`} width={620} unsaved={changed} onClose={onClose} onSubmit={() => void save()} foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Save changes</Button></>}>
      <AboutSite typed={typed} onType={(t) => { setTyped(t); if (slip && t.name.trim()) setSlip(null); }} others={others} own onOwn={() => {}} slip={slip} />
    </Dialog>
  );
}

/** The one thing in Farend that can't be undone, so it asks for the name, and offers a copy to keep. */
export function RemoveSite({ card, onRemoved, onClose }: { card: SiteCard; onRemoved: () => void; onClose: () => void }) {
  const { backend } = useSession();
  const [typed, setTyped] = useState('');
  const [copy, setCopy] = useState<'none' | 'busy' | 'saved'>('none');
  const [busy, setBusy] = useState(false);
  const sure = sameName(typed, card.name);
  const keep = async () => { setCopy('busy'); setCopy(await saveSite(backend, card) ? 'saved' : 'none'); };
  const remove = async () => {
    if (!sure || busy) return;
    setBusy(true);
    try { await backend.removeSite(card.id); say(`${card.name} removed`); onRemoved(); onClose(); } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); setBusy(false); }
  };
  return (
    <Dialog title={`Remove ${card.name}?`} width={520} onClose={onClose} onSubmit={() => void remove()} foot={<><Button look="plain" onClick={onClose}>Keep it</Button><Button type="submit" look="danger" disabled={!sure} busy={busy}>Remove it for good</Button></>}>
      <p>{listOf(partsOf(card)) || 'This site'}, with every photo and note and all of its history, will be gone for everyone who uses this Farend. It can’t be undone.</p>
      <div className={s.keep}>
        <p role="status">{copy === 'saved' ? <><Check size={16} aria-hidden="true" /> A copy is in your downloads. You can bring it back from this page.</> : 'Save a copy first and you can bring it back later, though not its history.'}</p>
        <Button size="small" icon={<FileDown size={15} />} busy={copy === 'busy'} onClick={() => void keep()}>{copy === 'saved' ? 'Save again' : 'Save a copy'}</Button>
      </div>
      <Field label={`Type ${card.name} to go ahead`}>
        <TextInput value={typed} spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
      </Field>
    </Dialog>
  );
}

type Found = { step: 'reading'; name: string } | { step: 'wrong'; name: string; problem: string } | { step: 'ready'; name: string; file: SiteFile };
/** Picks a file, then says what is in it, or what is wrong with it, before anything is added. */
export function useBringBack({ cards, onMade }: { cards: SiteCard[]; onMade: (site: Site) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<Found | null>(null);
  const pick = () => input.current?.click();
  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again after fixing it
    if (!file) return;
    const wrong = wrongFromOutside(file.name, file.size);
    if (wrong) { setFound({ step: 'wrong', name: file.name, problem: wrong }); return; }
    setFound({ step: 'reading', name: file.name });
    try {
      const read = openSiteFile(await file.text());
      setFound(read.ok ? { step: 'ready', name: file.name, file: read.file } : { step: 'wrong', name: file.name, problem: read.problem });
    } catch { setFound({ step: 'wrong', name: file.name, problem: 'This browser couldn’t read the file. Check it is still there, then choose it again.' }); }
  };
  return {
    pick,
    window: (
      <>
        <input ref={input} type="file" hidden aria-label="A saved site" accept=".json,application/json" onChange={(e) => void onChange(e)} />
        {found && <BringBack key={found.step} found={found} cards={cards} onPick={pick} onMade={onMade} onClose={() => setFound(null)} />}
      </>
    ),
  };
}

function BringBack({ found, cards, onPick, onMade, onClose }: { found: Found; cards: SiteCard[]; onPick: () => void; onMade: (site: Site) => void; onClose: () => void }) {
  const [refused, setRefused] = useState<string | null>(null);
  if (found.step === 'reading') return <Dialog title="Reading the file" onClose={onClose}><p>Having a look at {found.name}.</p></Dialog>;
  const problem = found.step === 'wrong' ? found.problem : refused;
  if (problem || found.step === 'wrong') {
    return (
      <Dialog title="That file can’t be used" onClose={onClose} foot={<><Button look="plain" onClick={onClose}>Never mind</Button><Button ref={startHere} look="solid" onClick={onPick}>Choose another file</Button></>}>
        <p>{problem}</p>
        <p className="quiet">You chose {found.name}.</p>
      </Dialog>
    );
  }
  return <Ready file={found.file} cards={cards} onRefused={setRefused} onMade={onMade} onClose={onClose} />;
}

function Ready({ file, cards, onRefused, onMade, onClose }: { file: SiteFile; cards: SiteCard[]; onRefused: (why: string) => void; onMade: (site: Site) => void; onClose: () => void }) {
  const { backend } = useSession();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const { site, exportedAt } = file;
  // Kept from when the window opened, or it would find the copy itself the moment that is in the list.
  const [here] = useState(() => cards.find((c) => c.id === site.id) ?? cards.find((c) => sameName(c.name, site.name)));
  const [others] = useState(cards);
  const [name, setName] = useState(() => (here ? copyName(site.name, cards.map((c) => c.name)) : site.name));
  const changed = useChanged(name);
  const [slip, setSlip] = useState(false);
  const bring = async () => {
    if (busy) return;
    if (!name.trim()) { setSlip(true); return; }
    setBusy(true);
    try { const made = await backend.importSite({ ...file, site: { ...site, name: name.trim() } }); say(here ? `${made.name} added` : `${made.name} is back`); onMade(made); } catch (e) { onRefused(asBackendError(e).message); }
  };
  return (
    <Dialog title={here ? `Add a copy of ${site.name}?` : `Bring back ${site.name}?`} unsaved={changed} onClose={onClose} onSubmit={() => void bring()}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button ref={startHere} type="submit" look="main" busy={busy}>{here ? 'Add the copy' : 'Bring it back'}</Button></>}>
      <p>This was saved {ago(exportedAt, now)}. It holds {listOf([...partsOf({ racks: site.racks.length, devices: site.devices.length, cables: site.cables.length }), ...(site.photos.length ? [count(site.photos.length, 'photo')] : [])], 4) || 'no equipment yet'}.</p>
      {here && <p>{here.id === site.id ? 'That site is still here' : 'There is a site with that name here already'}, and it stays just as it is. The copy goes in beside it.</p>}
      {here && (
        <Field label="What to call the copy" error={slip ? 'Give the copy a name' : null} hint={isTaken(name, others) && TWICE}>
          <TextInput value={name} maxLength={MOST.name} onChange={(e) => { setName(e.target.value); setSlip(false); }} />
        </Field>
      )}
      <p className="quiet">History and scan results aren’t kept in the file, so those start fresh.</p>
    </Dialog>
  );
}
