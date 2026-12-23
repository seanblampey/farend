// Hardware addresses that really belong to a maker's range, so makers can be recognised, with made-up endings.
import { readFileSync } from 'node:fs';

const list = new Map(readFileSync(new URL('../../discovery/fingerprint/makers.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
  const [name, blocks = ''] = l.split('\t');
  return [name, blocks.split(';')[0].slice(-6)] as const; // the newest block of the biggest size
}));

/** The nth pretend device by that maker. */
export function macBy(maker: string, n: number): string {
  const start = list.get(maker);
  if (!start) throw new Error(`No hardware addresses are listed for ${maker}`);
  return `${start}53${n.toString(16).padStart(4, '0')}`.replace(/..(?=.)/g, '$&:');
}
/** Made up for one network only, as phones do. */
export const privateMac = (n: number): string => `da:00:5e:53:${(n >> 8).toString(16).padStart(2, '0')}:${(n & 255).toString(16).padStart(2, '0')}`;
