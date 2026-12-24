/** Runs in the page, and says where its look hangs on which stylesheet happened to load last.
 *
 *  Two stylesheets may say something different about the same thing with equal weight, such as a page that places a piece
 *  and the piece itself. Then the later one has its way, and which one that is changes with whatever imports what. The
 *  racks were once invisible for that reason alone. Only the stylesheet that comes with the page itself is sure to be
 *  first, so whatever the others say over it is settled. */
export function undecided(): string[] {
  type Rule = { by: string; sheet: number; order: number; match: string; when: string[]; part: string; weight: number; says: CSSStyleDeclaration };
  const STATES = /:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g;
  /** `_canvas_1crum_3` is the class “canvas” on line 3 of the stylesheet that “1crum” stands for. */
  const BY = /_([A-Za-z][A-Za-z0-9]*)_([0-9a-z]{3,6})_\d+/;

  /** Splits where a list or a selector has a separator that isn't inside brackets or quotes. */
  const split = (s: string, at: RegExp): string[] => {
    const parts = [''];
    let deep = 0, quote = '';
    for (const c of s) {
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') deep++;
      else if (c === ')' || c === ']') deep--;
      if (!deep && !quote && c !== ')' && c !== ']' && at.test(c)) parts.push('');
      else parts[parts.length - 1] += c;
    }
    return parts.map((p) => p.trim()).filter(Boolean);
  };
  /** How much a selector weighs, as one number: ids, then classes, then elements. */
  const weigh = (s: string): number => {
    let sum = 0;
    for (let i = 0; i < s.length;) {
      const it = /^(::?[\w-]+|[#.][\w-]+|\[|[A-Za-z][\w-]*)/.exec(s.slice(i))?.[0];
      if (!it) { i++; continue; }
      i += it.length;
      let inside = '';
      if (it === '[' || (it[0] === ':' && s[i] === '(')) {
        const from = it === '[' ? i : i + 1;
        let deep = 1;
        for (i = from; i < s.length && deep; i++) deep += '(['.includes(s[i]) ? 1 : ')]'.includes(s[i]) ? -1 : 0;
        inside = s.slice(from, i - 1);
      }
      if (it[0] === '#') sum += 1e6;
      else if (/^:(is|not|has)$/.test(it)) sum += Math.max(...split(inside, /,/).map(weigh));
      else if (it === ':where') sum += 0;
      else if (it.startsWith('::') || /^[A-Za-z]/.test(it)) sum += 1;
      else sum += 1e3;
    }
    return sum;
  };

  const byKey = new Map<string, Rule[]>();
  let order = 0;
  const read = (rules: CSSRuleList, sheet: number, when: string[]): void => {
    for (const r of rules) {
      if (r instanceof CSSStyleRule) {
        for (const one of split(r.selectorText, /,/)) {
          const [, part = ''] = /(::[\w-]+(?:\([^)]*\))?)$/.exec(one) ?? [];
          const bare = part ? one.slice(0, -part.length) || '*' : one;
          const states = [...bare.matchAll(STATES)].map((m) => m[0]);
          const match = bare.replace(STATES, ':where(*)');
          const last = split(match, /[\s>+~]/).pop() ?? '*';
          const plain = last.replace(/:[\w-]+\(.*\)/g, '');
          const key = /\.[\w-]+/.exec(plain)?.[0] ?? /^[A-Za-z][\w-]*/.exec(plain)?.[0]?.toLowerCase() ?? '*';
          const rule = { by: BY.exec(one)?.[2] ?? 'everywhere', sheet, order: order++, match, when: [...when, ...states], part, weight: weigh(one), says: r.style };
          byKey.set(key, [...(byKey.get(key) ?? []), rule]);
        }
      } else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) read(r.cssRules, sheet, when); }
      else if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) read(r.cssRules, sheet, when); }
      else if (r instanceof CSSContainerRule) read(r.cssRules, sheet, [...when, `@container ${r.conditionText}`]);
    }
  };
  [...document.styleSheets].forEach((s, i) => read(s.cssRules, i, []));

  /** The properties that a shorthand such as “border” sets. */
  const covers = new Map<string, Set<string>>();
  const setBy = (shorthand: string): Set<string> => {
    let all = covers.get(shorthand);
    if (!all) { const { style } = document.createElement('i'); style.setProperty(shorthand, 'inherit'); covers.set(shorthand, all = new Set(style)); }
    return all;
  };
  /** What a rule says about a property. One that was set by a shorthand with a variable in it reads as nothing, so then it is the shorthand's own words. */
  const value = (r: Rule, property: string): string => {
    const plain = r.says.getPropertyValue(property);
    if (plain) return plain;
    const names = split(r.says.cssText, /;/).map((d) => d.slice(0, d.indexOf(':')).trim());
    const from = names.findLast((n) => setBy(n).has(property));
    return from ? `${from} ${r.says.getPropertyValue(from)}` : '';
  };
  /** The page's own first stylesheet starts with what holds everywhere, and comes before every other. */
  const settled = (under: Rule, over: Rule): boolean => under.sheet === 0 && (over.sheet !== 0 || under.by === 'everywhere');

  const found = new Set<string>();
  const called = (r: Rule): string => `${r.match.replace(/:where\(\*\)/g, '').replace(new RegExp(BY, 'g'), '$1')}${r.part} (${r.by})`;
  for (const e of document.querySelectorAll('body, body *')) {
    const maybe = [...[...e.classList].map((c) => `.${c}`), e.localName, '*'].flatMap((k) => byKey.get(k) ?? []);
    const on = maybe.filter((r) => e.matches(r.match));
    if (new Set(on.map((r) => r.by)).size < 2) continue;
    /** Everything said about one part of it, property by property. */
    const about = new Map<string, Rule[]>();
    for (const r of on) for (const p of r.says) { const k = `${r.part} ${p}`; about.set(k, [...(about.get(k) ?? []), r]); }
    for (const [k, said] of about) {
      if (new Set(said.map((r) => r.by)).size < 2) continue;
      const property = k.slice(k.indexOf(' ') + 1);
      const heavy = (r: Rule): number => r.weight + (r.says.getPropertyPriority(property) ? 1e9 : 0);
      const states = [...new Set(said.flatMap((r) => r.when))].slice(0, 6);
      for (let some = 0; some < 2 ** states.length; some++) {
        const now = said.filter((r) => r.when.every((w) => some & (1 << states.indexOf(w))));
        const most = Math.max(...now.map(heavy));
        /** What each stylesheet has to say in the end, among those with the most weight. */
        const last = new Map<string, Rule>();
        for (const r of now) if (heavy(r) === most) last.set(r.by, r);
        const [winner, ...others] = [...last.values()].sort((a, b) => b.order - a.order);
        for (const o of others) if (value(o, property) !== value(winner, property) && !settled(o, winner)) found.add(`${property}: ${called(winner)} says ${value(winner, property)}, ${called(o)} says ${value(o, property)}`);
      }
    }
  }
  return [...found];
}
