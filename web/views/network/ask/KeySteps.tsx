// How to make a key on a UniFi console, for someone who has never done it. Checked against UniFi Network 9, 10 and 11 in December 2026.
import { ExternalLink } from 'lucide-react';
import { ButtonLink } from '../../../ui/index.ts';
import s from './ask.module.css';
import { More } from './pieces.tsx';

/** `openAt` is the console's address once it makes sense, or '' while there is nothing to open. */
export function KeySteps({ openAt }: { openAt: string }) {
  return (
    <>
      <li className={s.step}>
        <h3>Open it and sign in</h3>
        <p>Go to that address itself, not to unifi.ui.com. A key made there, in Site Manager, is for Ubiquiti’s cloud and won’t work here. If your browser warns you about the certificate, carry on. That’s normal for a console.</p>
        {openAt && <ButtonLink href={`https://${openAt}`} target="_blank" rel="noreferrer" icon={<ExternalLink size={16} aria-hidden="true" />}><span>Open {openAt}</span></ButtonLink>}
      </li>
      <li className={s.step}>
        <h3>Find Integrations</h3>
        <p>In the Network app, look near the bottom of the menu on the left. If it isn’t there, go to <b>Settings</b>, then <b>Control Plane</b>, then <b>Integrations</b>.</p>
        <More title="It isn’t in either place">
          <ul>
            <li>Sign in as an admin who can change settings. People who can only look don’t see it.</li>
            <li>On some consoles, keys belong to people. Open the console’s own settings, go to <b>Admins &amp; Users</b>, choose yourself, then <b>API Keys</b>.</li>
            <li>Integrations came with UniFi Network 9, so anything older needs an update first.</li>
            <li>The first Cloud Key can’t make keys, and neither can UniFi Network on a computer without UniFi OS. Turn on SNMP for those switches and add an SNMP login instead.</li>
          </ul>
        </More>
      </li>
      <li className={s.step}>
        <h3>Make a key</h3>
        <p>Choose <b>Create New API Key</b> and call it Farend. If it asks how long the key should last, choose <b>Never Expires</b>. If it asks what the key may do, reading is enough. Copy it before you leave the page, because it’s only shown once.</p>
      </li>
    </>
  );
}
