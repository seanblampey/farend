// A page of every part in the kit, for looking at while building. Only in development.
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { demoSite } from '../../../shared/demo/site.ts';
import { emptyLive } from '../../../shared/make.ts';
import { DeviceFace } from '../../draw/Face.tsx';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import {
  Bone, Button, Check, Confirm, Copy, DeviceIcon, Dialog, Empty, Fact, Facts, Field, IconButton, Key, LightSwitch, Logo, Menu, MenuItem, MenuRule, Page, Panel, PortLight, RecordStatus, SearchInput,
  Segments, Select, State, Swatch, Table, Tape, TextArea, TextInput, Waiting, say,
} from '../../ui/index.ts';
import { DeviceKind } from '../../../shared/schema.ts';
import { DEVICE_KINDS, JACKETS } from '../../../shared/words.ts';
import { chooseTheme, useTheme } from '../../app/theme.ts';
import type { Target } from '../../../shared/live.ts';
import { wholeRun } from '../../../shared/trace.ts';

const site = demoSite();
const live = emptyLive(site.id);

export function Kit() {
  const theme = useTheme();
  const [open, setOpen] = useState<'dialog' | 'confirm' | null>(null);
  const [seg, setSeg] = useState<'front' | 'back'>('front');
  const [pick, setPick] = useState<Target | null>({ type: 'port', deviceId: 'core', portId: 'lan-17' });
  const run = pick?.type === 'port' ? wholeRun(site, pick).cables : null;
  return (
    <Page title="Parts of the kit" intro="Everything pages are made from, in both themes." actions={<><LightSwitch on={theme === 'light'} onChange={(on) => chooseTheme(on ? 'light' : 'dark')} /><Logo /></>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16, alignItems: 'start' }}>
        <Panel title="Buttons">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button look="main" icon={<Plus size={17} />}>Add to the record</Button><Button look="solid">Scan this network</Button><Button>Edit</Button><Button look="plain">Cancel</Button><Button look="danger">Remove</Button>
            <Button disabled>Not yet</Button><Button look="main" busy>Saving</Button><Button size="small">Small</Button><Button size="large" look="main">Open the sample site</Button><IconButton icon={<Pencil size={18} />} label="Edit" keys="E" />
          </div>
          <LightSwitch large on={theme === 'light'} onChange={(on) => chooseTheme(on ? 'light' : 'dark')} />
        </Panel>
        <Panel title="Fields">
          <Field label="Name" hint="What people call it"><TextInput defaultValue="Core switch" /></Field>
          <Field label="IP address" error="That is not an address. Try something like 10.20.0.2."><TextInput defaultValue="10.20.0" /></Field>
          <Field label="Kind of device"><Select><option>Switch</option></Select></Field>
          <Field label="Notes"><TextArea placeholder="Anything the next person should know" /></Field>
          <Check label="Tell people when it stops answering" hint="Checked each time the network is scanned" defaultChecked />
          <SearchInput label="Find" placeholder="Find a device" />
          <Segments label="Side" value={seg} onChange={setSeg} options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} />
        </Panel>
        <Panel title="Lights, tape and states">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <Tape>A-17</Tape><Tape look>WAN 2</Tape><PortLight state="good" /><PortLight state="slow" /><PortLight state="bad" /><PortLight state="off" />
            <State tone="good">Answering</State><State tone="slow">Slow link</State><State tone="bad">Gone quiet</State><State tone="plain">Not known</State>
            <RecordStatus status="confirmed" /><RecordStatus status="to-confirm" /><RecordStatus status="flagged" />
            {JACKETS.map((j) => <Swatch key={j.hex} color={j.hex} named />)}<Swatch color={null} named /><Key>Ctrl K</Key>
          </div>
          <Facts><Fact name="IP address"><Copy text="10.20.0.2" what="IP address" /></Fact><Fact name="MAC"><Copy text="00:00:5e:00:53:01" what="MAC" /></Fact><Fact name="Where">Main rack, unit 22</Fact></Facts>
        </Panel>
        <Panel title="Messages and windows">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button onClick={() => say('Added to the record', { action: { label: 'Undo', run: () => {} } })}>Say something</Button>
            <Button onClick={() => say('Core switch is already in unit 22 of Main rack.', { tone: 'bad' })}>Say something bad</Button>
            <Button onClick={() => setOpen('dialog')}>Open a window</Button><Button onClick={() => setOpen('confirm')}>Ask first</Button>
            <Menu label="Example" button={<Button>Open a menu</Button>}><MenuItem icon={<Pencil size={17} />}>Edit</MenuItem><MenuItem checked>Chosen</MenuItem><MenuRule /><MenuItem bad>Remove</MenuItem></Menu>
          </div>
          <Waiting>Asking the switches</Waiting><Bone width="60%" /><Bone width="40%" />
        </Panel>
        <Panel title="Kinds of device"><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>{DeviceKind.options.map((k) => <span key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><DeviceIcon kind={k} />{DEVICE_KINDS[k].one}</span>)}</div></Panel>
        <Panel><Empty title="No racks here yet" actions={<Button look="main">Add a rack</Button>}>Racks and shelves you add will stand here, ready to fill.</Empty></Panel>
      </div>
      <Panel title="A list" flush>
        <Table label="Devices" rows={site.devices} rowKey={(d) => d.id} selected={pick?.type === 'device' ? pick.id : null} onRow={(d) => setPick({ type: 'device', id: d.id })} sortBy={{ key: 'name' }} columns={[
          { key: 'name', title: 'Name', sort: (d) => d.name, cell: (d) => d.name }, { key: 'kind', title: 'Kind', sort: (d) => d.kind, cell: (d) => DEVICE_KINDS[d.kind].one },
          { key: 'ip', title: 'IP address', sort: (d) => d.ip, cell: (d) => d.ip }, { key: 'status', title: 'Record', sort: (d) => d.status, cell: (d) => <RecordStatus status={d.status} /> },
        ]} />
      </Panel>
      <Panel title="Drawings">
        <DeviceFace template={site.templates['gen-switch-48-poe']} label="A 48-port switch" />
        <DeviceFace template={site.templates['gen-switch-24-poe']} label="A 24-port switch" name="Office switch" />
        <DeviceFace template={site.templates['gen-panel-24']} label="A patch panel" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
          <RackDrawing site={site} live={live} rackId="rack-main" names onPick={setPick} selected={pick} followed={run} />
          <RackDrawing site={site} live={live} rackId="rack-pack" names onPick={setPick} selected={pick} />
        </div>
      </Panel>
      {open === 'dialog' && <Dialog title="Add a cable" onClose={() => setOpen(null)} foot={<><Button look="plain" onClick={() => setOpen(null)}>Cancel</Button><Button look="main">Add the cable</Button></>}><Field label="Label"><TextInput /></Field></Dialog>}
      {open === 'confirm' && <Confirm title="Remove Core switch?" action="Remove it and 24 cables" onYes={() => {}} onClose={() => setOpen(null)}>Its cables and photos go too. You can undo this straight afterwards.</Confirm>}
    </Page>
  );
}
