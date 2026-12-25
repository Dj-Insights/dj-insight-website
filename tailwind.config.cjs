// Colours read CSS variables (defined in public/assets/theme.css) so every page can switch between light and dark.
// Light values are identical to the original hex colours.
const v = name => `rgb(var(--c-${name}) / <alpha-value>)`;
module.exports = {
  content: ['./public/*.html'],
  theme: {
    extend: {
      colors: {
        ink: v('ink'),
        ink2: v('ink2'),
        mute: v('mute'),
        brand: v('brand'),
        brandDeep: v('brandDeep'),
        line: v('line'),
        paper: v('paper'),
        surface: v('surface'),
        canvas: v('canvas')
      },
      fontFamily: {
        sans: ['Figtree', 'Noto Sans JP', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace']
      }
    }
  },
  plugins: []
}
