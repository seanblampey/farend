import { Cable, ExternalLink, Pencil } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { deviceLive, portsInUse, spareOn, switchFor } from '../../../shared/live.ts';
import { aboutDevice, canAnswer, endKey, isPanel, lookup, portsOf, templateOf, whereIs } from '../../../shared/lookup.ts';
import { lossWithout } from '../../../shared/power.ts';
import { farEnd, followFrom, pathToInternet } from '../../../shared/trace.ts';
import { count, isPowerPort, takesPower } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { DeviceFace } from '../../draw/Face.tsx';
import { boxesOf, socketSide } from '../../draw/flat.ts';
import { plugOf } from '../../draw/lead.ts';
import { Button, Confirm, Copy, DeviceIcon, Fact, Facts, MenuItem, State, say } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { hasPortList } from '../share/ports/which.ts';
import { Card, Checked, Find, MoreMenu, useFrame } from './Card.tsx';
import s from './inspect.module.css';
import { Losses } from './Losses.tsx';
import { Fold, Jump, Section } from './parts.tsx';
import { Photos } from './Photos.tsx';
import { PortList } from './PortList.tsx';
import { PathView, RunView } from './RunView.tsx';
import { WorthOn } from './Worth.tsx';

/** Where the sample's own gear is. */
const MADE_UP = /^https?:\/\/10\.20\.0\./;
const noSuchPage = (e: MouseEvent): void => { e.preventDefault(); say('This address is made up, so there is no page there. For your own gear, this opens its own web page.'); };

