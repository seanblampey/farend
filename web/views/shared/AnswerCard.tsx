// What is on the far end, said so that nobody has to know what a port is. The jack by jack version is underneath.
import { ChevronLeft, CircleAlert, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { portLive } from '../../../shared/live.ts';
import { endKey, isPanel, lookup, poeText, portInfo, templateOf } from '../../../shared/lookup.ts';
import { portLight } from '../../../shared/light.ts';
import { isPowerPort, speedText } from '../../../shared/words.ts';
import { useSite } from '../../app/site.tsx';
import { useNow } from '../../app/time.ts';
import { targetToText } from '../../app/where.ts';
import { plugOf } from '../../draw/lead.ts';
import { Socket } from '../../draw/Socket.tsx';
import { Button, DeviceIcon, Fact, Facts, IconButton, PortLight, Swatch, Tape } from '../../ui/index.ts';
import { Find, useFrame } from '../inspect/Card.tsx';
import { Jump, Section } from '../inspect/parts.tsx';
import { Photos } from '../inspect/Photos.tsx';
import { RunView } from '../inspect/RunView.tsx';
import { SidePanel } from '../inspect/SidePanel.tsx';
import { StopsList } from '../inspect/StopsList.tsx';
import { answerOf, ifPulled, inWords, pullWords, pulseOf, type Answer, type Asked } from './answer.ts';
import s from './shared.module.css';

/** Longer names are set smaller, so they still fit above the rest on a phone. */
const LONG = 22;

/** `onMore` opens the full card of the device that was asked about. */
export function AnswerCard({ of, onMore }: { of: Asked; onMore: () => void }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const answer = answerOf(site, live, of);
  return answer && <Said key={targetToText(of)} of={of} a={answer} onMore={onMore} />;
}

function Said({ of, a, onMore }: { of: Asked; a: Answer; onMore: () => void }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const select = useSite((x) => x.select);
  const now = useNow();
  const f = useFrame();
  const l = lookup(site);
  const cable = l.cable.get(a.cableId ?? '');
  const pulse = pulseOf(site, live, a, now);
  const pulled = ifPulled(site, live, a, now);
  const warning = pullWords(site, pulled);
  const isSafe = !!pulled.stays?.from && !pulled.off.length && !pulled.onBattery.length && !pulled.cut.length;
  const { before, label, device, verb } = a.asked;
  const self = of.type === 'device' ? l.device.get(of.id) : undefined;
  const host = live.hosts.find((h) => h.key === a.hostKey);
  const more = self ?? l.device.get(a.deviceId ?? '') ?? host;
  const icon: ReactNode = of.type === 'port' ? <PortPicture deviceId={of.deviceId} portId={of.portId} /> : self ? <DeviceIcon kind={self.kind} size={20} /> : cable && <Swatch color={cable.color} />;
  return (
    <SidePanel label={inWords(a)} subject={targetToText(of)} size={f.size} onSize={f.onSize} head={(
      <div className={s.answer}>
        {f.back && <button type="button" className={s.back} onClick={f.back.go}><ChevronLeft size={15} aria-hidden="true" /><span className="clip">Back to {f.back.label}</span></button>}
        <div className={s.asked}>
          <span className={s.askedIcon}>{icon}</span>
          <p>{before}{label && <Tape look={of.type === 'cable' && cable?.status === 'flagged'}>{label}</Tape>}{device && <><span>on</span><Jump to={{ type: 'device', id: device.id }}>{device.name}</Jump></>}{verb && <span>{verb}</span>}</p>
          {f.close && <IconButton icon={<X size={18} />} label="Close" onClick={f.close} />}
        </div>
        <h2 className={s.big} data-long={a.title.length > LONG || undefined}>{a.title}</h2>
        {a.where && <p className={s.where}>{a.where}</p>}
      </div>
    )}>
      {pulse && <p className={s.pulse}><PortLight state={pulse.light} />{pulse.words}</p>}
      {warning && <div className={s.pulled}>{isSafe ? <Info size={17} aria-hidden="true" /> : <CircleAlert size={17} aria-hidden="true" />}<p>{warning}</p></div>}
      {a.run.cables.length > 0 && <Section title="The whole way"><RunView run={a.run} /></Section>}
      <Section>
        {of.type === 'port' && <PortFacts deviceId={of.deviceId} portId={of.portId} />}
        <div className={s.buttons}><Find to={of} />{more && <Button size="small" onClick={() => (self ? onMore() : select('key' in more ? { type: 'host', key: more.key } : { type: 'device', id: more.id }))}>More about {more.name && more.name.length <= LONG ? more.name : 'it'}</Button>}</div>
      </Section>
      {pulled.off.length > 2 && <Section title="What loses power"><StopsList ids={pulled.off} /></Section>}
      {pulled.later.length > 1 && <Section title="What its battery keeps on"><StopsList ids={pulled.later} /></Section>}
      {pulled.cut.length > 1 && <Section title="What loses the internet"><StopsList ids={pulled.cut} /></Section>}
      <Photos on={of.type === 'port' ? { type: 'port', deviceId: of.deviceId, portId: of.portId } : of.type === 'cable' ? { type: 'cable', cableId: of.id } : { type: 'device', deviceId: of.id }} />
    </SidePanel>
  );
}

function PortPicture({ deviceId, portId }: { deviceId: string; portId: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const l = lookup(site);
  const panel = isPanel(l.device.get(deviceId));
  const cable = l.cableAt.get(endKey(deviceId, portId)) ?? (panel ? l.cableAt.get(endKey(deviceId, portId, 'back')) : undefined);
  return <Socket kind={portInfo(site, deviceId, portId)?.kind ?? 'rj45'} plug={plugOf(cable)} light={panel ? null : portLight(site, live, deviceId, portId).light} />;
}

function PortFacts({ deviceId, portId }: { deviceId: string; portId: string }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const d = lookup(site).device.get(deviceId);
  const info = portInfo(site, deviceId, portId);
  if (!d || !info || isPowerPort(info.kind)) return null; // nothing about power fits in here, and an empty list would leave a hole
  const now = portLive(site, live, deviceId, portId);
  const most = speedText(info.group.speed);
  const speed = now.state === 'up' ? speedText(now.port?.speed ?? null) : '';
  return (
    <Facts>
      <Fact name="Speed">{speed && most && speed !== most ? `${speed} now, up to ${most}` : speed || (most && `Up to ${most}`)}</Fact>
      <Fact name="Power">{poeText(templateOf(site, d), info.group)}</Fact>
      <Fact name="VLAN">{now.port?.vlan || d.ports[portId]?.vlan}</Fact>
      <Fact name="The switch says">{now.port?.alias}</Fact>
    </Facts>
  );
}
