/**
 * dataSource.js — fetches real data from the local Vite API middleware,
 * falls back to generated mock data if the endpoint is unavailable.
 * Nothing leaves the machine either way.
 */
import { generateMockData } from './mockData.js'

export const SOURCE_REAL = 'real'
export const SOURCE_MOCK = 'mock'

/** Set after the first successful fetch */
export let source    = null
export let claudeDir = null
export let lastError = null

/**
 * Try to load real data from /api/claude-data.
 * Falls back to mock data on any error and sets source accordingly.
 */
export async function fetchData() {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000)
    const resp  = await fetch('/api/claude-data', { signal: ctrl.signal })
    clearTimeout(timer)

    const json = await resp.json()

    if (!resp.ok || json.error) {
      throw new Error(json.error || `HTTP ${resp.status}`)
    }

    source    = SOURCE_REAL
    claudeDir = json.dataDir
    lastError = null
    return json

  } catch (err) {
    source    = SOURCE_MOCK
    claudeDir = null
    lastError = err.message || String(err)
    console.warn('[DataSource] Falling back to mock data:', lastError)
    return { ...generateMockData(), source: SOURCE_MOCK }
  }
}

/** Re-fetch real data; if currently on mock, upgrade to real if possible */
export async function refreshData(currentData) {
  if (source === SOURCE_MOCK) {
    // Try to upgrade to real data on every refresh click
    const fresh = await fetchData()
    return fresh
  }
  // Already on real data — just re-fetch
  return fetchData()
}
