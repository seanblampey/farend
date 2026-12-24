// The everyday word for any shade. Another system's export says '#4caf50', and the person at the rack looks for the green one.

export type ShadeWord = 'Blue' | 'Grey' | 'White' | 'Black' | 'Yellow' | 'Orange' | 'Red' | 'Green' | 'Purple' | 'Pink' | 'Aqua' | 'Brown';

/** How light a shade is and how strong, from 0 to 1, and its place round the colour wheel in degrees. These are OKLCH, which goes by what people see. */
function looks(hex: string): { light: number; strong: number; hue: number } {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const [x, y] = [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  return { light: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, strong: Math.hypot(x, y), hue: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 };
}

/** Where each word stops, going round the wheel. */
const WHEEL: [end: number, word: ShadeWord][] = [[15, 'Pink'], [35, 'Red'], [75, 'Orange'], [112, 'Yellow'], [170, 'Green'], [232, 'Aqua'], [283, 'Blue'], [340, 'Purple'], [360, 'Pink']];

export function shadeWord(hex: string): ShadeWord {
  const { light, strong, hue } = looks(hex);
  // Next to white the faintest colour shows, except a yellowish one: cream and ivory are still white to anybody.
  const faint = light > 0.9 && (hue < 60 || hue > 120) ? 0.025 : 0.045;
  if (strong < faint || light < 0.2) return light < 0.36 ? 'Black' : light < 0.87 ? 'Grey' : 'White';
  const word = (WHEEL.find(([end]) => hue < end) as (typeof WHEEL)[number])[1];
  // Brown is an orange that is dark or dull, and a dark yellow is a green.
  if (word === 'Orange' && (light < 0.58 || strong < 0.09)) return 'Brown';
  if (word === 'Yellow' && light < 0.85 && strong < 0.09) return 'Brown';
  if (word === 'Yellow' && light < 0.65) return hue < 95 ? 'Brown' : 'Green';
  if ((word === 'Red' && light > 0.72) || (word === 'Purple' && hue > 310 && light > 0.65)) return 'Pink';
  return word;
}