export function DeviceCard({ id }: { id: string }) {
  const isSample = useSession().backend.mode === 'sample';
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const change = useSite((x) => x.change);
  const canEdit = useCanEdit();
  const now = useNow();
  const [flagging, setFlagging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { zoomTo } = useFrame();
  const l = lookup(site);
  const d = l.device.get(id);
  if (!d) return null;
  const t = templateOf(site, d);
  const of = { type: 'device', id } as const;
  const { state, host } = deviceLive(site, live, id);
  const ports = [...portsOf(t).values()];
  const outlets = ports.filter((p) => p.kind === 'outlet');
  const cables = l.cablesOf.get(id) ?? [];
  const { used, all } = portsInUse(site, live, d);
  // With one port there is no list to make, and more to say about where it goes.
  const only = all.length === 1 ? all[0] : null;
  const spare = spareOn(site, live, d);
  const free = isPanel(d) ? [] : [...spare.ports, ...spare.slots]; // the jacks of a panel mostly have a cable behind them already
  const firstFree = free[0] ?? ports.find((p) => !isPowerPort(p.kind) && !l.cableAt.has(endKey(id, p.id)));
  const side = socketSide(t);
  const path = pathToInternet(site, id);
  // Nothing in a patch panel can stop: it only comes out, with every cable through it.
  const [ifGone, thing] = isPanel(d) ? ['Take it out and', 'thing'] : ['If this stops,', 'other thing'];
  const fedBy = ports.filter((p) => takesPower(p.kind)).map((p) => farEnd(site, { deviceId: id, portId: p.id })).filter((f) => f.title);
  const read = switchFor(site, live, id)?.readAt;
  const isOldNews = state === 'up' && !!read && !!live.lastScan && Date.parse(read) < Date.parse(live.lastScan.finishedAt);
  const remove = () => change([{ op: 'device.remove', id }], `${d.name} removed`);

  return (
    <Card subject={id} icon={<DeviceIcon kind={d.kind} size={21} />} title={d.name} sub={aboutDevice(site, d)}
      menu={(
        <MoreMenu of={of} flagged={d.status === 'flagged'} onFlag={() => setFlagging(true)} onRemove={() => (cables.length ? setRemoving(true) : void remove())} removeWords="Remove from the record"
          prints={[hasPortList(site, d) && { sheet: 'ports', words: 'Print a port list' }, cables.length > 0 && { sheet: 'labels', words: 'Print cable labels' }]}>
          <MenuItem icon={<Pencil size={16} />} onSelect={() => openEditor({ type: 'device', id })}>Edit the details</MenuItem>
          {firstFree && <MenuItem icon={<Cable size={16} />} onSelect={() => openEditor({ type: 'cable-new', from: { type: 'port', deviceId: id, portId: firstFree.id, side: 'front' } })}>Connect a cable</MenuItem>}
        </MoreMenu>
      )}>
      <Checked status={d.status} flag={d.flag} flagging={flagging} onDone={() => setFlagging(false)} onSet={(patch) => void change([{ op: 'device.update', id, patch }], patch.status === 'flagged' ? 'Flagged' : 'Marked as checked')} />
      <WorthOn targets={[of]} run={only ? followFrom(site, { deviceId: id, portId: only.id }) : undefined} />
      <Section>
        <Facts>
          {canAnswer(d, t) && (
            <Fact name="Right now">
              {state === 'up' ? <State tone="good">On the network</State>
                : state === 'quiet' ? <><State tone={d.watch ? 'bad' : 'plain'}>Gone quiet</State>{host && <span className="quiet">, last answered {ago(host.lastSeen, now)}</span>}</>
                  : <State tone="plain">Not seen on the network</State>}
            </Fact>
          )}
          <Fact name="Address">{d.ip && <span className={s.address}><Copy text={d.ip} what="address" />{d.link && <a href={d.link} target="_blank" rel="noreferrer" className={s.out} onClick={isSample && MADE_UP.test(d.link) ? noSuchPage : undefined}>Open its page<ExternalLink size={13} aria-hidden="true" /></a>}</span>}</Fact>
          <Fact name="Where">{d.place.type === 'rack' ? <Jump to={{ type: 'rack', id: d.place.rackId }}>{whereIs(site, d)}</Jump> : whereIs(site, d)}</Fact>
          <Fact name="Power from">{fedBy.length > 0 && fedBy.map((f, i) => <span key={i} className={s.supply}>{f.deviceId ? <Jump to={{ type: 'device', id: f.deviceId }}>{f.title}</Jump> : f.title}{f.detail && `${f.run.end.type === 'port' ? '' : ','} ${f.detail}`}</span>)}</Fact>
        </Facts>
        <div className={s.buttons}><Find to={of} />{canEdit && <Button size="small" onClick={() => openEditor({ type: 'device', id })}>Edit</Button>}</div>
      </Section>

      {only && (l.cableAt.has(endKey(id, only.id)) ? <Section title="Plugged into"><RunView run={followFrom(site, { deviceId: id, portId: only.id })} /></Section>
        : <Section title="Plugged into" end={canEdit && <Button size="small" onClick={() => openEditor({ type: 'cable-new', from: { type: 'port', deviceId: id, portId: only.id, side: 'front' } })}>Connect it</Button>}><p className="quiet">Nobody has written down where its cable goes.</p></Section>)}

      {all.length > 1 && (
        <Section title="Ports" end={<span className="quiet num">{used.length} of {all.length} in use</span>}>
          {t.form === 'rack' && boxesOf(t, side).length > 4 && (
            <figure className={s.face}>
              <DeviceFace template={t} side={side} label={`The ${side === 'rear' ? 'back' : 'front'} of ${d.name}`} jack={(portId) => ({ plug: plugOf(l.cableAt.get(endKey(id, portId))), light: null })} />
              {side === 'rear' && <figcaption className="quiet">Seen from the back</figcaption>}
            </figure>
          )}
          <PortList d={d} />
          {isOldNews && <p className="quiet">Farend last asked it about its ports {ago(read, now)}, so the lights can be out of date.</p>}
        </Section>
      )}
      {outlets.length > 0 && <Section title="Power outlets"><PortList d={d} power /></Section>}

      {path.stops.length > 1 && <Section title="Way to the internet" end={zoomTo && <LightsHint />}><PathView deviceId={id} /></Section>}
      <Losses start={ifGone} loss={lossWithout(site, { deviceId: id })} thing={thing} />

      <Photos on={{ type: 'device', deviceId: id }} />
      {d.notes && <Section title="Notes"><p className={s.notes}>{d.notes}</p></Section>}
      <Fold title="More about it">
        <Facts>
          <Fact name="MAC">{d.mac && <Copy text={d.mac} what="hardware address" />}</Fact>
          <Fact name="Network name">{d.hostname || host?.name}</Fact>
          <Fact name="Made by">{t.maker || host?.maker}</Fact>
          <Fact name="Model">{t.model}</Fact>
          <Fact name="Serial number">{d.serial && <Copy text={d.serial} what="serial number" />}</Fact>
          <Fact name="Firmware">{d.firmware}</Fact>
          <Fact name="Asset number">{d.asset}</Fact>
          <Fact name="Runs">{host?.system}</Fact>
          <Fact name="Answers to">{host?.services.map((x) => x.name).filter((x, i, a) => a.indexOf(x) === i).join(', ')}</Fact>
          <Fact name="First seen">{host && ago(host.firstSeen, now).replace(/^on /, '')}</Fact>
          <Fact name="On watch">{d.watch ? 'Yes, Farend says so when it goes quiet' : 'No'}</Fact>
        </Facts>
      </Fold>
      {removing && <Confirm title={`Remove ${d.name}?`} action="Remove it" onYes={remove} onClose={() => setRemoving(false)}>The {count(cables.length, 'cable')} recorded on it will go too. You can undo this straight away, or later from History.</Confirm>}
    </Card>
  );
}

function LightsHint() {
  const lights = useSite((x) => x.lights);
  const setLights = useSite((x) => x.setLights);
  return <Button size="small" look="plain" onClick={() => setLights(!lights)}>{lights ? 'See it with the lights off' : 'Lights on'}</Button>;
}
