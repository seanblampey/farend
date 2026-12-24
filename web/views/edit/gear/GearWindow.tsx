// Windows for equipment, racks, rooms and the site itself. Editors.tsx sends each kind of edit here.
import { useState } from 'react';
import { useSite } from '../../../app/site.tsx';
import type { Edit } from '../open.ts';
import { AddEquipment } from './AddEquipment.tsx';
import { DeviceWindow } from './DeviceWindow.tsx';
import { FoundEquipment } from './FoundEquipment.tsx';
import { RackWindow } from './RackWindow.tsx';
import { RoomsWindow } from './RoomsWindow.tsx';
import { SiteWindow } from './SiteWindow.tsx';
import { readFound } from './found.ts';

export type GearEdit = Extract<Edit, { type: 'device-new' | 'device' | 'rack-new' | 'rack' | 'rooms' | 'site' }>;

export function GearWindow({ edit, onClose }: { edit: GearEdit; onClose: () => void }) {
  switch (edit.type) {
    case 'device-new': return <NewDevice edit={edit} onClose={onClose} />;
    case 'device': return <DeviceWindow id={edit.id} onClose={onClose} />;
    case 'rack-new': return <RackWindow onClose={onClose} />;
    case 'rack': return <RackWindow id={edit.id} size={edit.size} onClose={onClose} />;
    case 'rooms': return <RoomsWindow onClose={onClose} />;
    case 'site': return <SiteWindow onClose={onClose} />;
  }
}

function NewDevice({ edit, onClose }: { edit: Extract<GearEdit, { type: 'device-new' }>; onClose: () => void }) {
  const live = useSite((x) => x.live);
  // A scan that finishes while the window is open must not change what someone is in the middle of checking.
  const [found] = useState(() => (edit.hostKey ? readFound(live, edit.hostKey) : null));
  return found ? <FoundEquipment found={found} onClose={onClose} /> : <AddEquipment edit={edit} onClose={onClose} />;
}
