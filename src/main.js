import '@fontsource-variable/inter'
import * as DS from './dataSource.js'
import { liveUpdate } from './mockData.js'
import { ThemeManager } from './themeManager.js'
import { icon } from './icons.js'
import { initLineChart, initDonutChart, updateLineChart, updateDonutChart, reinitCharts } from './charts.js'
import { DatePicker, toISO, fromISO } from './datePicker.js'

const { fetchData, refreshData, SOURCE_REAL, SOURCE_MOCK } = DS

// ── State ─────────────────────────────────────────────────────────────────────
let appData       = null
let currentFilter = 'all'
let dateRange     = { from: null, to: null }
let activePreset  = '1m'
let dpFrom        = null
let dpTo          = null
const tm          = new ThemeManager()
let liveTimer     = null
let countdownTimer = null

// ── Plan config ───────────────────────────────────────────────────────────────
const PLAN_STORAGE_KEY = 'claude-plan-config'
const PLANS = [
  { id: 'free',   label: 'Free',   limit:    10_000 },
  { id: 'pro',    label: 'Pro',    limit:    44_000 },
  { id: 'max5',   label: 'Max 5×', limit:   220_000 },
  { id: 'max20',  label: 'Max 20×',limit:   880_000 },
  { id: 'teams',  label: 'Teams',  limit:    44_000 },
  { id: 'custom', label: 'Custom', limit:   100_000 },
]

function loadPlanConfig() {
  try { return JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY)) || {} } catch { return {} }
}
function savePlanConfig(cfg) {
  localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(cfg))
}

let planConfig = { planId: 'pro', customLimit: 100_000, ...loadPlanConfig() }
let planWindow = '5h'  // active time window: '5h' | '24h' | '7d' | '30d'

function activePlan() {
  return PLANS.find(p => p.id === planConfig.planId) || PLANS[1]
}
function planLimit() {
  const p = activePlan()
  return p.id === 'custom' ? (planConfig.customLimit || 100_000) : p.limit
}

// Window helpers
const WINDOW_LABELS = {
  '5h':  'Session · 5h window',
  '24h': 'Daily · since midnight',
  '7d':  'Weekly · last 7 days',
  '30d': 'Monthly · last 30 days',
}
const WINDOW_SCALE = { '5h': 1, '24h': 4.8, '7d': 33.6, '30d': 144 }

function getWindowTokens(win) {
  switch (win) {
    case '5h':  return appData?.tokensLast5h || 0
    case '24h': return (appData?.todayHourly || []).reduce((s, h) => s + h.tokens, 0)
    case '7d':  return (appData?.dailyTokens || []).slice(-7).reduce((s, d) => s + d.tokens, 0)
    case '30d': return (appData?.dailyTokens || []).reduce((s, d) => s + d.tokens, 0)
    default:    return 0
  }
}
function getWindowLimit(win) {
  return Math.round(planLimit() * (WINDOW_SCALE[win] || 1))
}
function getWindowResetMs(win) {
  const now = new Date()
  switch (win) {
    case '5h': return appData?.windowResetMs || null
    case '24h': {
      const m = new Date(now); m.setDate(m.getDate() + 1); m.setHours(0, 0, 0, 0)
      return m.getTime()
    }
    case '7d': {
      const m = new Date(now)
      const diff = ((8 - m.getDay()) % 7) || 7
      m.setDate(m.getDate() + diff); m.setHours(0, 0, 0, 0)
      return m.getTime()
    }
    case '30d':
      return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0).getTime()
    default: return null
  }
}

// ── Formatting ────────────────────────────────────────────────────────────────
function fmtNum(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return String(Math.round(n))
}
function fmtTokens(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K'
  return String(n)
}
function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60)  return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60)  return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24)  return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer = null
function toast(msg, ms = 3200) {
  const el = document.getElementById('toast')
  el.textContent = msg
  el.classList.remove('hidden')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms)
}

// ── Data source banner ────────────────────────────────────────────────────────
function updateSourceBanner() {
  const banner  = document.getElementById('source-banner')
  const real    = document.getElementById('source-real')
  const mock    = document.getElementById('source-mock')
  const mockDir = document.getElementById('mock-dir-hint')
  const infoEl  = document.getElementById('source-info')

  if (!banner) return

  if (DS.source === SOURCE_REAL) {
    banner.style.display = 'flex'
    real.classList.remove('hidden')
    mock.classList.add('hidden')
    if (infoEl) infoEl.textContent = DS.claudeDir || '~/.claude'
  } else {
    banner.style.display = 'flex'
    real.classList.add('hidden')
    mock.classList.remove('hidden')
    if (mockDir) mockDir.textContent = DS.lastError
      ? `Error: ${DS.lastError}`
      : 'Could not reach /api/claude-data'
  }
}

