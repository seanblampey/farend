// Shows whichever edit window openEditor() asked for. Each window looks after one kind of thing.
import { useEffect } from 'react';
import { useCanEdit } from '../../app/site.tsx';
import { GearWindow } from './gear/GearWindow.tsx';
import { LeadWindow } from './leads/LeadWindow.tsx';
import { closeEditor, useEditor } from './open.ts';

export function Editors() {
  const edit = useEditor();
  const canEdit = useCanEdit();
  useEffect(() => { if (edit && !canEdit) closeEditor(); }, [edit, canEdit]); // or it would be back once they may again
  if (!edit || !canEdit) return null;
  const key = JSON.stringify(edit); // a different thing to edit starts with a fresh form
  switch (edit.type) {
    case 'device-new': case 'device': case 'rack-new': case 'rack': case 'rooms': case 'site':
      return <GearWindow key={key} edit={edit} onClose={closeEditor} />;
    default:
      return <LeadWindow key={key} edit={edit} onClose={closeEditor} />;
  }
}
