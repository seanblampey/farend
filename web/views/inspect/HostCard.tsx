// Something the scan found. It may not be in the record yet.
import { EyeOff, Plus } from 'lucide-react';
import { matchHosts } from '../../../shared/live.ts';
import { lookup } from '../../../shared/lookup.ts';
import { DEVICE_KINDS } from '../../../shared/words.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { Button, Copy, DeviceIcon, Fact, Facts, State, say } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { Card } from './Card.tsx';
import s from './inspect.module.css';
import { Jump, Section } from './parts.tsx';

export function HostCard({ hostKey }: { hostKey: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const patchLive = useSite((x) => x.patchLive);
  const select = useSite((x) => x.select);
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const now = useNow();
  const h = live.hosts.find((x) => x.key === hostKey);
  if (!h) return <Card subject={hostKey} title="No longer on the network">
    <Section><p className="quiet">The last scan didn’t find this one.</p></Section>
  </Card>;
  const recordedAs = lookup(site).device.get(matchHosts(site, live).device.get(h.key) ?? '');
  const hidden = live.hidden.includes(h.key);
  const hide = async (yes: boolean) => {
    patchLive((l) => ({ ...l, hidden: yes ? [...l.hidden, h.key] : l.hidden.filter((k) => k !== h.key) }));
    try {
      await backend.hideHost(site.id, h.key, yes);
      if (yes) { select(null); say('Hidden from the list', { action: { label: 'Undo', run: () => void hide(false) } }); }
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); }
  };
  const via = live.hosts.find((x) => x.key === h.wifiVia);
  const title = h.name || h.model || h.maker || h.ips[0] || 'Something with no name';
  return (
    <Card subject={h.key} icon={<DeviceIcon kind={h.kind} size={21} />} title={title} sub={[DEVICE_KINDS[h.kind].one, h.maker].filter((x) => x && x !== title).join(', ')}>
      <Section>
        <Facts>
          <Fact name="Right now">{h.online ? <State tone="good">On the network</State> : <><State tone="plain">Gone quiet</State><span className="quiet">, last answered {ago(h.lastSeen, now)}</span></>}</Fact>
          <Fact name="In the record">{recordedAs ? <Jump to={{ type: 'device', id: recordedAs.id }}>{recordedAs.name}</Jump> : 'Not yet'}</Fact>
          <Fact name={h.ips.length > 1 ? 'Addresses' : 'Address'}>{h.ips.map((ip) => <div key={ip}><Copy text={ip} what="address" /></div>)}</Fact>
          <Fact name="MAC">{h.mac && <Copy text={h.mac} what="hardware address" />}</Fact>
          <Fact name="Model">{h.model}</Fact>
          <Fact name="Runs">{h.system}</Fact>
          <Fact name="On Wi-Fi through">{via?.name}</Fact>
          <Fact name="First seen">{ago(h.firstSeen, now)}</Fact>
        </Facts>
        {canEdit && !recordedAs && (
          <div className={s.buttons}>
            <Button size="small" look="solid" icon={<Plus size={15} />} onClick={() => openEditor({ type: 'device-new', hostKey: h.key })}>Add to the record</Button>
            <Button size="small" icon={<EyeOff size={15} />} onClick={() => void hide(!hidden)}>{hidden ? 'Stop hiding it' : 'Hide it'}</Button>
          </div>
        )}
      </Section>
      {h.because.length > 0 && <Section title={`Why we think it’s ${/^[aeiou]/i.test(DEVICE_KINDS[h.kind].one) ? 'an' : 'a'} ${DEVICE_KINDS[h.kind].one.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`}><ul className={s.reasons}>{h.because.map((b) => <li key={b}>{b}</li>)}</ul></Section>}
      {h.privateMac && <Section><p className="quiet">Its MAC is made up, which phones and laptops do for privacy. It can change, so Farend may see it as something new one day.</p></Section>}
      {h.services.length > 0 && <Section title="What it answers to"><Facts>{h.services.map((x) => <Fact key={`${x.proto}${x.port}`} name={x.name}>{x.detail || `${x.proto === 'udp' ? 'UDP' : 'Port'} ${x.port}`}</Fact>)}</Facts></Section>}
      {h.names.length > 1 && <Section title="What it calls itself"><ul className={s.reasons}>{h.names.map((n) => n.name).filter((n, i, a) => a.indexOf(n) === i).map((n) => <li key={n}>{n}</li>)}</ul></Section>}
    </Card>
  );
}
