// STUB: being built. Windows for cables, port labels and bringing in a spreadsheet.
import type { Edit } from '../open.ts';

export type LeadEdit = Extract<Edit, { type: 'cable-new' | 'cable' | 'port' | 'import' }>;
export function LeadWindow(_: { edit: LeadEdit; onClose: () => void }) { return null; }
