// Everything a device says is untrusted. It all comes through here before anyone sees it.

// Control characters, invisible characters, and the ones that make text run backwards.
const UNWELCOME = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff0-\uffff]+/g;

// Instructions to an old terminal, such as 'turn red' or 'clear the screen'. Without the first character they would look like text.
const FOR_TERMINALS = /\u001b\[?[0-9;?]*[ -/]*[@-~]/g;

/** Safe to store and show: no control characters, single spaces, trimmed, cut to length. */
export function clean(text: string, longest = 160): string {
  const tidy = text.slice(0, longest * 4).toWellFormed().replace(FOR_TERMINALS, ' ').replace(UNWELCOME, ' ').replace(/\s+/g, ' ').trim();
  return tidy.slice(0, longest).replace(/[\ud800-\udbff]$/, '').trim();
}

/** Bytes to text: UTF-8 when it is, otherwise the older Western encoding, which never fails. */
export function decode(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return Buffer.from(bytes).toString('latin1'); }
}