// ── Metric cards ──────────────────────────────────────────────────────────────
const METRICS = [
  { key: 'totalConversations', label: 'Total Conversations', icon: 'chat-bubble-left-right', fmt: fmtNum },
  { key: 'sessionsThisMonth',  label: 'Sessions · Month',    icon: 'calendar-days',          fmt: fmtNum },
  { key: 'sessionsThisWeek',   label: 'Sessions · Week',     icon: 'calendar',               fmt: fmtNum },
  { key: 'totalTokens',        label: 'Total Tokens',        icon: 'language',               fmt: fmtTokens },
  { key: 'projects',           label: 'Projects',            icon: 'folder',                 fmt: n => String(n) },
  { key: 'storageUsed',        label: 'Storage Used',        icon: 'circle-stack',           fmt: n => `${n} MB` }
]

function renderMetrics() {
  const grid = document.getElementById('metrics-grid')
  if (!grid) return
  grid.innerHTML = METRICS.map(m => `
    <div class="metric-card" data-mkey="${m.key}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <p class="text-xs leading-none truncate" style="color:var(--color-text-secondary);">${m.label}</p>
          <p class="metric-val text-xl font-bold mt-2 leading-none tabular-nums" style="color:var(--color-text-primary);">
            ${m.fmt(appData.metrics[m.key])}
          </p>
        </div>
        <span class="metric-icon">${icon(m.icon, { size: 19 })}</span>
      </div>
    </div>
  `).join('')
}

function updateMetricValues() {
  METRICS.forEach(m => {
    const el = document.querySelector(`[data-mkey="${m.key}"] .metric-val`)
    if (!el) return
    const next = m.fmt(appData.metrics[m.key])
    if (el.textContent.trim() !== next) {
      el.textContent = next
      el.classList.remove('value-flash')
      void el.offsetWidth
      el.classList.add('value-flash')
    }
  })
}

// ── Donut legend ──────────────────────────────────────────────────────────────
function renderDonutLegend() {
  const el = document.getElementById('donut-legend')
  if (!el) return
  const dist  = appData.projectDistribution
  const total = Object.values(dist).reduce((a, b) => a + b, 0)
  const cc    = tm.getChartColors()
  el.innerHTML = Object.entries(dist)
    .sort((a, b) => b[1] - a[1])
    .map(([name, val], i) => {
      const pct   = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0'
      const color = cc[i % cc.length]
      return `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <div class="w-2 h-2 rounded-full shrink-0" style="background:${color};"></div>
            <span class="text-xs truncate capitalize" style="color:var(--color-text-secondary);">${name}</span>
          </div>
          <span class="text-xs font-medium tabular-nums shrink-0" style="color:var(--color-text-muted);">${pct}%</span>
        </div>`
    }).join('')
}

// ── Table ─────────────────────────────────────────────────────────────────────
function stateStyle(state) {
  switch (state) {
    case 'active':  return { bg: 'rgba(34,197,94,0.12)',   color: '#22c55e' }
    case 'recent':  return { bg: 'rgba(59,130,246,0.12)',  color: '#3b82f6' }
    default:        return { bg: 'rgba(113,113,122,0.12)', color: '#71717a' }
  }
}
function statusStyle(status) {
  switch (status) {
    case 'success': return { bg: 'rgba(34,197,94,0.12)',  color: '#22c55e', dot: '#22c55e', label: 'Success', pulse: false }
    case 'running': return { bg: 'rgba(249,115,22,0.12)', color: '#f97316', dot: '#f97316', label: 'Running', pulse: true  }
    case 'paused':  return { bg: 'rgba(234,179,8,0.12)',  color: '#eab308', dot: '#eab308', label: 'Paused',  pulse: false }
    case 'error':   return { bg: 'rgba(239,68,68,0.12)',  color: '#ef4444', dot: '#ef4444', label: 'Error',   pulse: false }
    default:        return { bg: 'rgba(113,113,122,0.12)',color: '#71717a', dot: '#71717a', label: status,    pulse: false }
  }
}

const CHART_META = {
  today:     { title: 'Token Usage — Today',     sub: 'Hourly consumption · today' },
  yesterday: { title: 'Token Usage — Yesterday', sub: 'Hourly consumption · yesterday' },
  '7d':      { title: 'Token Usage — 7 Days',    sub: 'Daily consumption · last 7 days' },
  '1m':      { title: 'Token Usage — 1 Month',   sub: 'Daily consumption · last 30 days' },
  '3m':      { title: 'Token Usage — 3 Months',  sub: 'Daily consumption · last 3 months' },
  all:       { title: 'Token Usage — All Time',  sub: 'Daily consumption · all time' },
}

function updateChartMeta(preset) {
  const meta = CHART_META[preset] || { title: 'Token Usage Over Time', sub: 'Daily consumption · custom range' }
  const titleEl = document.getElementById('chart-title')
  const subEl   = document.getElementById('chart-subtitle')
  if (titleEl) titleEl.textContent = meta.title
  if (subEl)   subEl.textContent   = meta.sub
}

function filteredDailyTokens() {
  if (activePreset === 'today')     return appData.todayHourly     || []
  if (activePreset === 'yesterday') return appData.yesterdayHourly || []
  if (!dateRange.from && !dateRange.to) return appData.dailyTokens
  return appData.dailyTokens.filter(d => {
    if (dateRange.from && d.date < dateRange.from) return false
    if (dateRange.to   && d.date > dateRange.to)   return false
    return true
  })
}

