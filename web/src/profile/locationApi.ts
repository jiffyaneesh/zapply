/** Free CountriesNow API client — country → state/province → city cascades.
 * Docs: https://countriesnow.space/ — no API key. Timeout + in-memory cache.
 */

const BASE = 'https://countriesnow.space/api/v0.1'
const TIMEOUT_MS = 12_000

type ApiEnvelope<T> = { error: boolean; msg?: string; data: T }

const countryCache = new Map<string, Promise<string[]>>()
const stateCache = new Map<string, Promise<StateOption[]>>()
const cityCache = new Map<string, Promise<string[]>>()

export type StateOption = { name: string; code: string }

async function getJson<T>(url: string): Promise<T> {
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`Location API ${res.status}`)
    const body = (await res.json()) as ApiEnvelope<T>
    if (body.error) throw new Error(body.msg || 'Location API error')
    return body.data
  } finally {
    window.clearTimeout(timer)
  }
}

export function listCountries(fallback: string[] = []): Promise<string[]> {
  const key = 'all'
  if (!countryCache.has(key)) {
    countryCache.set(
      key,
      getJson<Array<{ country?: string; name?: string; iso2?: string }>>(`${BASE}/countries`)
        .then((rows) => {
          const names = rows
            .map((r) => (r.country || r.name || '').trim())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b))
          return names.length ? names : fallback
        })
        .catch(() => fallback),
    )
  }
  return countryCache.get(key)!
}

export function listStates(country: string, fallback: StateOption[] = []): Promise<StateOption[]> {
  const trimmed = country.trim()
  if (!trimmed) return Promise.resolve([])
  const key = trimmed.toLowerCase()
  if (!stateCache.has(key)) {
    const url = `${BASE}/countries/states/q?country=${encodeURIComponent(trimmed)}`
    stateCache.set(
      key,
      getJson<{ name?: string; states?: Array<{ name: string; state_code?: string }> }>(url)
        .then((data) => {
          const states = (data.states || [])
            .map((s) => ({ name: s.name.trim(), code: (s.state_code || '').trim() }))
            .filter((s) => s.name)
            .sort((a, b) => a.name.localeCompare(b.name))
          return states.length ? states : fallback
        })
        .catch(() => fallback),
    )
  }
  return stateCache.get(key)!
}

export function listCities(country: string, state: string, fallback: string[] = []): Promise<string[]> {
  const c = country.trim()
  const s = state.trim()
  if (!c || !s) return Promise.resolve([])
  const key = `${c.toLowerCase()}::${s.toLowerCase()}`
  if (!cityCache.has(key)) {
    const url = `${BASE}/countries/state/cities/q?country=${encodeURIComponent(c)}&state=${encodeURIComponent(s)}`
    cityCache.set(
      key,
      getJson<string[]>(url)
        .then((cities) => {
          const names = (cities || []).map((n) => n.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b))
          return names.length ? names : fallback
        })
        .catch(() => fallback),
    )
  }
  return cityCache.get(key)!
}

/** Map a stored US abbrev (CA) to a full state name when states are loaded. */
export function resolveStateName(stored: string, states: StateOption[]): string {
  const raw = stored.trim()
  if (!raw) return ''
  const byName = states.find((s) => s.name.toLowerCase() === raw.toLowerCase())
  if (byName) return byName.name
  const byCode = states.find((s) => s.code.toLowerCase() === raw.toLowerCase())
  return byCode?.name || raw
}
