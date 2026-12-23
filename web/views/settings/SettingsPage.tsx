// You, the people you let in, and the few things that can be set. Editors and viewers see only their own parts.
import { useSession } from '../../app/session.tsx';
import { Page, useTitle } from '../../ui/index.ts';
import { About } from './About.tsx';
import { Address } from './Address.tsx';
import { Look } from './Look.tsx';
import { People } from './People.tsx';
import s from './settings.module.css';
import { You } from './You.tsx';

export function SettingsPage() {
  const { can } = useSession();
  useTitle('Settings');
  return (
    <Page title="Settings">
      <div className={s.sections}>
        <You />
        {can('admin') && <People />}
        {can('admin') && <Address />}
        <Look />
        <About />
      </div>
    </Page>
  );
}
