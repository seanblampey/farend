// The front page. Everything on it runs on the sample site with the same code as the real pages.
import { useMemo, useRef, useState } from 'react';
import { DEMO_SITE_ID, demoSite } from '../../../shared/demo/site.ts';
import { demoLive } from '../../../shared/demo/live.ts';
import { count } from '../../../shared/words.ts';
import { useReducedMotion } from '../../app/theme.ts';
import { siteLink } from '../../app/where.ts';
import { DoorSign } from '../../draw/DoorSign.tsx';
import { ButtonLink, Copy, Logo, PortLight, Tape, useTitle } from '../../ui/index.ts';
import { CableLine } from './CableLine.tsx';
import { Disagree } from './Disagree.tsx';
import s from './front.module.css';
import { Hero } from './Hero.tsx';
import { ScanDemo } from './ScanDemo.tsx';
import { WhatStops } from './WhatStops.tsx';

const READS = [
  ['Any network', 'Nothing', 'Every device that answers: its name, its maker, its address, what kind of thing it is, and whether it is still there.'],
  ['Switches that speak SNMP', 'The read-only name they use', 'What is in every port, link speeds, PoE watts, VLANs, and which switch feeds which.'],
  ['A UniFi console', 'An API key', 'All of that for every UniFi switch, plus who is on the Wi-Fi and the names you have already given things.'],
  ['A network somewhere else', 'The small helper, left running there', 'The same findings, sent home to your Farend.'],
  ['A spreadsheet', 'The file', 'Every device and cable in it, checked before anything is saved.'],
];

/** What the person at the door needs next: to set up a new Farend, to sign in, or neither, when this is only for looking around. */
export type Door = 'setup' | 'sign-in' | 'none';
const NEXT = { setup: { to: '/setup', words: 'Set up Farend' }, 'sign-in': { to: '/sign-in', words: 'Sign in' } };

export function Front({ door = 'none' }: { door?: Door }) {
  useTitle('Follow any cable to its far end');
  const site = useMemo(demoSite, []);
  const live = useMemo(() => demoLive(new Date().toISOString()), []);
  const rest = useRef<HTMLDivElement>(null);
  const [plugged, setPlugged] = useState(false);
  const still = useReducedMotion();
  const sample = `${location.origin}${location.pathname.replace(/\/$/, '')}${__DEMO_ONLY__ ? '/#' : ''}/demo${siteLink(DEMO_SITE_ID)}`;
  return (
    <div className={s.front}>
      <Hero site={site} live={live} buttons={door === 'none' ? (
        <>
          <ButtonLink look="main" size="large" to="/demo">Open the sample site</ButtonLink>
          {__DEMO_ONLY__ && <ButtonLink look="line" size="large" href="#yours" onClick={(e) => { e.preventDefault(); document.getElementById('yours')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }}>Put it on your network</ButtonLink>}
        </>
      ) : (
        <>
          <ButtonLink look="main" size="large" to={NEXT[door].to}>{NEXT[door].words}</ButtonLink>
          <ButtonLink look="line" size="large" to="/demo">{door === 'setup' ? 'Look around a sample first' : 'Open the sample site'}</ButtonLink>
        </>
      )} />
      <main ref={rest} className={s.rest}>
        <CableLine within={rest} onPlugged={setPlugged} />
        <i data-cable="" className={s.right} style={{ top: 0 }} />

        <section className={s.part}>
          <i data-cable="" className={s.right} style={{ bottom: 0 }} />
          <h2>Know what stops before you unplug it</h2>
          <p className={s.lead}>Farend knows the way from every device back to the internet, and where it gets its power. Pick something in the rack and see which rooms go dark without it.</p>
          <WhatStops site={site} />
        </section>

        <section className={s.part}>
          <i data-cable="" className={s.left} style={{ top: 0 }} /><i data-cable="" className={s.left} style={{ bottom: 0 }} />
          <h2>It fills itself in</h2>
          <p className={s.lead}>A network cable has eight wires, so a cable tester has eight lights. A Farend scan has eight steps, and you watch each one go through. All it needs to start is the network it is on.</p>
          <ScanDemo />
        </section>

        <section className={s.part}>
          <i data-cable="" className={s.right} style={{ top: 0 }} /><i data-cable="" className={s.right} style={{ bottom: 0 }} />
          <h2>It tells you when the record is wrong</h2>
          <p className={s.lead}>Someone moves a lead at five on a Friday and tells nobody. The next scan catches it, and one button puts the record right. These came from the sample site.</p>
          <Disagree site={site} live={live} />
        </section>

        <section className={s.part}>
          <i data-cable="" className={s.right} style={{ top: 0 }} /><i data-cable="" className={s.right} style={{ bottom: 0 }} />
          <h2>What it can read</h2>
          <table className={s.reads}>
            <thead><tr><th scope="col">If you have</th><th scope="col">Give it</th><th scope="col">It finds out</th></tr></thead>
            <tbody>{READS.map(([have, give, out]) => <tr key={have}><th scope="row">{have}</th><td>{give}</td><td>{out}</td></tr>)}</tbody>
          </table>
        </section>

        <section className={`${s.part} ${s.door}`}>
          <i data-cable="" className={s.left} style={{ top: 0 }} /><i data-cable="" className={s.left} style={{ bottom: 0 }} />
          <div className={s.steel}><div className={s.sign}><DoorSign site={site.name} rack="Main rack" url={sample} /></div></div>
          <div>
            <h2>Stick it on the rack door</h2>
            <p className={s.lead}>Print a sign with a QR code. The next person to open the door sees every port and every far end on their phone. No sign-in, and no way to change a thing.</p>
            <p>Farend prints cable labels and a drawing of each rack as well, for the folder that lives on top of the cabinet.</p>
          </div>
        </section>

        <section className={s.part} id="yours">
          <i data-cable="" className={s.left} style={{ top: 0 }} /><i data-cable="" className={s.left} style={{ bottom: 0 }} />
          <h2>It stays on your computer</h2>
          <div className={s.yours}>
            <p><b>It only looks.</b> Farend never changes a setting on your gear and never guesses a password.</p>
            <p><b>It keeps to itself.</b> No cloud and no account. Pull the internet out and it carries on.</p>
            <p><b>It is small.</b> One program and one folder, on a PC, a NAS or a Raspberry Pi.</p>
          </div>
          {__DEMO_ONLY__ && (
            <dl className={s.commands}>
              <div><dt>With Docker</dt><dd><Copy text="docker compose up -d" what="command" /></dd></div>
              <div><dt>With Node 22.18 or newer</dt><dd><Copy text="npm install && npm run build && npm start" what="command" /></dd></div>
            </dl>
          )}
        </section>

        <section className={`${s.part} ${s.end}`}>
          <div className={s.jack}><Tape>A-17</Tape><span className={s.hole} /><i data-cable="" /><PortLight state={plugged ? 'good' : 'off'} /></div>
          <div>
            <h2>{plugged ? 'You found the far end' : 'Nearly there'}</h2>
            <p className={s.lead}>Have a look around the sample site. It is a small brewery with {count(site.racks.length, 'rack')}, {count(site.devices.length, 'device')} and one till that has gone quiet.</p>
            <ButtonLink look="main" size="large" to="/demo">Open the sample site</ButtonLink>
          </div>
        </section>
        <footer className={s.foot}><Logo /><p>Nothing on this page was loaded from anywhere but here.</p></footer>
      </main>
    </div>
  );
}
