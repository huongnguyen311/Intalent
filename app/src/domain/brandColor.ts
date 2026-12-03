/** Brand colour helpers for the careers site: hex parsing, WCAG contrast and the scoped CSS variables. */

export type Rgb = [r: number, g: number, b: number];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export const isValidHex = (hex: string): boolean => HEX.test(hex.trim());

/** "#d03f17" / "#d31" -> [208, 63, 23]; null when not a hex colour. */
export function hexToRgb(hex: string): Rgb | null {
  const m = HEX.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export const rgbToHex = (c: Rgb): string => `#${c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

/** Lowercase 6-digit form, or null. */
export function normalizeHex(hex: string): string | null {
  const c = hexToRgb(hex);
  return c ? rgbToHex(c) : null;
}

/** Mixes `c` towards `to` by `amount` (0..1). */
export const mix = (c: Rgb, to: Rgb, amount: number): Rgb => c.map((n, i) => Math.round(n + (to[i] - n) * amount)) as Rgb;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** Near-black used for text on light brand colours (the app's ink). */
export const DARK_TEXT: Rgb = [24, 18, 17];

export function luminance([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** WCAG contrast ratio, 1..21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text colour for a brand-coloured button: white when it reaches 4.5:1, else the darker of the two that reads better. */
export function onBrand(c: Rgb): 'light' | 'dark' {
  const white = contrast(WHITE, c);
  return white >= 4.5 || white >= contrast(DARK_TEXT, c) ? 'light' : 'dark';
}

export interface BrandReport {
  /** Contrast of the chosen button text on the brand colour. */
  buttonText: number;
  textOn: 'light' | 'dark';
  /** Contrast of the brand colour used as text/links on white. */
  onWhite: number;
}

export function brandReport(hex: string): BrandReport | null {
  const c = hexToRgb(hex);
  if (!c) return null;
  const textOn = onBrand(c);
  return { textOn, buttonText: contrast(textOn === 'light' ? WHITE : DARK_TEXT, c), onWhite: contrast(c, WHITE) };
}

const triplet = (c: Rgb) => c.join(' ');

/**
 * CSS variables that re-colour one subtree (the careers layout root or the settings preview) with the brand colour:
 * primary / hover (~12% darker) / ink (darkened until it reads on white and on a brand tint), the orange scale
 * (anchored at 600 = brand, like tokens.css) and the careers gradient + dark-band glow (careers.css).
 */
export function brandCssVars(hex: string): Record<string, string> {
  const c = hexToRgb(hex);
  if (!c) return {};
  let ink = mix(c, BLACK, 0.12);
  for (let k = 0.12; contrast(ink, WHITE) < 5.6 && k < 0.9; k += 0.06) ink = mix(c, BLACK, k);
  const tint = (a: number) => triplet(mix(c, WHITE, a));
  const shade = (a: number) => triplet(mix(c, BLACK, a));
  return {
    '--c-primary': triplet(c),
    '--c-primary-hover': shade(0.12),
    '--c-primary-ink': triplet(ink),
    '--c-brand-accent': triplet(c),
    '--c-brand-strong': shade(0.12),
    '--c-brand-vivid': triplet(c),
    '--c-brand-light': tint(0.3),
    '--c-orange-50': tint(0.93),
    '--c-orange-100': tint(0.86),
    '--c-orange-200': tint(0.7),
    '--c-orange-300': tint(0.5),
    '--c-orange-400': tint(0.3),
    '--c-orange-500': tint(0.12),
    '--c-orange-600': triplet(c),
    '--c-orange-700': shade(0.15),
    '--c-orange-800': shade(0.32),
    '--c-orange-900': shade(0.45),
    '--c-orange-950': shade(0.7),
    '--careers-g1': rgbToHex(c),
    '--careers-g2': rgbToHex(mix(c, WHITE, 0.18)),
    '--careers-g3': rgbToHex(mix(c, WHITE, 0.36)),
    '--careers-t1': rgbToHex(mix(c, BLACK, 0.05)),
    '--careers-t2': rgbToHex(c),
    '--careers-t3': rgbToHex(mix(c, WHITE, 0.15)),
    '--careers-glow': triplet(c),
    '--careers-glow2': triplet(mix(c, WHITE, 0.3)),
  };
}