function filteredConvs() {
  let convs = appData.conversations
  if (currentFilter !== 'all') convs = convs.filter(c => c.state === currentFilter)
  if (dateRange.from || dateRange.to) {
    const from = dateRange.from ? fromISO(dateRange.from).getTime() : 0
    const to   = dateRange.to   ? fromISO(dateRange.to).getTime() + 86_399_999 : Infinity
    convs = convs.filter(c => c.lastActivity >= from && c.lastActivity <= to)
  }
  return convs
}

function renderTable() {
  const tbody   = document.getElementById('conversations-tbody')
  const countEl = document.getElementById('table-count')
  if (!tbody) return

  const convs = filteredConvs()
  if (countEl) countEl.textContent = `Showing ${convs.length} of ${appData.conversations.length} conversations`

  if (convs.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="8" class="px-4 py-10 text-center text-xs" style="color:var(--color-text-muted);">
        No conversations match this filter.
      </td></tr>`
    return
  }

  tbody.innerHTML = convs.map(c => {
    const ss      = stateStyle(c.state)
    const st      = statusStyle(c.status)
    const display = c.title || c.project  // prefer AI-generated title
    const sub     = c.title ? `<span class="block text-[10px] truncate" style="color:var(--color-text-muted);" title="${c.cwd || ''}">${c.project}</span>` : ''
    return `
      <tr>
        <td class="px-4 py-2.5 font-mono text-xs" style="color:var(--color-text-muted);" title="${c.sessionId || ''}">${c.id}</td>
        <td class="px-4 py-2.5 max-w-[160px]">
          <span class="font-medium text-xs block truncate capitalize" style="color:var(--color-text-primary);" title="${display}">${display}</span>
          ${sub}
        </td>
        <td class="px-4 py-2.5">
          <span class="text-xs" style="color:var(--color-text-secondary);">${c.model}</span>
        </td>
        <td class="px-4 py-2.5 text-right tabular-nums text-xs" style="color:var(--color-text-secondary);">${c.messages}</td>
        <td class="px-4 py-2.5 text-right tabular-nums text-xs font-medium" style="color:var(--color-text-primary);">${fmtTokens(c.tokens)}</td>
        <td class="px-4 py-2.5 whitespace-nowrap text-xs" style="color:var(--color-text-muted);">${timeAgo(c.lastActivity)}</td>
        <td class="px-4 py-2.5">
          <span class="badge capitalize" style="background:${ss.bg};color:${ss.color};">${c.state}</span>
        </td>
        <td class="px-4 py-2.5">
          <span class="badge" style="background:${st.bg};color:${st.color};">
            <span class="inline-block w-1.5 h-1.5 rounded-full${st.pulse ? ' dot-pulse' : ''}" style="background:${st.dot};"></span>
            ${st.label}
          </span>
        </td>
      </tr>`
  }).join('')
}

// ── Filter tabs ───────────────────────────────────────────────────────────────
function setupFilterTabs() {
  document.getElementById('filter-tabs')?.addEventListener('click', e => {
    const btn = e.target.closest('.filter-tab')
    if (!btn || !btn.dataset.filter) return
    document.querySelectorAll('#filter-tabs .filter-tab').forEach(b => b.classList.remove('active-tab'))
    btn.classList.add('active-tab')
    currentFilter = btn.dataset.filter
    renderTable()
  })
}

// ── Date range helpers ────────────────────────────────────────────────────────
function presetRange(key) {
  const today = new Date()
  const todayISO = toISO(today)
  switch (key) {
    case 'today':     return { from: todayISO, to: todayISO }
    case 'yesterday': {
      const y = new Date(today); y.setDate(y.getDate() - 1)
      const yISO = toISO(y)
      return { from: yISO, to: yISO }
    }
    case '7d': {
      const d = new Date(today); d.setDate(d.getDate() - 6)
      return { from: toISO(d), to: todayISO }
    }
    case '1m': {
      const d = new Date(today); d.setMonth(d.getMonth() - 1)
      return { from: toISO(d), to: todayISO }
    }
    case '3m': {
      const d = new Date(today); d.setMonth(d.getMonth() - 3)
      return { from: toISO(d), to: todayISO }
    }
    case 'all': return { from: '2020-01-01', to: todayISO }
    default:    return { from: null, to: null }
  }
}

function moveLampIndicator(preset) {
  const bar       = document.getElementById('time-range-bar')
  const indicator = document.getElementById('time-range-indicator')
  if (!bar || !indicator) return

  bar.querySelectorAll('.trw-btn').forEach(b => b.classList.remove('trw-active'))

  if (!preset) {
    indicator.style.opacity = '0'
    return
  }
  const btn = bar.querySelector(`[data-range="${preset}"]`)
  // Button may be hidden on mobile (e.g. "3 Months"); don't position if invisible
  if (!btn || btn.offsetWidth === 0) { indicator.style.opacity = '0'; return }

  btn.classList.add('trw-active')
  indicator.style.opacity = '1'
  indicator.style.left  = btn.offsetLeft + 'px'
  indicator.style.width = btn.offsetWidth + 'px'
}

function applyDateRange(from, to, preset = null) {
  dateRange    = { from, to }
  activePreset = preset

  moveLampIndicator(preset)
  if (dpFrom) dpFrom.setValue(from || toISO(new Date()))
  if (dpTo)   dpTo.setValue(to   || toISO(new Date()))

  updateChartMeta(preset)
  renderTable()
  updateLineChart(filteredDailyTokens(), tm.getColors())
}

// ── Date filter setup ─────────────────────────────────────────────────────────
function setupDateFilter() {
  const { from: initFrom, to: initTo } = presetRange('1m')
  dateRange = { from: initFrom, to: initTo }

  dpFrom = new DatePicker({
    trigger:    document.getElementById('dp-from-trigger'),
    label:      document.getElementById('dp-from-label'),
    initialISO: initFrom,
    onSelect: iso => {
      if (iso > dpTo.getISO()) { toast('⚠️ "From" must be before "To"'); dpFrom.setValue(dateRange.from); return }
      applyDateRange(iso, dpTo.getISO(), null)
    }
  })
  dpTo = new DatePicker({
    trigger:    document.getElementById('dp-to-trigger'),
    label:      document.getElementById('dp-to-label'),
    initialISO: initTo,
    onSelect: iso => {
      if (iso < dpFrom.getISO()) { toast('⚠️ "To" must be after "From"'); dpTo.setValue(dateRange.to); return }
      applyDateRange(dpFrom.getISO(), iso, null)
    }
  })

  // Preset buttons
  document.querySelectorAll('.time-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const { from, to } = presetRange(btn.dataset.range)
      applyDateRange(from, to, btn.dataset.range)
    })
  })

  // Position indicator once layout is settled
  setTimeout(() => moveLampIndicator(activePreset), 0)

  // Refresh button
  const refreshLabel = () => `${icon('arrow-path', { size: 15 })} Refresh`
  document.getElementById('refresh-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('refresh-btn')
    btn.innerHTML = `${icon('arrow-path', { size: 15, cls: 'spin' })} Refreshing…`
    appData = await refreshData(appData)
    renderAll()
    updateSourceBanner()
    btn.innerHTML = refreshLabel()
    toast(DS.source === SOURCE_REAL ? '✓ Data refreshed from ~/.claude' : '✓ Mock data regenerated')
  })
}

// ── Theme controls (HeroUI dropdown) ──────────────────────────────────────────
const THEME_OPTIONS = [
  { id: 'dark-orange', label: 'Dark'    },
  { id: 'light',       label: 'Light'   },
  { id: 'dracula',     label: 'Dracula' },
]

const CHECK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" fill="none" viewBox="0 0 24 24" stroke-width="2.4" stroke="currentColor" class="hi theme-dd-check" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>`

/** Display name + accent swatch for any theme id (incl. uploaded custom) */
function themeMeta(id) {
  const t = tm.themes[id]
  const opt = THEME_OPTIONS.find(o => o.id === id)
  const label = opt?.label || t?.name || 'Custom'
  const accent = t?.colors?.accent || 'var(--color-accent)'
  return { label, accent }
}

/** Themes shown in the menu — built-ins plus the active custom theme if present */
function menuThemeIds() {
  const ids = THEME_OPTIONS.map(o => o.id)
  if (tm.themes.custom) ids.push('custom')
  return ids
}

function renderThemeDropdown() {
  const id = tm.currentId
  const { label, accent } = themeMeta(id)

  const labelEl  = document.getElementById('theme-dd-label')
  const swatchEl = document.getElementById('theme-dd-swatch')
  if (labelEl)  labelEl.textContent = label
  if (swatchEl) swatchEl.style.background = accent

  const menu = document.getElementById('theme-dd-menu')
  if (!menu) return
  menu.innerHTML = menuThemeIds().map(tid => {
    const m = themeMeta(tid)
    return `
      <button class="theme-dd-item ${tid === id ? 'active' : ''}" data-theme="${tid}" role="menuitem" type="button">
        <span class="theme-dd-swatch" style="background:${m.accent};"></span>
        <span class="theme-dd-name">${m.label}</span>
        ${CHECK_ICON}
      </button>`
  }).join('')
}

// Kept for compatibility with init() — refreshes the dropdown to the active theme
function markActiveTheme() { renderThemeDropdown() }

function applyTheme(id) {
  tm.setTheme(id)
  renderThemeDropdown()
  reinitCharts(filteredDailyTokens(), appData.projectDistribution, tm.getColors())
  renderDonutLegend()
}

function setupThemeControls() {
  const dd      = document.getElementById('theme-dd')
  const trigger = document.getElementById('theme-dd-trigger')
  const menu    = document.getElementById('theme-dd-menu')

  const closeMenu = () => {
    menu?.classList.remove('open')
    trigger?.classList.remove('theme-dd-trigger-open')
    trigger?.setAttribute('aria-expanded', 'false')
  }
  const openMenu = () => {
    renderThemeDropdown()
    menu?.classList.add('open')
    trigger?.classList.add('theme-dd-trigger-open')
    trigger?.setAttribute('aria-expanded', 'true')
  }

  trigger?.addEventListener('click', e => {
    e.stopPropagation()
    menu?.classList.contains('open') ? closeMenu() : openMenu()
  })
  menu?.addEventListener('click', e => {
    const item = e.target.closest('.theme-dd-item')
    if (!item) return
    applyTheme(item.dataset.theme)
    closeMenu()
  })
  // Close on outside click / Escape
  document.addEventListener('click', e => {
    if (!dd?.contains(e.target)) closeMenu()
  })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu() })

  // Upload custom theme
  document.getElementById('theme-file-input')?.addEventListener('change', async e => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      await tm.loadFromFile(file)
      renderThemeDropdown()
      reinitCharts(filteredDailyTokens(), appData.projectDistribution, tm.getColors())
      renderDonutLegend()
      toast(`✓ Theme "${tm.getCurrent().name}" applied`)
    } catch (err) {
      toast(`✗ ${err.message}`)
    }
    e.target.value = ''
  })
}

