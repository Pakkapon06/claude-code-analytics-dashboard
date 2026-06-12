import darkOrange from './themes/dark-orange.json'
import darkBlue   from './themes/dark-blue.json'
import light      from './themes/light.json'
import dracula    from './themes/dracula.json'
import glass      from './themes/glass.json'

// NOTE: 'glass' stays registered so saved selections still resolve, but its
// switcher button is temporarily hidden in index.html during the redesign.
const BUILT_IN = { 'dark-orange': darkOrange, 'dark-blue': darkBlue, 'light': light, 'dracula': dracula, 'glass': glass }
const KEY_ID     = 'cad-theme-id'
const KEY_CUSTOM = 'cad-theme-custom'

export class ThemeManager {
  constructor() {
    this.themes    = { ...BUILT_IN }
    this.currentId = 'dark-orange'
  }

  _applyColors(colors) {
    const root = document.documentElement
    const map = {
      '--color-bg-primary':    colors.bgPrimary,
      '--color-bg-secondary':  colors.bgSecondary,
      '--color-bg-card':       colors.bgCard,
      '--color-bg-card-hover': colors.bgCardHover,
      '--color-text-primary':  colors.textPrimary,
      '--color-text-secondary':colors.textSecondary,
      '--color-text-muted':    colors.textMuted,
      '--color-accent':        colors.accent,
      '--color-accent-hover':  colors.accentHover,
      '--color-accent-light':  colors.accentLight,
      '--color-border':        colors.border,
      '--color-border-accent': colors.borderAccent,
      '--color-success':       colors.success,
      '--color-warning':       colors.warning,
      '--color-danger':        colors.danger,
      '--color-info':          colors.info
    }
    for (const [k, v] of Object.entries(map)) root.style.setProperty(k, v)
    return colors.chartColors || []
  }

  _applyBodyClass() {
    // The iOS Liquid Glass theme needs a body hook for its glassmorphism CSS
    document.body.classList.toggle('theme-glass', this.currentId === 'glass')
  }

  setTheme(id) {
    const theme = this.themes[id]
    if (!theme) return []
    this.currentId = id
    localStorage.setItem(KEY_ID, id)
    if (id !== 'custom') localStorage.removeItem(KEY_CUSTOM)
    this._applyBodyClass()
    return this._applyColors(theme.colors)
  }

  restoreTheme() {
    const savedId = localStorage.getItem(KEY_ID) || 'dark-orange'
    if (savedId === 'custom') {
      const raw = localStorage.getItem(KEY_CUSTOM)
      if (raw) {
        try {
          const theme = JSON.parse(raw)
          this.themes['custom'] = theme
          this.currentId = 'custom'
          this._applyBodyClass()
          return this._applyColors(theme.colors)
        } catch { /* fall through */ }
      }
    }
    return this.setTheme(savedId in this.themes ? savedId : 'dark-orange')
  }

  async loadFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Could not read file'))
      reader.onload  = e => {
        try {
          const theme = JSON.parse(e.target.result)
          if (!theme.colors || !theme.name) throw new Error('Theme must have "name" and "colors" fields')
          // merge with dark-orange defaults so partial themes work
          theme.colors = { ...BUILT_IN['dark-orange'].colors, ...theme.colors }
          this.themes['custom'] = theme
          this.currentId = 'custom'
          localStorage.setItem(KEY_ID, 'custom')
          localStorage.setItem(KEY_CUSTOM, JSON.stringify(theme))
          this._applyBodyClass()
          resolve(this._applyColors(theme.colors))
        } catch (err) { reject(err) }
      }
      reader.readAsText(file)
    })
  }

  getCurrent()         { return this.themes[this.currentId] }
  getColors()          { return this.getCurrent()?.colors || {} }
  getChartColors()     { return this.getColors().chartColors || ['#f97316','#3b82f6','#a855f7','#22c55e'] }
  getChartGrid()       { return this.getColors().chartGrid   || '#27272a' }
  getChartText()       { return this.getColors().chartText   || '#71717a' }
  getBgCard()          { return this.getColors().bgCard      || '#18181b' }
}
