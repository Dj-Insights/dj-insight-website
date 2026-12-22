module.exports = {
  content: ['./public/*.html'],
  theme: {
    extend: {
      colors: {
        ink: '#1E1E1E',
        ink2: '#333333',
        mute: '#777777',
        brand: '#4974DD',
        brandDeep: '#1A49BD',
        line: '#D8D8D8',
        paper: '#F3F3F1'
      },
      fontFamily: {
        sans: ['Figtree', 'Noto Sans JP', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace']
      }
    }
  },
  plugins: []
}
