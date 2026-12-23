// Which address goes into QR codes and gets handed to people, and tidying one that was typed in.

/** True for addresses that mean 'this very device', which are no use to anyone standing somewhere else. */
export function isOnlyHere(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const host = new URL(address).hostname.toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host === '[::]' || host === '0.0.0.0' || host.startsWith('127.');
}

/** Addresses worth offering, the one being used right now first. */
export function choices(here: string, addresses: string[]): string[] {
  return [...new Set([here, ...addresses])].filter((a) => !isOnlyHere(a));
}

/** The address a code carries right now, worked out the way the server does it. Null when nobody else can open Farend yet. */
export function addressForOthers({ publicUrl, here, addresses }: { publicUrl: string; here: string; addresses: string[] }): string | null {
  return publicUrl || choices(here, addresses)[0] || null;
}

/** Makes 'farend.example/ ' into 'http://farend.example', or says what is wrong with it. */
export function tidyAddress(typed: string): { url: string; problem: null } | { url: null; problem: string } {
  const no = (problem: string) => ({ url: null, problem });
  const text = typed.trim();
  if (!text) return no('Type an address');
  const whole = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  if (/\s/.test(text) || !URL.canParse(whole)) return no('A browser can’t open that. It should look like http://10.20.0.5:4870');
  const u = new URL(whole);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return no('It has to start with http:// or https://');
  if (isOnlyHere(whole)) return no('That only works on the computer Farend runs on. On a phone, it means the phone itself.');
  return { url: `${u.origin}${u.pathname.replace(/\/+$/, '')}`, problem: null };
}
