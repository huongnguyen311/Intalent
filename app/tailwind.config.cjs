/** @type {import('tailwindcss').Config} */

// Colours come from CSS variables (src/styles/tokens.css) so the app can use the reviewed design tokens while
// `?fixture=mockup` (html[data-fixture]) keeps the exact production values for the pixel diff.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const scale = (prefix) => Object.fromEntries(STEPS.map((n) => [n, v(`${prefix}-${n}`)]));
// Families only the app remaps (tokens.css, html:not([data-fixture])): when the variable is absent (fixture mode)
// the Tailwind default hue is used, so the mockup pixels stay exact.
const tw = require('tailwindcss/colors');
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const remapped = (name) =>
  Object.fromEntries(STEPS.map((n) => [n, `rgb(var(--c-${name}-${n}, ${channels(tw[name][n])}) / <alpha-value>)`]));

module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: v('c-primary'), hover: v('c-primary-hover'), ink: v('c-primary-ink') },
        // Former one-off oranges, now named: in the app they all resolve to the brand primary.
        brand: { accent: v('c-brand-accent'), strong: v('c-brand-strong'), vivid: v('c-brand-vivid'), light: v('c-brand-light') },
        // One neutral family: Tailwind gray and slate both map to the warm neutrals of the brand.
        gray: scale('c-gray'),
        slate: scale('c-slate'),
        orange: scale('c-orange'),
        emerald: scale('c-emerald'),
        // Status hues: red -> crimson (distinct from brand), green -> emerald, darker amber text (see tokens.css).
        red: scale('c-red'),
        green: scale('c-green'),
        amber: scale('c-amber'),
        // No purple / indigo / cool blue in the app: info blue, graphite, and the semantic hues (tokens.css).
        blue: remapped('blue'),
        sky: remapped('sky'),
        indigo: remapped('indigo'),
        violet: remapped('violet'),
        teal: remapped('teal'),
        yellow: remapped('yellow'),
        stone: remapped('stone'),
        pink: remapped('pink'),
        canvas: v('c-canvas'),
        hairline: v('c-hairline'),
        // Semantic text / line colours (tokens.css). Prefer these over raw hexes.
        ink: v('c-ink'),
        'ink-muted': v('c-ink-muted'),
        line: v('c-line'),
        // Dark mode surface ladder: canvas (page) < surface (cards, header) < raised (hover, inputs) ; line = borders.
        'dark-canvas': v('c-dark-canvas'),
        'dark-surface': v('c-dark-surface'),
        'dark-raised': v('c-dark-raised'),
        'dark-line': v('c-dark-line'),
        // Secondary text that must stay readable (small labels): 5.4:1 in the app, the mockup's gray-400 in fixture.
        muted: v('c-muted'),
        // Sidebar section labels: readable on the dark sidebar in the app.
        'sidebar-label': v('c-sidebar-label'),
        // Text on the dark sidebar, and input placeholders.
        'on-dark': v('c-on-dark'),
        placeholder: v('c-placeholder'),
        'sidebar-dark': v('c-sidebar'),
        'border-dark': v('c-border-dark'),
        'background-light': v('c-bg-light'),
      },
      fontSize: {
        // Smallest size in the app (badges, uppercase labels): 11px; fixture keeps the mockup's 10px.
        '2xs': 'var(--fs-2xs)',
      },
    },
  },
  plugins: [],
}
