// Reads a drawn page through the way a fussy person would. For tests that draw every card in the sample.

/** Only the words of a page, with a new line wherever something new begins. */
export const words = (page: string): string => page.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<\/?(?:b|i|em|strong|span|a|button|svg|path|rect|g|line|circle|polyline|polygon|ellipse)\b[^>]*>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"');

/** What nobody should ever read, and what no browser should be given. */
export function slips(page: string): string[] {
  const text = words(page);
  const wrong = [/undefined|\bnull\b|\bNaN\b|\[object|Infinity|=>/, /[,;:] *[,;.]|\.\.(?!\.)| ,| \.(?=\s|$)/, /\b1 (?:devices|ports|cables|units|things|errors|minutes)\b/, /\b(\w+) \1\b/i].flatMap((re) => text.match(re)?.[0] ?? []);
  const inside: string[] = [];
  for (const [, end, tag] of page.matchAll(/<(\/?)(a|button|p|h2|h3|ul|div)\b[^>]*>/g)) {
    if (end) { inside.splice(inside.lastIndexOf(tag), 1); continue; }
    if (/^(a|button)$/.test(tag) && inside.some((x) => x === 'a' || x === 'button')) wrong.push(`a <${tag}> inside something else that can be pressed`);
    if (/^(p|h2|h3|ul|div)$/.test(tag) && inside.includes('p')) wrong.push(`a <${tag}> inside a <p>`);
    inside.push(tag);
  }
  for (const [button, , name] of page.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) if (!/aria-label=/.test(button) && !words(name ?? '').trim()) wrong.push('a button with no name');
  return wrong;
}
