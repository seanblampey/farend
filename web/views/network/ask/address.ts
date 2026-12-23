// Finds the address in whatever was typed or pasted: a whole web page's, one with quotes round it, or just the numbers.

/** `problem` says what to do when it can't be used, or is ''. */
export type Tidied = { value: string; problem: string };

/** Characters that come along unseen when text is copied from a web page. */
export const UNSEEN = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
export const QUOTES = /^["'`“”‘’<]+|["'`“”‘’>]+$/g;
export const bare = (typed: string): string => typed.replace(UNSEEN, '').trim().replace(QUOTES, '').trim();

/** Pasted text can be tidied straight away. Doing that to someone who is typing would be a fight. */
export const isPaste = (e: { nativeEvent: Event }): boolean => (e.nativeEvent as InputEvent).inputType === 'insertFromPaste';

type Words = { /** An example, as in 'such as 10.0.0.2'. */ like: string; /** For when there is nothing there. */ empty: string; /** For when it isn't an address at all. */ odd: string };

/** 'https://192.168.1.1/network/default/dashboard' to '192.168.1.1'. Keeps a port only when it isn't a web page's usual one. */
export function tidyAddress(typed: string, say: Words): Tidied {
  const text = bare(typed);
  const no = (problem: string): Tidied => ({ value: text, problem });
  if (!text) return no(say.empty);

  // Everything after the first slash is a page, and anything before an '@' is a name and password.
  const place = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^\/+/, '').split(/[/?#\\]/)[0].replace(/^.*@/, '');
  if (isIPv6(place)) return { value: `[${place.toLowerCase()}]`, problem: '' };
  const [, name = '', port = ''] = /^(\[[^\]]+\]|[^:]+)(?::(\d*))?$/.exec(place) ?? [];
  if (Number(port) > 65_535 || /^0+$/.test(port)) return no(`${port} isn’t a port. Ports go up to 65535, and you can usually leave it off.`);
  const at = ['', '443', '80'].includes(port) ? '' : `:${Number(port)}`;

  if (name.startsWith('[')) return isIPv6(name.slice(1, -1)) ? { value: name.toLowerCase() + at, problem: '' } : no(say.odd);
  if (/^[\d.]+$/.test(name)) {
    const parts = name.split('.');
    if (parts.length !== 4 || parts.includes('')) return no(`An IP address has four numbers with dots between them, ${say.like}.`);
    const tooBig = parts.find((n) => Number(n) > 255);
    if (tooBig) return no(`Each number in an IP address goes up to 255, so ${tooBig} can’t be right.`);
    // Browsers read '010' as eight, so extra noughts are taken off.
    return { value: parts.map(Number).join('.') + at, problem: '' };
  }
  const host = name.toLowerCase().replace(/\.$/, '');
  if (!/^[\p{L}\p{N}]([\p{L}\p{N}_-]*[\p{L}\p{N}])?(\.[\p{L}\p{N}]([\p{L}\p{N}_-]*[\p{L}\p{N}])?)*$/u.test(host)) return no(say.odd);
  return { value: host + at, problem: '' };
}

const isIPv6 = (text: string): boolean => {
  if (!/^[0-9a-f:.]*:[0-9a-f:.]*:[0-9a-f:.]*(%[\w.-]+)?$/i.test(text)) return false;
  try { return !!new URL(`https://[${text.replace(/%.*$/, '')}]`); } catch { return false; }
};
