// Copying. Browsers only offer the clipboard on secure pages, and Farend is often opened by plain address on a home network.
import { say } from './Toast.tsx';
import { topModal } from './modal.ts';

/** False when the browser wouldn't, which has then been said. `instead` is what somebody can do about it. */
export async function writeClipboard(text: string, instead = 'Select it and copy it yourself.'): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* use the old way */ }
  if (copySelected(text)) return true;
  say(`This browser wouldn’t copy it. ${instead}`, { tone: 'bad', about: 'copying' });
  return false;
}

/** The old way copies what is selected. Selecting a piece of plain text leaves the keyboard on the button, which a box to type in would take away. */
function copySelected(text: string): boolean {
  const chosen = getSelection();
  if (!chosen) return false;
  const before = Array.from({ length: chosen.rangeCount }, (_, i) => chosen.getRangeAt(i));
  const it = Object.assign(document.createElement('span'), { textContent: text, ariaHidden: 'true' });
  it.style.cssText = 'position:fixed;top:0;left:0;opacity:0;white-space:pre;user-select:text;-webkit-user-select:text';
  it.addEventListener('copy', (e) => { e.clipboardData?.setData('text/plain', text); e.preventDefault(); e.stopPropagation(); });
  (topModal() ?? document.body).append(it); // outside an open window nothing can be selected
  chosen.selectAllChildren(it);
  const done = document.execCommand('copy');
  it.remove();
  chosen.removeAllRanges();
  for (const range of before) chosen.addRange(range);
  return done;
}
