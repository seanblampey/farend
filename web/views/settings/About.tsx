// What this Farend is, and how to keep a copy of it.
import { Link } from 'wouter';
import { useSession } from '../../app/session.tsx';
import { Section } from './Section.tsx';
import s from './settings.module.css';

export function About() {
  const { app, backend, can } = useSession();
  return (
    <Section title="About Farend">
      <div className={s.about}>
        <p>{backend.mode === 'sample' ? 'Farend runs' : `This is version ${app?.version}. It runs`} on your own computer and sends nothing out. There is no account with us, nothing is counted, and it works with the internet unplugged. <Link to="~/welcome">See the front page again</Link></p>
        <div>
          <h3>Keep a copy</h3>
          {can('admin') && <p><b>Everything at once.</b> Stop Farend, copy its data folder, then start it again. The window where Farend was started says where the folder is. The copy can open your saved logins too, so keep it somewhere safe.</p>}
          {can('admin') && <p><b>Every day, by itself.</b> Farend keeps a copy of its database from each of the last seven days in that same folder. Its guide, docs/RUNNING.md, says how to go back to one. A dead disk takes these with it, so make your own copy as well.</p>}
          <p><b>One site at a time.</b> Open the site, go to Share and print, and save it to a file. That file can be brought into any other Farend.</p>
        </div>
        <p>Farend is made with other people’s open-source work. <a href={`${import.meta.env.BASE_URL}licences.txt`} target="_blank" rel="noreferrer">Read their licences</a></p>
      </div>
    </Section>
  );
}
