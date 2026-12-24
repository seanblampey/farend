// Files to keep, to send, or to open in something else.
import { FileDown, FileJson, FileSpreadsheet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cablesToCsv, devicesToCsv } from '../../../../shared/csv.ts';
import { count } from '../../../../shared/words.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useCanEdit, useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, say } from '../../../ui/index.ts';
import s from './files.module.css';
import { fileName, saveFile } from './save.ts';

export function FilesTab() {
  const site = useSite((x) => x.site);
  const store = useSiteStore();
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const [busy, setBusy] = useState(false);

  const saveAll = async () => {
    setBusy(true);
    try {
      const file = await backend.exportSite(site.id);
      saveFile(fileName(site.name, '.farend.json'), JSON.stringify(file), 'application/json');
      say('Saved. Look in your downloads.');
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); } finally { setBusy(false); }
  };
  const saveSheet = (what: 'devices' | 'cables') => {
    const now = store.getState().site;
    saveFile(fileName(now.name, `-${what}.csv`), what === 'devices' ? devicesToCsv(now) : cablesToCsv(now), 'text/csv');
    say('Saved. Look in your downloads.');
  };
  const rows = (n: number): string => (n ? `${count(n, 'row')}, opens in Excel, Numbers or Google Sheets` : 'Nothing to put in it yet');
  const inside = [[site.racks, 'rack'], [site.devices, 'device'], [site.cables, 'cable'], [site.photos, 'photo']] as const;
  return (
    <div className={s.files}>
      <File icon={<FileJson size={22} aria-hidden="true" />} title="The whole site" inside={inside.filter(([list]) => list.length).map(([list, one]) => count(list.length, one)).join(', ') || 'Nothing in the record yet'}
        action={<Button look="main" icon={<FileDown size={17} aria-hidden="true" />} busy={busy} onClick={() => void saveAll()}>Save the site</Button>}>
        <p>One file with everything in the record. Keep a copy somewhere safe before a big change, or bring it into another Farend from its list of sites.</p>
        <p>It holds your notes, addresses and serial numbers, so be careful who gets it. History and scan results stay here.</p>
      </File>
      <File icon={<FileSpreadsheet size={22} aria-hidden="true" />} title="Devices, as a spreadsheet" inside={rows(site.devices.length)}
        action={<Button icon={<FileDown size={17} aria-hidden="true" />} disabled={!site.devices.length} onClick={() => saveSheet('devices')}>Save devices</Button>}>
        <p>One row for each device, with its place, addresses, serial number and asset tag. Handy for a stocktake, an insurance list or checking warranties.{canEdit && ' Fill in what is missing, then bring it back in from the Devices page.'}</p>
      </File>
      <File icon={<FileSpreadsheet size={22} aria-hidden="true" />} title="Cables, as a spreadsheet" inside={rows(site.cables.length)}
        action={<Button icon={<FileDown size={17} aria-hidden="true" />} disabled={!site.cables.length} onClick={() => saveSheet('cables')}>Save cables</Button>}>
        <p>One row for each cable, with both ends, its label, colour and length. {canEdit ? 'Good for a lot of changes at once: edit it, then bring it back in from the Cables page.' : 'Good for sending to a contractor, or comparing with their own list.'}</p>
      </File>
    </div>
  );
}

const File = ({ icon, title, inside, action, children }: { icon: ReactNode; title: string; /** What is in it. */ inside: string; action: ReactNode; children: ReactNode }) => (
  <section className={s.file}>
    <span className={s.icon}>{icon}</span>
    <div className={s.words}><h2>{title}</h2><p className={s.inside}>{inside}</p>{children}</div>
    <div className={s.action}>{action}</div>
  </section>
);
