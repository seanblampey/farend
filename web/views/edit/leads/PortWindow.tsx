// What someone has written on or about one port: its label, its VLAN, a note, and whether it is turned off on purpose.
import { useId, useState } from 'react';
import { portLive } from '../../../../shared/live.ts';
import { isPanel, lookup, portInfo, templateOf } from '../../../../shared/lookup.ts';
import { EMPTY_NOTE } from '../../../../shared/make.ts';
import type { Device, PortNote } from '../../../../shared/schema.ts';
import { isPowerPort } from '../../../../shared/words.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { boxesOf } from '../../../draw/flat.ts';
import { Button, Check, Dialog, Field, TextArea, TextInput } from '../../../ui/index.ts';
import { Gone } from './Gone.tsx';
import { noteChanges, vlansOn } from './port-facts.ts';
import p from './port.module.css';
import { PortPicture } from './PortPicture.tsx';
import { Suggest } from './Suggest.tsx';
import { useArrive } from './useArrive.ts';
import { useStillOpen } from './useStillOpen.ts';

export function PortWindow({ deviceId, portId, onClose }: { deviceId: string; portId: string; onClose: () => void }) {
  const d = useSite((x) => lookup(x.site).device.get(deviceId));
  const there = useSite((x) => !!portInfo(x.site, deviceId, portId));
  return d && there ? <Form device={d} portId={portId} onClose={onClose} /> : <Gone title="Label a port" what="port" onClose={onClose} />;
}

function Form({ device: d, portId, onClose }: { device: Device; portId: string; onClose: () => void }) {
  const store = useSiteStore();
  const stillOpen = useStillOpen();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  // What it said when the window opened, to send only what is different.
  const [first] = useState(d.ports[portId]);
  const [is, setIs] = useState<PortNote>(first ?? EMPTY_NOTE);
  const [busy, setBusy] = useState(false);
  const box = useArrive<HTMLDivElement>();
  const vlans = useId();
  const put = (x: Partial<PortNote>) => setIs((was) => ({ ...was, ...x }));

  const t = templateOf(site, d);
  const front = boxesOf(t, 'front').find((b) => b.id === portId);
  const drawn = front ?? boxesOf(t, 'rear').find((b) => b.id === portId);
  const info = portInfo(site, d.id, portId);
  const printed = info?.label ?? portId;
  const now = portLive(site, live, d.id, portId).port;
  // A jack on a patch panel passes everything along, and a power socket has no traffic, so neither has a VLAN or a light of its own.
  const passive = isPanel(d);
  const power = isPowerPort(info?.kind ?? 'rj45');
  const askVlan = !!first?.vlan || !(passive || power);
  const typed = now?.alias && !passive ? now.alias.slice(0, 60).trim() : '';

  const save = async () => {
    if (busy) return;
    const patch = noteChanges(first, is, printed);
    if (!Object.keys(patch).length) { onClose(); return; }
    setBusy(true);
    const done = await store.getState().change([{ op: 'port.update', deviceId: d.id, portId, patch }], patch.label ? `Port ${printed} is now labelled ${patch.label}` : `Port ${printed} changed`);
    setBusy(false);
    if (done && stillOpen()) onClose();
  };

  return (
    <Dialog title={`Label port ${printed} on ${d.name}`} onClose={onClose} keepOpen unsaved={() => Object.keys(noteChanges(first, is, printed)).length > 0} width={540} onSubmit={() => void save()} foot={(
      <>
        <Button look="plain" onClick={onClose}>Cancel</Button>
        <Button type="submit" look="main" busy={busy}>Save the changes</Button>
      </>
    )}>
      <div ref={box} className={p.form}>
        {drawn && <div className={p.picture} tabIndex={-1} data-arrive-touch><PortPicture site={site} live={live} device={d} box={drawn} side={front ? 'front' : 'rear'} label={is.label.trim()} off={is.off} /></div>}
        <div className={p.fields}>
          <div className={p.label} data-wide={!askVlan || undefined}>
            <Field label="What is written on the label" hint={`The port has ${printed} printed on it. Leave this empty to go by\u00a0that.`}>
              <TextInput className="num" maxLength={60} value={is.label} onChange={(e) => put({ label: e.target.value })} data-arrive />
            </Field>
            {typed && typed !== is.label.trim() && <Suggest offer="Use what the switch calls it," words={typed} onUse={(label) => put({ label })} />}
          </div>
          {askVlan && (
            <Field label="VLAN" hint={now?.vlan && `The switch says ${now.vlan}.`}>
              <TextInput className="num" maxLength={60} list={vlans} value={is.vlan} onChange={(e) => put({ vlan: e.target.value })} placeholder="Not written down" />
            </Field>
          )}
          <div data-wide><Field label="Note"><TextArea rows={3} maxLength={4000} value={is.note} onChange={(e) => put({ note: e.target.value })} /></Field></div>
          {(!passive || is.off) && <div data-wide><Check checked={is.off} onChange={(e) => put({ off: e.target.checked })} label="Turned off on purpose" hint={power ? 'It isn’t counted as free.' : 'Its light stays dark, and it isn’t counted as free.'} /></div>}
        </div>
      </div>
      <datalist id={vlans}>{vlansOn(site, live).map((v) => <option key={v} value={v} />)}</datalist>
    </Dialog>
  );
}
