// What leaves the page: files to keep, and paper.
import { say } from './Toast.tsx';

/** The stand-alone sample, shown in a frame on another page. Those hardly ever let a page print or save a file, and the browser tells nobody. */
const isBoxedIn = __DEMO_ONLY__ && typeof window !== 'undefined' && self !== top;
function cannot(what: 'print' | 'save files'): boolean {
  if (isBoxedIn) say(`The sample can’t ${what} from inside this page. Your own Farend can.`, { about: 'boxed-in' });
  return isBoxedIn;
}

/** Hands someone a file to keep. It is made here in the browser, so nothing is sent anywhere. False when there was no way to, and they have been told. */
export function saveFile(name: string, what: string | Blob, type = ''): boolean {
  if (cannot('save files')) return false;
  const url = URL.createObjectURL(typeof what === 'string' ? new Blob([what], { type }) : what);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers are slow to start reading it
  return true;
}

export const openPrint = (): void => { if (!cannot('print')) window.print(); };
