/**
 * Local Claude Code data reader.
 * Reads ~/.claude/projects/ JSONL files entirely on-device.
 * No network requests are made. No data leaves the machine.
 */

import fs   from 'fs'
import path from 'path'
import os   from 'os'
import { createReadStream } from 'fs'
import { createInterface  } from 'readline'

// ── Paths ─────────────────────────────────────────────────────────────────────
export const CLAUDE_DIR   = path.join(os.homedir(), '.claude')
const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects')
const SESSIONS_DIR = path.join(CLAUDE_DIR, 'sessions')

// ── Helpers ───────────────────────────────────────────────────────────────────
function safeReadDir(dir) {
  try { return fs.readdirSync(dir) } catch { return [] }
}

function safeReadJson(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')) } catch { return null }
}

/** Stream-reads a .jsonl file line by line — memory-efficient for large sessions */
async function streamJsonl(filePath) {
  return new Promise(resolve => {
    const records = []
    try {
      const rl = createInterface({
        input: createReadStream(filePath, { encoding: 'utf-8' }),
        crlfDelay: Infinity
      })
      rl.on('line', line => {
        if (!line.trim()) return
        try { records.push(JSON.parse(line)) } catch { /* skip malformed lines */ }
      })
      rl.on('close', () => resolve(records))
      rl.on('error', () => resolve(records))
    } catch {
      resolve(records)
    }
  })
}

/** Derive a human-readable project name from cwd and/or folder name */
function projectName(folderName, cwd) {
  if (cwd) {
    const parts = cwd.replace(/\\/g, '/').split('/').filter(Boolean)
    if (parts.length > 0) return parts[parts.length - 1]
  }
  // Fallback: folder name like "E--GitHub-my-project" → "my-project"
  const segs = folderName.split('--')
  const last  = segs[segs.length - 1]
  return last || folderName
}

