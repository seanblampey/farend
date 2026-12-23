// Who can use this Farend, and what each of them may do.
import { Ellipsis, KeyRound, Pencil, Trash2, UserRoundPlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { count } from '../../../shared/words.ts';
import type { Role, User } from '../../../shared/schema.ts';
import { asBackendError, useLoad, useSession } from '../../app/session.tsx';
import { useNow } from '../../app/time.ts';
import { Bone, Button, Confirm, IconButton, Menu, MenuItem, MenuRule, Select, Table, say } from '../../ui/index.ts';
import { AddPerson } from './AddPerson.tsx';
import { ChangeName } from './ChangeName.tsx';
import { ChangePassword } from './ChangePassword.tsx';
import { lastHere, lastHereInFull } from './last-here.ts';
import { NewPassword } from './NewPassword.tsx';
import { ROLES, ROLE_ORDER } from './roles.ts';
import { Section } from './Section.tsx';
import s from './settings.module.css';
import { useWayBack } from './way-back.ts';

type Open = { what: 'add' } | { what: 'name' | 'password' | 'remove'; person: User } | { what: 'step-down'; role: Role };

/** A long one goes on to a second line before its @, not in the middle of a word. */
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf('@');
  return <span>{address.slice(0, at)}<wbr />{address.slice(at)}</span>;
}