// ── Plan widget ───────────────────────────────────────────────────────────────
function barColor(pct) {
  if (pct >= 0.8) return 'var(--color-danger)'
  if (pct >= 0.6) return 'var(--color-warning)'
  return 'var(--color-success)'
}

function fmtCountdown(ms) {
  if (ms <= 0) return 'Now'
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h}h ${String(m).padStart(2,'0')}m ${String(s).padStart(2,'0')}s`
  return `${m}m ${String(s).padStart(2,'0')}s`
}

function renderPlanWidget() {
  const plan  = activePlan()
  const limit = getWindowLimit(planWindow)
  const used  = getWindowTokens(planWindow)
  const left  = Math.max(0, limit - used)
  const pct   = Math.min(1, limit > 0 ? used / limit : 0)
  const col   = barColor(pct)

  // Sync window tab active state
  document.querySelectorAll('.plan-win-btn').forEach(b =>
    b.classList.toggle('active-tab', b.dataset.window === planWindow)
  )

  const subEl   = document.getElementById('plan-window-sub')
  const labelEl = document.getElementById('plan-label-display')
  const usedEl  = document.getElementById('plan-used')
  const leftEl  = document.getElementById('plan-left')
  const barEl   = document.getElementById('plan-bar')
  const pctEl   = document.getElementById('plan-pct')
  const limitEl = document.getElementById('plan-limit-label')

  if (subEl)   subEl.textContent   = WINDOW_LABELS[planWindow] || planWindow
  if (labelEl) labelEl.textContent = plan.label
  if (usedEl)  usedEl.textContent  = fmtTokens(used)
  if (leftEl) { leftEl.textContent = fmtTokens(left); leftEl.style.color = col }
  if (barEl)  { barEl.style.width = `${(pct * 100).toFixed(1)}%`; barEl.style.background = col }
  if (pctEl)   pctEl.textContent   = `${(pct * 100).toFixed(1)}%`
  if (limitEl) limitEl.textContent = `${fmtTokens(limit)} limit`

  updatePlanCountdown()
}

function updatePlanCountdown() {
  const resetEl = document.getElementById('plan-reset')
  if (!resetEl) return
  const resetMs = getWindowResetMs(planWindow)
  if (!resetMs) { resetEl.textContent = 'No activity'; return }
  const remaining = resetMs - Date.now()
  resetEl.textContent = remaining > 0 ? fmtCountdown(remaining) : 'Resetting…'
}

function startCountdown() {
  clearInterval(countdownTimer)
  countdownTimer = setInterval(updatePlanCountdown, 1000)
}

// ── Metric detail overlays ────────────────────────────────────────────────────
function svgBar(pct, color = 'var(--color-accent)') {
  const w = Math.min(100, Math.max(0, pct)).toFixed(1)
  return `<div class="rounded-full overflow-hidden mt-1" style="height:5px;background:var(--color-bg-secondary);">
    <div class="h-full rounded-full" style="width:${w}%;background:${color};transition:width 0.5s;"></div>
  </div>`
}

function detailStatRow(label, value, pct, color = 'var(--color-accent)') {
  return `<div>
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs truncate" style="color:var(--color-text-secondary);">${label}</span>
      <span class="text-xs font-medium tabular-nums shrink-0" style="color:var(--color-text-primary);">${value}</span>
    </div>
    ${svgBar(pct, color)}
  </div>`
}

function detailSection(title, bodyHtml) {
  return `<div>
    <p class="text-[10px] uppercase tracking-wide font-semibold mb-2" style="color:var(--color-text-muted);">${title}</p>
    <div class="space-y-2.5">${bodyHtml}</div>
  </div>`
}

function divider() { return `<div style="height:1px;background:var(--color-border);"></div>` }

function renderConvDetail() {
  const convs  = appData.conversations
  const total  = convs.length || 1
  const states  = {}
  const models  = {}
  for (const c of convs) {
    states[c.state] = (states[c.state] || 0) + 1
    const m = c.model || 'Unknown'
    models[m] = (models[m] || 0) + 1
  }
  const stateColors = { active: 'var(--color-success)', recent: 'var(--color-info)', inactive: 'var(--color-text-muted)' }
  const stateRows = Object.entries(states).map(([k, v]) =>
    detailStatRow(`${k.charAt(0).toUpperCase() + k.slice(1)}`, `${v} (${((v/total)*100).toFixed(0)}%)`, (v/total)*100, stateColors[k] || 'var(--color-accent)')
  ).join('')
  const modelRows = Object.entries(models).sort((a,b) => b[1]-a[1]).map(([m, v]) =>
    detailStatRow(m, `${v}`, (v/total)*100, 'var(--color-accent)')
  ).join('')
  const top5 = [...convs].sort((a,b) => b.tokens-a.tokens).slice(0, 5)
  const maxTok = top5[0]?.tokens || 1
  const top5Rows = top5.map(c =>
    detailStatRow(c.title || c.project || c.id, fmtTokens(c.tokens), (c.tokens/maxTok)*100, 'var(--color-info)')
  ).join('')
  return [detailSection('By State', stateRows), divider(), detailSection('By Model', modelRows), divider(), detailSection('Top Sessions by Tokens', top5Rows)].join('')
}

function renderTokensDetail() {
  const b = appData.conversations.reduce((acc, c) => {
    acc.input      += c.inputTokens      || 0
    acc.output     += c.outputTokens     || 0
    acc.cacheRead  += c.cacheReadTokens  || 0
    acc.cacheWrite += c.cacheWriteTokens || 0
    return acc
  }, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
  const total = b.input + b.output + b.cacheRead + b.cacheWrite || 1
  const maxVal = Math.max(b.input, b.output, b.cacheRead, b.cacheWrite, 1)
  const types = [
    { label: 'Input',       v: b.input,      color: 'var(--color-info)'    },
    { label: 'Output',      v: b.output,     color: 'var(--color-accent)'  },
    { label: 'Cache Read',  v: b.cacheRead,  color: 'var(--color-success)' },
    { label: 'Cache Write', v: b.cacheWrite, color: 'var(--color-warning)' },
  ]
  const rows = types.map(t =>
    detailStatRow(`${t.label} · ${((t.v/total)*100).toFixed(1)}%`, fmtTokens(t.v), (t.v/maxVal)*100, t.color)
  ).join('')
  return `<div class="text-center py-2 rounded-xl" style="background:var(--color-bg-secondary);">
    <p class="text-2xl font-bold tabular-nums" style="color:var(--color-text-primary);">${fmtTokens(total)}</p>
    <p class="text-xs mt-0.5" style="color:var(--color-text-muted);">total tokens (all time)</p>
  </div>
  ${divider()}
  ${detailSection('Breakdown by Type', rows)}
  <p class="text-[10px]" style="color:var(--color-text-muted);">Total = Input + Output + Cache Reads. Cache writes are tracked separately but excluded from usage totals.</p>`
}

function renderProjectsDetail() {
  const dist  = appData.projectDistribution
  const total = Object.values(dist).reduce((a,b) => a+b, 0) || 1
  const sorted = Object.entries(dist).sort((a,b) => b[1]-a[1])
  const cc = tm.getChartColors()
  const rows = sorted.map(([name, val], i) =>
    detailStatRow(`${name} · ${((val/total)*100).toFixed(1)}%`, fmtTokens(val), (val/total)*100, cc[i % cc.length])
  ).join('')
  return `<div class="text-center py-2 rounded-xl" style="background:var(--color-bg-secondary);">
    <p class="text-2xl font-bold" style="color:var(--color-text-primary);">${sorted.length}</p>
    <p class="text-xs mt-0.5" style="color:var(--color-text-muted);">projects tracked</p>
  </div>
  ${divider()}
  ${detailSection('Token Distribution', rows)}`
}

function renderSessionsDetail(period) {
  const days    = period === 'week' ? 7 : 30
  const slice   = (appData.dailyTokens || []).slice(-days)
  const maxConv = Math.max(...slice.map(d => d.conversations), 1)
  const total   = slice.reduce((s, d) => s + d.conversations, 0)
  const maxDay  = slice.reduce((best, d) => d.conversations > (best?.conversations || 0) ? d : best, null)
  const avg     = slice.length > 0 ? (total / slice.length).toFixed(1) : '0'

  const barW = 10, gap = 3, H = 60
  const chartW = slice.length * (barW + gap) - gap
  const bars = slice.map((d, i) => {
    const h = Math.max(2, (d.conversations / maxConv) * H)
    return `<rect x="${i*(barW+gap)}" y="${H-h}" width="${barW}" height="${h}" rx="2"
      fill="var(--color-accent)" opacity="${d.conversations > 0 ? '0.85' : '0.2'}"/>`
  }).join('')

  return `<div class="grid grid-cols-3 gap-2">
    ${[['Total', fmtNum(total), 'sessions'], ['Avg / Day', avg, 'sessions'], ['Peak Day', maxDay?.conversations || 0, 'sessions']].map(([l,v,u]) =>
      `<div class="rounded-xl p-3 text-center" style="background:var(--color-bg-secondary);">
        <p class="text-lg font-bold tabular-nums" style="color:var(--color-text-primary);">${v}</p>
        <p class="text-[10px] mt-0.5" style="color:var(--color-text-muted);">${l}</p>
      </div>`).join('')}
  </div>
  ${divider()}
  <div>
    <p class="text-[10px] uppercase tracking-wide font-semibold mb-3" style="color:var(--color-text-muted);">Sessions per Day</p>
    <svg width="100%" viewBox="0 0 ${chartW} ${H}" preserveAspectRatio="none" style="height:60px;display:block;">${bars}</svg>
  </div>
  ${maxDay ? `<p class="text-xs" style="color:var(--color-text-muted);">Most active: <span style="color:var(--color-text-primary);">${maxDay.date}</span> · <span style="color:var(--color-accent);font-weight:600;">${maxDay.conversations} sessions</span></p>` : ''}`
}

function renderStorageDetail() {
  const dist  = appData.projectDistribution
  const total = Object.values(dist).reduce((a,b) => a+b, 0) || 1
  const sorted = Object.entries(dist).sort((a,b) => b[1]-a[1])
  const rows = sorted.map(([name, tokens]) => {
    const mb = (tokens * 0.0000038).toFixed(2)
    return detailStatRow(name, `${mb} MB`, (tokens/total)*100, 'var(--color-info)')
  }).join('')
  return `<div class="text-center py-2 rounded-xl" style="background:var(--color-bg-secondary);">
    <p class="text-2xl font-bold" style="color:var(--color-text-primary);">${(total * 0.0000038).toFixed(2)} MB</p>
    <p class="text-xs mt-0.5" style="color:var(--color-text-muted);">estimated total</p>
  </div>
  ${divider()}
  ${detailSection('By Project', rows)}
  <p class="text-[10px]" style="color:var(--color-text-muted);">Estimated at ~3.8 bytes per token. Actual .jsonl file size on disk will vary based on message metadata.</p>`
}

const METRIC_DETAIL_CONFIG = {
  totalConversations: { title: 'Conversations',         sub: 'Breakdown by state, model and top sessions',    render: renderConvDetail    },
  sessionsThisMonth:  { title: 'Sessions This Month',   sub: 'Activity across the current calendar month',    render: () => renderSessionsDetail('month') },
  sessionsThisWeek:   { title: 'Sessions This Week',    sub: 'Activity across the last 7 days',               render: () => renderSessionsDetail('week')  },
  totalTokens:        { title: 'Total Tokens',          sub: 'Token usage breakdown by type (all time)',       render: renderTokensDetail  },
  projects:           { title: 'Projects',              sub: 'Token distribution across all your projects',   render: renderProjectsDetail },
  storageUsed:        { title: 'Storage Used',          sub: 'Estimated storage by project',                  render: renderStorageDetail },
}

function openMetricDetail(key) {
  const def = METRIC_DETAIL_CONFIG[key]
  if (!def) return
  const modal = document.getElementById('metric-detail-modal')
  document.getElementById('metric-detail-title').textContent = def.title
  document.getElementById('metric-detail-sub').textContent   = def.sub
  document.getElementById('metric-detail-body').innerHTML    = def.render()
  modal?.classList.remove('hidden')
}

function setupMetricDetailModal() {
  document.getElementById('close-metric-detail-btn')?.addEventListener('click', () =>
    document.getElementById('metric-detail-modal')?.classList.add('hidden')
  )
  document.getElementById('metric-detail-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden')
  })
  document.getElementById('metrics-grid')?.addEventListener('click', e => {
    const card = e.target.closest('.metric-card')
    if (card?.dataset.mkey) openMetricDetail(card.dataset.mkey)
  })
}

// ── Plan picker modal ─────────────────────────────────────────────────────────
function openPlanModal() {
  const modal = document.getElementById('plan-modal')
  if (!modal) return

  const optionsEl = document.getElementById('plan-options')
  if (optionsEl) {
    optionsEl.innerHTML = PLANS.map(p => `
      <button class="plan-option-btn hero-btn hero-btn-bordered px-3 py-2.5 text-xs font-medium text-left rounded-xl flex flex-col gap-0.5"
              data-plan="${p.id}"
              style="${planConfig.planId === p.id ? `border-color:var(--color-accent);color:var(--color-accent);` : ''}">
        <span class="font-semibold">${p.label}</span>
        <span style="color:var(--color-text-muted);font-size:10px;">${p.id === 'custom' ? 'Set your own' : fmtTokens(p.limit) + ' tokens'}</span>
      </button>
    `).join('')

    optionsEl.querySelectorAll('.plan-option-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        optionsEl.querySelectorAll('.plan-option-btn').forEach(b => {
          b.style.borderColor = ''; b.style.color = ''
        })
        btn.style.borderColor = 'var(--color-accent)'
        btn.style.color       = 'var(--color-accent)'
        planConfig.planId     = btn.dataset.plan
        const customRow = document.getElementById('custom-limit-row')
        if (customRow) customRow.classList.toggle('hidden', planConfig.planId !== 'custom')
      })
    })
  }

  const customRow   = document.getElementById('custom-limit-row')
  const customInput = document.getElementById('custom-limit-input')
  if (customRow)   customRow.classList.toggle('hidden', planConfig.planId !== 'custom')
  if (customInput) customInput.value = planConfig.customLimit || 100_000

  modal.classList.remove('hidden')
}

function closePlanModal() {
  document.getElementById('plan-modal')?.classList.add('hidden')
}

function setupPlanModal() {
  // Window tab switching
  document.querySelectorAll('.plan-win-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      planWindow = btn.dataset.window
      renderPlanWidget()
    })
  })

  document.getElementById('plan-picker-btn')?.addEventListener('click', openPlanModal)
  document.getElementById('close-plan-modal-btn')?.addEventListener('click', closePlanModal)
  document.getElementById('plan-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) closePlanModal()
  })
  document.getElementById('save-plan-btn')?.addEventListener('click', () => {
    const customInput = document.getElementById('custom-limit-input')
    if (customInput && planConfig.planId === 'custom') {
      planConfig.customLimit = Math.max(1000, parseInt(customInput.value, 10) || 100_000)
    }
    savePlanConfig(planConfig)
    renderPlanWidget()
    closePlanModal()
    toast(`✓ Plan set to ${activePlan().label}`)
  })
}

// ── Live / periodic updates ───────────────────────────────────────────────────
function startLiveUpdates() {
  clearInterval(liveTimer)

  if (DS.source === SOURCE_REAL) {
    // Re-fetch real data every 30 seconds
    liveTimer = setInterval(async () => {
      try {
        appData = await fetchData()
        renderMetrics()
        renderTable()
        renderDonutLegend()
        renderPlanWidget()
        updateLineChart(filteredDailyTokens(), tm.getColors())
        updateDonutChart(appData.projectDistribution, tm.getColors())
      } catch { /* stay on current data */ }
    }, 30_000)
  } else {
    // Animate mock data every 5 seconds for the "live" feel
    liveTimer = setInterval(() => {
      liveUpdate(appData)
      updateMetricValues()
      renderPlanWidget()
      updateLineChart(filteredDailyTokens(), tm.getColors())
      updateDonutChart(appData.projectDistribution, tm.getColors())
      renderDonutLegend()
    }, 5_000)
  }
}

// ── Full render ───────────────────────────────────────────────────────────────
function renderAll() {
  renderMetrics()
  renderTable()
  renderDonutLegend()
  renderPlanWidget()

  const lc = document.getElementById('line-chart')
  const dc = document.getElementById('donut-chart')
  const c  = tm.getColors()
  if (lc) initLineChart(lc, filteredDailyTokens(), c)
  if (dc) initDonutChart(dc, appData.projectDistribution, c)
}

// ── Setup guide modal ─────────────────────────────────────────────────────────
function setupGuideModal() {
  document.getElementById('setup-guide-btn')?.addEventListener('click', () => {
    document.getElementById('setup-guide-modal')?.classList.remove('hidden')
  })
  document.getElementById('close-guide-btn')?.addEventListener('click', () => {
    document.getElementById('setup-guide-modal')?.classList.add('hidden')
  })
  document.getElementById('setup-guide-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden')
  })

  // Custom-theme upload guide
  document.getElementById('theme-guide-btn')?.addEventListener('click', () => {
    document.getElementById('theme-guide-modal')?.classList.remove('hidden')
  })
  document.getElementById('close-theme-guide-btn')?.addEventListener('click', () => {
    document.getElementById('theme-guide-modal')?.classList.add('hidden')
  })
  document.getElementById('theme-guide-modal')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add('hidden')
  })
}

// ── Boot ──────────────────────────────────────────────────────────────────────
async function init() {
  // Apply saved theme before rendering anything
  tm.restoreTheme()
  markActiveTheme(tm.currentId)

  // Show skeleton state
  const grid = document.getElementById('metrics-grid')
  if (grid) grid.innerHTML = '<div class="col-span-full text-xs text-center py-4" style="color:var(--color-text-muted);">Loading data…</div>'

  // Fetch data (real or mock)
  appData = await fetchData()
  updateSourceBanner()

  // Wire up UI
  setupFilterTabs()
  setupDateFilter()
  setupThemeControls()
  setupGuideModal()
  setupPlanModal()
  setupMetricDetailModal()

  updateChartMeta(activePreset)
  renderAll()
  startLiveUpdates()
  startCountdown()

  // Ensure lamp indicator is correct after full render
  setTimeout(() => moveLampIndicator(activePreset), 50)
}

document.addEventListener('DOMContentLoaded', init)
