import { Button, Dialog, Empty } from '../../../ui/index.ts';

/** Shown when the thing being edited isn't in the record any more, even if it went while the window was open. */
export function Gone({ title, what, onClose }: { title: string; what: string; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose}><Empty title={`That ${what} is no longer there`} actions={<Button onClick={onClose}>Close</Button>}>Someone may have removed it. History shows what happened.</Empty></Dialog>;
}
