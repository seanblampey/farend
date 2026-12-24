// Windows for cables, port labels and bringing in a spreadsheet.
import type { Edit } from '../open.ts';
import { ConnectWindow } from './ConnectWindow.tsx';
import { EditWindow } from './EditWindow.tsx';
import { ImportWindow } from './import/ImportWindow.tsx';
import { PortWindow } from './PortWindow.tsx';

export type LeadEdit = Extract<Edit, { type: 'cable-new' | 'cable' | 'port' | 'import' }>;
export function LeadWindow({ edit, onClose }: { edit: LeadEdit; onClose: () => void }) {
  switch (edit.type) {
    case 'cable-new': return <ConnectWindow from={edit.from} to={edit.to} onClose={onClose} />;
    case 'cable': return <EditWindow id={edit.id} onClose={onClose} />;
    case 'port': return <PortWindow deviceId={edit.deviceId} portId={edit.portId} onClose={onClose} />;
    case 'import': return <ImportWindow about={edit.about} onClose={onClose} />;
  }
}