export function People() {
  const { backend, user: me, refresh } = useSession();
  const { data, problem, reload, set } = useLoad(() => backend.people(), [backend]);
  const now = useNow();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useWayBack(!!open, heading);
  const latest = useRef<User[]>([]);
  latest.current = data ?? [];
  const put = (next: User[]) => { latest.current = next; set(next); };
  const replace = (user: User) => put(latest.current.map((x) => (x.id === user.id ? user : x)));

  /** Shown at once, and put back if the server says no. */
  const setRole = async (person: User, role: Role, undoing = false) => {
    replace({ ...person, role });
    try {
      replace(await backend.updatePerson(person.id, { role }));
      say(`${person.name} is ${undoing ? '' : 'now '}${ROLES[role].one}${undoing ? ' again' : ''}`, undoing ? {} : { action: { label: 'Undo', run: () => void setRole({ ...person, role }, person.role, true) } });
    } catch (e) {
      replace(person);
      say(asBackendError(e).message, { tone: 'bad' });
    }
  };
  const remove = async (person: User) => {
    try {
      await backend.removePerson(person.id);
      put(latest.current.filter((x) => x.id !== person.id));
      say(`${person.name} can’t get in any more`);
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); }
  };
  const stepDown = async (role: Role) => {
    if (!me) return;
    try { await backend.updatePerson(me.id, { role }); await refresh(); say(`You are now ${ROLES[role].one}`); } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); }
  };

  const admins = data?.filter((x) => x.role === 'admin').length ?? 0;
  const isMe = (x: User) => x.id === me?.id;
  /** Why someone's role can't be changed, or null when it can. */
  const stuck = (x: User): string | null => (!isMe(x) ? null : backend.mode === 'sample' ? 'You stay an admin here' : admins < 2 ? 'You’re the only admin' : null);

  return (
    <Section title="People" heading={heading} about={(
      <>
        <p>Who can use this Farend, and what they can do.</p>
        <ul className={s.legend}>{ROLE_ORDER.map((r) => <li key={r}><b>{ROLES[r].name}:</b> {ROLES[r].can}</li>)}</ul>
      </>
    )}>
      <div className={s.top}>
        <p>{data ? (data.length === 1 ? 'Just you so far' : count(data.length, 'person', 'people')) : !problem && <Bone width={70} />}</p>
        <Button look="solid" icon={<UserRoundPlus size={16} aria-hidden="true" />} disabled={!data} onClick={() => setOpen({ what: 'add' })}>Add someone</Button>
      </div>
      {data ? (
        <div className={s.people}>
          <Table label="People who can use this Farend" rows={data} rowKey={(x) => x.id} columns={[
            { key: 'name', title: 'Person', sort: (x) => x.name, cell: (x) => <span className={s.person}><span>{x.name}{isMe(x) && x.name !== 'You' && <i> (you)</i>}</span>{x.email && <Email address={x.email} />}</span> },
            { key: 'role', title: 'Role', width: '176px', cell: (x) => (stuck(x)
              ? <span className={s.stuck}><span>{ROLES[x.role].name}</span><span>{stuck(x)}</span></span>
              : (
                <Select aria-label={`What ${x.name} can do`} value={x.role} onChange={(e) => { const role = e.target.value as Role; if (isMe(x)) setOpen({ what: 'step-down', role }); else void setRole(x, role); }}>
                  {ROLE_ORDER.map((r) => <option key={r} value={r}>{ROLES[r].name}</option>)}
                </Select>
              )) },
            { key: 'seen', title: 'Last here', width: '172px', sort: (x) => (isMe(x) ? '9' : x.lastSeenAt), cell: (x) => (isMe(x) ? 'Here now' : (
              <>
                <span className={s.short}>{lastHere(x.lastSeenAt, now)}</span>
                <span className={s.long}>{lastHereInFull(x.lastSeenAt, now)}</span>
              </>
            )) },
            { key: 'more', title: '', width: '52px', cell: (x) => (
              <Menu label={x.name} align="end" button={<IconButton icon={<Ellipsis size={18} />} label={`More for ${x.name}`} />}>
                <MenuItem icon={<Pencil size={17} />} onSelect={() => setOpen({ what: 'name', person: x })}>Change the name</MenuItem>
                {!(isMe(x) && backend.mode === 'sample') && <MenuItem icon={<KeyRound size={17} />} onSelect={() => setOpen({ what: 'password', person: x })}>{isMe(x) ? 'Change your password' : 'Set a new password'}</MenuItem>}
                <MenuRule />
                <MenuItem icon={<Trash2 size={17} />} bad={!isMe(x)} disabled={isMe(x)} onSelect={() => setOpen({ what: 'remove', person: x })}>Remove</MenuItem>
                {isMe(x) && <p className={s.why}>You can’t remove yourself. Another admin can.</p>}
              </Menu>
            ) },
          ]} />
        </div>
      ) : problem ? (
        <div className={s.lost}><p>{problem.message}</p><Button onClick={() => void reload()}>Try again</Button></div>
      ) : (
        <div className={s.people} role="status" aria-label="Loading people">{[62, 48, 55].map((w) => <div key={w} className={s.ghost}><Bone width={`${w / 2}%`} /><Bone width={`${w / 3}%`} height={11} /></div>)}</div>
      )}

      {open?.what === 'add' && <AddPerson onAdded={(user) => put([...latest.current, user].sort((a, b) => a.name.localeCompare(b.name)))} onClose={close} />}
      {open?.what === 'name' && <ChangeName person={open.person} isYou={isMe(open.person)} onChanged={(user) => { replace(user); if (isMe(user)) void refresh(); }} onClose={close} />}
      {open?.what === 'password' && (isMe(open.person) ? <ChangePassword onClose={close} /> : <NewPassword person={open.person} onClose={close} />)}
      {open?.what === 'remove' && (
        <Confirm title={`Remove ${open.person.name}?`} action="Remove them" onYes={() => remove(open.person)} onClose={close}>
          They’re signed out straight away and can’t get back in. What they changed stays in the history, under their name.
        </Confirm>
      )}
      {open?.what === 'step-down' && (
        <Confirm title="Stop being an admin?" action={`Make me ${ROLES[open.role].one}`} onYes={() => stepDown(open.role)} onClose={close}>
          You won’t be able to look after people or change these settings any more, and only another admin can make you one again.
        </Confirm>
      )}
    </Section>
  );
}
