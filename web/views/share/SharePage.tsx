// Share and print: a code for the rack door, labels for the cables, sheets for the wall, and files to keep.
import { useMemo } from 'react';
import { useLocation, useSearch } from 'wouter';
import { useSite } from '../../app/site.tsx';
import { printLink, textToTarget, type Sheet } from '../../app/where.ts';
import { Page, Segments, useTitle } from '../../ui/index.ts';
import { FilesTab } from './files/FilesTab.tsx';
import { LabelsTab } from './labels/LabelsTab.tsx';
import { PortsTab } from './ports/PortsTab.tsx';
import { RacksTab } from './racks/RacksTab.tsx';
import s from './share.module.css';
import { SignTab } from './sign/SignTab.tsx';

const TABS: { value: Sheet; name: string; short: string }[] = [
  { value: 'sign', name: 'Door sign', short: 'Sign' }, { value: 'labels', name: 'Cable labels', short: 'Labels' }, { value: 'racks', name: 'Rack sheets', short: 'Racks' },
  { value: 'ports', name: 'Port lists', short: 'Ports' }, { value: 'files', name: 'Files', short: 'Files' },
];
const CHOICES = TABS.map((t) => ({ value: t.value, label: <><span className={s.long}>{t.name}</span><span className={s.short}>{t.short}</span></> }));

export function SharePage() {
  const site = useSite((x) => x.site);
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch());
  const tab: Sheet = TABS.find((t) => t.value === asked.get('print'))?.value ?? 'sign';
  const at = asked.get('at');
  // A link from somewhere else can say which rack or device it is about.
  const about = useMemo(() => { const t = textToTarget(at); return t?.type === 'rack' || t?.type === 'device' ? t : null; }, [at]);
  useTitle(`${TABS.find((t) => t.value === tab)?.name}, ${site.name}`);
  return (
    <Page title="Share and print" intro="A code for the rack door, labels for the cables, sheets for the wall, and files to keep.">
      <div className={s.tabs}><Segments label="What to share or print" value={tab} onChange={(t) => go(printLink(site.id, t), { replace: true })} options={CHOICES} /></div>
      {tab === 'sign' && <SignTab first={about?.type === 'rack' ? about.id : null} />}
      {tab === 'labels' && <LabelsTab first={about} />}
      {tab === 'racks' && <RacksTab first={about?.type === 'rack' ? about.id : null} />}
      {tab === 'files' && <FilesTab />}
      {tab === 'ports' && <PortsTab first={about?.type === 'device' ? about.id : null} />}
    </Page>
  );
}