/** Short model display name: "claude-sonnet-4-6" → "Sonnet 4.6" */
function modelShort(raw = '') {
  const clean = raw.replace(/-\d{8}$/, '')  // strip date suffix
  const parts = clean.replace(/^claude-/, '').split('-')
  if (parts.length < 2) return raw

  // First digit-starting segment after the model name word marks the version
  const versionIdx = parts.findIndex((p, i) => i > 0 && /^\d/.test(p))
  if (versionIdx < 1) return raw

  const name    = parts.slice(0, versionIdx).join(' ')
  const version = parts.slice(versionIdx).join('.')
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${version}`
}

/** Determine conversation state from last-activity timestamp */
function stateOf(lastMs) {
  const ago = Date.now() - lastMs
  if (ago < 3_600_000)  return 'active'
  if (ago < 86_400_000) return 'recent'
  return 'inactive'
}

// ── Load active session IDs from ~/.claude/sessions/ ─────────────────────────
function loadActiveSessions() {
  const active = new Set()
  for (const f of safeReadDir(SESSIONS_DIR)) {
    if (!f.endsWith('.json')) continue
    const d = safeReadJson(path.join(SESSIONS_DIR, f))
    if (d?.sessionId) active.add(d.sessionId)
  }
  return active
}

// ── Parse one .jsonl file into a conversation object ─────────────────────────
function pad2(n) { return String(n).padStart(2, '0') }

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000

function parseConversation(sessionId, records, folderName) {
  let firstTs = null, lastTs = null
  let model   = null, aiTitle = null, cwd = null
  let userMsgs = 0
  let totalIn = 0, totalOut = 0, totalCacheRead = 0, totalCacheWrite = 0

  // daily breakdown: { 'YYYY-MM-DD': { tokens, input, output } }
  const dailyBreakdown = {}
  // hourly breakdown (local time): { 'YYYY-MM-DDTHH': { tokens } }
  const hourlyBreakdown = {}
  // messages within the last 5-hour window: [{ ts: ms, tokens: number }]
  const recentMsgs = []

  for (const r of records) {
    const ts = r.timestamp
    if (ts) {
      if (!firstTs) firstTs = ts
      lastTs = ts
    }

    if (r.type === 'user') {
      userMsgs++
      if (!cwd) cwd = r.cwd
    }

    if (r.type === 'assistant') {
      const usage = r.message?.usage || {}
      const inp   = usage.input_tokens                  || 0
      const out   = usage.output_tokens                 || 0
      const cRead = usage.cache_read_input_tokens       || 0
      const cWrt  = usage.cache_creation_input_tokens   || 0
      totalIn        += inp
      totalOut       += out
      totalCacheRead += cRead
      totalCacheWrite+= cWrt
      if (!model) model = r.message?.model

      // Attribute to the day and hour this message was produced (local time)
      if (ts) {
        const tsMs = new Date(ts).getTime()
        const dt   = new Date(tsMs)
        const day  = `${dt.getFullYear()}-${pad2(dt.getMonth()+1)}-${pad2(dt.getDate())}`
        if (!dailyBreakdown[day]) dailyBreakdown[day] = { tokens: 0, input: 0, output: 0 }
        dailyBreakdown[day].tokens += inp + out + cRead
        dailyBreakdown[day].input  += inp + cRead
        dailyBreakdown[day].output += out

        const hourKey = `${day}T${pad2(dt.getHours())}`
        if (!hourlyBreakdown[hourKey]) hourlyBreakdown[hourKey] = { tokens: 0 }
        hourlyBreakdown[hourKey].tokens += inp + out + cRead

        // Collect messages within the 5-hour rolling window
        if (Date.now() - tsMs < FIVE_HOURS_MS) {
          recentMsgs.push({ ts: tsMs, tokens: inp + out + cRead })
        }
      }
    }

    if (r.type === 'ai-title') aiTitle = r.aiTitle
  }

  const totalTokens = totalIn + totalOut + totalCacheRead
  const lastMs      = lastTs ? new Date(lastTs).getTime() : Date.now()

  return {
    id:            sessionId.slice(0, 8),
    sessionId,
    project:       projectName(folderName, cwd),
    title:         aiTitle || null,
    model:         modelShort(model),
    modelRaw:      model || '',
    messages:      userMsgs,
    tokens:        totalTokens,
    inputTokens:   totalIn,
    outputTokens:  totalOut,
    cacheReadTokens:  totalCacheRead,
    cacheWriteTokens: totalCacheWrite,
    firstActivity: firstTs ? new Date(firstTs).getTime() : null,
    lastActivity:  lastMs,
    state:         stateOf(lastMs),
    status:        'success',   // overridden below for running sessions
    cwd:           cwd || '',
    dailyBreakdown,
    hourlyBreakdown,
    recentMsgs
  }
}

// ── Main export ───────────────────────────────────────────────────────────────
export async function loadClaudeData() {
  if (!fs.existsSync(PROJECTS_DIR)) {
    throw new Error(`Claude projects directory not found: ${PROJECTS_DIR}`)
  }

  const activeSessions = loadActiveSessions()
  const conversations  = []

  for (const folder of safeReadDir(PROJECTS_DIR)) {
    const folderPath = path.join(PROJECTS_DIR, folder)
    try {
      if (!fs.statSync(folderPath).isDirectory()) continue
    } catch { continue }

    const jsonlFiles = safeReadDir(folderPath).filter(f => f.endsWith('.jsonl'))

    for (const jf of jsonlFiles) {
      const sessionId = jf.slice(0, -6)           // strip '.jsonl'
      const records   = await streamJsonl(path.join(folderPath, jf))
      if (records.length === 0) continue

      const conv = parseConversation(sessionId, records, folder)

      // Mark as running if the session is still open
      if (activeSessions.has(sessionId)) {
        conv.status = 'running'
        conv.state  = 'active'
      }

      conversations.push(conv)
    }
  }

  conversations.sort((a, b) => b.lastActivity - a.lastActivity)

  // ── Build 30-day daily token timeline ──────────────────────────────────────
  const dailyMap = {}
  const now = new Date()
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    dailyMap[key] = { date: key, tokens: 0, conversations: 0 }
  }

  for (const conv of conversations) {
    for (const [day, breakdown] of Object.entries(conv.dailyBreakdown)) {
      if (day in dailyMap) {
        dailyMap[day].tokens        += breakdown.tokens
        dailyMap[day].conversations += 1
      }
    }
  }

  const dailyTokens = Object.values(dailyMap)

  // ── Build hourly token timeline for today and yesterday ─────────────────────
  const todayISO = `${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())}`
  const yest = new Date(now); yest.setDate(yest.getDate() - 1)
  const yesterdayISO = `${yest.getFullYear()}-${pad2(yest.getMonth()+1)}-${pad2(yest.getDate())}`

  const todayHourlyMap = {}, yesterdayHourlyMap = {}
  for (let h = 0; h < 24; h++) {
    const hStr = pad2(h)
    todayHourlyMap[`${todayISO}T${hStr}`]     = { date: `${todayISO}T${hStr}`,     tokens: 0, conversations: 0 }
    yesterdayHourlyMap[`${yesterdayISO}T${hStr}`] = { date: `${yesterdayISO}T${hStr}`, tokens: 0, conversations: 0 }
  }
  for (const conv of conversations) {
    for (const [hourKey, bd] of Object.entries(conv.hourlyBreakdown || {})) {
      if (hourKey in todayHourlyMap) {
        todayHourlyMap[hourKey].tokens        += bd.tokens
        todayHourlyMap[hourKey].conversations += 1
      } else if (hourKey in yesterdayHourlyMap) {
        yesterdayHourlyMap[hourKey].tokens        += bd.tokens
        yesterdayHourlyMap[hourKey].conversations += 1
      }
    }
  }
  const todayHourly     = Object.values(todayHourlyMap)
  const yesterdayHourly = Object.values(yesterdayHourlyMap)

  // ── Project distribution (tokens by project) ────────────────────────────────
  const projectDistribution = {}
  for (const c of conversations) {
    projectDistribution[c.project] = (projectDistribution[c.project] || 0) + c.tokens
  }

  // ── Aggregate metrics ────────────────────────────────────────────────────────
  const totalTokens = conversations.reduce((s, c) => s + c.tokens, 0)
  const monthStart  = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
  const weekStart   = new Date(); weekStart.setDate(weekStart.getDate() - 7); weekStart.setHours(0, 0, 0, 0)

  const metrics = {
    totalConversations: conversations.length,
    sessionsThisMonth:  conversations.filter(c => c.lastActivity >= monthStart.getTime()).length,
    sessionsThisWeek:   conversations.filter(c => c.lastActivity >= weekStart.getTime()).length,
    totalTokens,
    projects:      Object.keys(projectDistribution).length,
    storageUsed:   +(totalTokens * 0.0000038).toFixed(2)
  }

  // ── 5-hour rolling window usage ─────────────────────────────────────────────
  const allRecent = conversations.flatMap(c => c.recentMsgs || [])
  const tokensLast5h  = allRecent.reduce((s, m) => s + m.tokens, 0)
  const oldestInWindow = allRecent.length > 0 ? Math.min(...allRecent.map(m => m.ts)) : null
  const windowResetMs  = oldestInWindow ? oldestInWindow + FIVE_HOURS_MS : null

  // Remove recentMsgs from conversation objects before sending to client
  conversations.forEach(c => { delete c.recentMsgs })

  return {
    source:      'real',
    dataDir:     CLAUDE_DIR,
    metrics,
    conversations,
    dailyTokens,
    todayHourly,
    yesterdayHourly,
    projectDistribution,
    tokensLast5h,
    windowResetMs
  }
}
