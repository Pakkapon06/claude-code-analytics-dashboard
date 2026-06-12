function localDateISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

const PROJECTS = ['templates', 'app', 'sdk', 'api', 'dashboard', 'cli', 'web']
const MODELS   = ['claude-sonnet-4-6', 'claude-opus-4-8', 'claude-haiku-4-5']
const STATUSES = ['success', 'running', 'paused', 'error']
const STATUS_W = [0.50, 0.20, 0.20, 0.10]

function rnd(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}
function pickW(arr, weights) {
  let r = Math.random(), cum = 0
  for (let i = 0; i < arr.length; i++) {
    cum += weights[i]
    if (r <= cum) return arr[i]
  }
  return arr[arr.length - 1]
}
function genId() {
  return Math.random().toString(36).substring(2, 10)
}

function stateOf(lastMs) {
  const ago = Date.now() - lastMs
  if (ago < 3_600_000)  return 'active'
  if (ago < 86_400_000) return 'recent'
  return 'inactive'
}

export function generateHourlyTokens(dateISO, maxHour = 23) {
  const out = []
  for (let h = 0; h <= maxHour; h++) {
    const isWork = h >= 8 && h <= 20
    const base     = isWork ? 5_000  : 600
    const variance = isWork ? 18_000 : 2_400
    out.push({
      date:          `${dateISO}T${String(h).padStart(2, '0')}`,
      tokens:        rnd(base, base + variance),
      conversations: rnd(0, isWork ? 3 : 1)
    })
  }
  return out
}

export function generateDailyTokens(days = 30) {
  const out = []
  const now = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const weekend = d.getDay() === 0 || d.getDay() === 6
    const base = weekend ? 42_000 : 138_000
    const variance = weekend ? 28_000 : 92_000
    out.push({
      date: d.toISOString().split('T')[0],
      tokens: rnd(base, base + variance),
      conversations: rnd(weekend ? 4 : 12, weekend ? 18 : 55)
    })
  }
  return out
}

export function generateConversations(count = 25) {
  const now = Date.now()
  return Array.from({ length: count }, () => {
    const lastActivity = now - rnd(0, 7 * 86_400_000)
    return {
      id: genId(),
      project: pick(PROJECTS),
      model: pick(MODELS),
      messages: rnd(3, 180),
      tokens: rnd(800, 480_000),
      lastActivity,
      state: stateOf(lastActivity),
      status: pickW(STATUSES, STATUS_W)
    }
  }).sort((a, b) => b.lastActivity - a.lastActivity)
}

export function calcProjectDistribution(conversations) {
  return conversations.reduce((acc, c) => {
    acc[c.project] = (acc[c.project] || 0) + c.tokens
    return acc
  }, {})
}

export function generateMockData() {
  const conversations = generateConversations(25)
  const dailyTokens   = generateDailyTokens(30)

  const now           = new Date()
  const todayISO      = localDateISO(now)
  const yest          = new Date(now); yest.setDate(yest.getDate() - 1)
  const yesterdayISO  = localDateISO(yest)
  const todayHourly     = generateHourlyTokens(todayISO, now.getHours())
  const yesterdayHourly = generateHourlyTokens(yesterdayISO, 23)

  const totalTokens        = dailyTokens.reduce((s, d) => s + d.tokens, 0)
  const totalConversations = dailyTokens.reduce((s, d) => s + d.conversations, 0)

  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0)
  const weekStart  = new Date(); weekStart.setDate(weekStart.getDate() - 7); weekStart.setHours(0,0,0,0)

  const sessionsThisMonth = dailyTokens.filter(d => new Date(d.date) >= monthStart).reduce((s, d) => s + d.conversations, 0)
  const sessionsThisWeek  = dailyTokens.filter(d => new Date(d.date) >= weekStart).reduce((s, d) => s + d.conversations, 0)

  const tokensLast5h = rnd(8_000, 120_000)
  const windowResetMs = Date.now() + rnd(10 * 60 * 1000, 4 * 60 * 60 * 1000)

  return {
    metrics: {
      totalConversations,
      sessionsThisMonth,
      sessionsThisWeek,
      totalTokens,
      projects: PROJECTS.length,
      storageUsed: +(totalTokens * 0.0000038).toFixed(2)
    },
    conversations,
    dailyTokens,
    todayHourly,
    yesterdayHourly,
    projectDistribution: calcProjectDistribution(conversations),
    tokensLast5h,
    windowResetMs
  }
}

export function liveUpdate(data) {
  const delta = rnd(0, 4_000)
  data.metrics.totalTokens += delta
  data.metrics.storageUsed  = +(data.metrics.totalTokens * 0.0000038).toFixed(2)
  if (Math.random() > 0.75) data.metrics.totalConversations  += 1
  if (Math.random() > 0.80) data.metrics.sessionsThisMonth   += 1
  if (Math.random() > 0.85) data.metrics.sessionsThisWeek    += 1
  if (data.dailyTokens.length > 0) {
    data.dailyTokens[data.dailyTokens.length - 1].tokens += rnd(0, 900)
  }
  if (data.tokensLast5h != null) data.tokensLast5h += rnd(0, 2_000)
  return data
}
