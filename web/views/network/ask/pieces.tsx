// Small things the three parts and their windows share.
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { useSite } from '../../../app/site.tsx';
import { Busy, Check, IconButton, PortLight, TextInput } from '../../../ui/index.ts';
import s from './ask.module.css';

/** One part: what it is for on the left, what you can do about it on the right. `id` is its heading's. */
export function Part({ id, title, about, children }: { id: string; title: string; about: ReactNode; children: ReactNode }) {
  return <div className={s.part}><div className={s.about}><h2 id={id} tabIndex={-1}>{title}</h2><p>{about}</p></div><div className={s.doing}>{children}</div></div>;
}

export type Tone = 'good' | 'bad' | 'plain' | 'busy';

/** What came of asking something: a light and the answer. `boxed` is for windows, where it has to be noticed. */
export function Outcome({ tone, boxed, children }: { tone: Tone; boxed?: boolean; children: ReactNode }) {
  return (
    <div className={s.outcome} data-tone={tone} data-boxed={boxed || undefined} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'busy' ? <Busy /> : <PortLight state={tone === 'plain' ? 'off' : tone} label={tone === 'good' ? 'It worked' : tone === 'bad' ? 'It didn’t work' : undefined} />}
      <div>{children}</div>
    </div>
  );
}

/** What a window has to say, near its buttons. On a small screen that can be out of sight, so it is brought into view each time `show` changes to something. */
export function News({ tone, show, children }: { tone: Tone; show: unknown; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (show) ref.current?.scrollIntoView({ block: 'nearest' }); }, [show]);
  return <div ref={ref} className={s.news}><Outcome boxed tone={tone}>{children}</Outcome></div>;
}

/** Extra help that stays out of the way until it is wanted. */
export function More({ title, children }: { title: string; children: ReactNode }) {
  return <details className={s.fold}><summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary><div className={s.foldBody}>{children}</div></details>;
}

/** A box for a key or a password. It isn't a real password box, or browsers would fill in Farend's own and offer to save this one. */
export function SecretInput({ what, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & { /** 'key', 'password' */ what: string; ref?: Ref<HTMLInputElement> }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={s.secret} data-shown={shown || undefined}>
      <TextInput {...p} className="num" autoCapitalize="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-bwignore />
      <IconButton icon={shown ? <EyeOff size={17} /> : <Eye size={17} />} label={shown ? `Hide the ${what}` : `Show the ${what}`} onClick={() => setShown((x) => !x)} />
    </div>
  );
}

/** Whether a new login is for every site. That is never where it starts, because at somebody else's site it would be told to strangers. */
export function EverySite({ checked, disabled, onChange }: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  const name = useSite((x) => x.site.name);
  return <Check checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} label="Use it at every site" hint={`It’s only for ${name} unless you tick this.`} />;
}
