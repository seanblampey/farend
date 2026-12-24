import { Cable, Pencil, Tag, Unplug } from 'lucide-react';
import { useState } from 'react';
import { bareJack, hostName, portLive } from '../../../shared/live.ts';
import { portLight } from '../../../shared/light.ts';
import { endKey, isPanel, lookup, poeText, portInfo, portName, runsOnPoe, templateOf } from '../../../shared/lookup.ts';
import { dependsOnCable, farEnd, wholeRun } from '../../../shared/trace.ts';
import { count, isPowerPort, listOf, speedText, wattsText } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { Socket } from '../../draw/Socket.tsx';
import { Button, Fact, Facts, MenuItem, PortLight, Tape } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { Card, Checked, Find, MoreMenu } from './Card.tsx';
import s from './inspect.module.css';
import { Jump, Section } from './parts.tsx';
import { Photos } from './Photos.tsx';
import { RunView } from './RunView.tsx';
import { StopsList } from './StopsList.tsx';
import { WorthOn } from './Worth.tsx';

export function PortCard({ deviceId, portId }: { deviceId: string; portId: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const change = useSite((x) => x.change);
  const canEdit = useCanEdit();
  const [flagging, setFlagging] = useState(false);
  const l = lookup(site);
  const d = l.device.get(deviceId);
  const info = portInfo(site, deviceId, portId);
  if (!d || !info) return null;
  const of = { type: 'port', deviceId, portId } as const;
  const panel = isPanel(d);
  const cable = l.cableAt.get(endKey(deviceId, portId)) ?? (panel ? l.cableAt.get(endKey(deviceId, portId, 'back')) : undefined);
  const run = wholeRun(site, { deviceId, portId });
  const far = panel ? farEnd(site, { deviceId, portId, side: 'back' }) : farEnd(site, { deviceId, portId });
  const other = panel && !far.title ? farEnd(site, { deviceId, portId }) : far;
  const light = portLight(site, live, deviceId, portId);
  const now = portLive(site, live, deviceId, portId);
  const note = d.ports[portId];
  const power = isPowerPort(info.kind);
  const type = templateOf(site, d);
  const poe = poeText(type, info.group);
  const stops = cable ? dependsOnCable(site, cable.id) : [];
  const connect = () => openEditor({ type: 'cable-new', from: { type: 'port', deviceId, portId, side: panel && l.cableAt.has(endKey(deviceId, portId)) ? 'back' : 'front' } });
  const speed = now.state === 'up' ? speedText(now.port?.speed ?? null) : '';
  const most = speedText(info.group.speed);
  const bare = cable || panel || power ? null : bareJack(site, live, of);
  const title = other.title || (bare?.state === 'seen' ? bare.title : light.words);
  // Only a switch can say what is on its own ports. At the far end of its cables it would be telling a till that a till is on it.
  const isOwn = now.from?.deviceId === deviceId;
  const seen = isOwn ? now.seen.map((h) => hostName(site, live, h)).filter((name, _, all) => all.length > 1 || name !== title) : [];

  return (
    <Card subject={`${deviceId}/${portId}`} icon={<Socket kind={info.kind} plug={cable?.color} light={panel ? null : light.light} />} title={title}
      sub={<><Tape look={cable?.status === 'flagged'}>{portName(site, deviceId, portId)}</Tape> on <Jump to={{ type: 'device', id: deviceId }}>{d.name}</Jump></>}
      menu={(
        <MoreMenu of={of} flagged={cable?.status === 'flagged'} onFlag={cable && (() => setFlagging(true))} onRemove={cable && (() => void change([{ op: 'cable.remove', id: cable.id }], 'Unplugged'))} removeWords="Unplug it">
          <MenuItem icon={<Tag size={16} />} onSelect={() => openEditor({ type: 'port', deviceId, portId })}>Label this port</MenuItem>
          {cable ? <MenuItem icon={<Pencil size={16} />} onSelect={() => openEditor({ type: 'cable', id: cable.id })}>Edit the cable</MenuItem> : <MenuItem icon={<Cable size={16} />} onSelect={connect}>Connect a cable</MenuItem>}
        </MoreMenu>
      )}>
      {cable && <Checked status={cable.status} flag={cable.flag} flagging={flagging} onDone={() => setFlagging(false)} onSet={(patch) => void change([{ op: 'cable.update', id: cable.id, patch }], patch.status === 'flagged' ? 'Flagged' : 'Marked as checked')} />}
      <WorthOn targets={[of, ...(bare?.on ?? [])]} run={run} />
      {!panel && !power && light.words !== title && <p className={s.light}><PortLight state={light.light} />{light.words}</p>}
      {run.cables.length > 0
        ? <Section><RunView run={run} /></Section>
        : bare?.detail ? <Section><p className="quiet">{bare.detail}</p></Section>
          : bare?.state === 'free' && poe && !runsOnPoe(type, info.group) && <Section><p className="quiet">A free port with {poe.replace(/, up to (.+)/, ', so it can power a phone, camera or access point up to $1')}.</p></Section>}
      <Section>
        <Facts>
          <Fact name="Speed">{speed && most && speed !== most ? `${speed} now, up to ${most}` : speed || (most && `Up to ${most}`)}</Fact>
          <Fact name="Power">{[now.powering && `Giving ${wattsText(now.port?.watts ?? null) || 'power'}`, poe].filter(Boolean).join('. ')}</Fact>
          <Fact name="VLAN">{now.port?.vlan || note?.vlan}</Fact>
          <Fact name="On this port">{seen.length > 0 && <>{listOf(seen, 4)}</>}</Fact>
          <Fact name="The switch says">{isOwn && now.port && [now.port.name, now.port.alias].filter(Boolean).join(', ')}</Fact>
          <Fact name="Errors">{!!now.port?.errors && `${count(now.port.errors, 'error')} since the switch started`}</Fact>
          <Fact name="Note">{note?.note}</Fact>
        </Facts>
        <div className={s.buttons}>
          <Find to={of} />
          {canEdit && !cable && <Button size="small" look="solid" icon={<Cable size={15} />} onClick={connect}>Connect a cable</Button>}
          {canEdit && cable && <Button size="small" icon={<Unplug size={15} />} onClick={() => void change([{ op: 'cable.remove', id: cable.id }], 'Unplugged')}>Unplug it</Button>}
        </div>
      </Section>
      {stops.length > 0 && <Section title={`Pull it out and ${stops.length === 1 ? 'one thing loses' : `${count(stops.length, 'thing')} lose`} the internet`}><StopsList ids={stops} /></Section>}
      <Photos on={{ type: 'port', deviceId, portId }} />
    </Card>
  );
}
