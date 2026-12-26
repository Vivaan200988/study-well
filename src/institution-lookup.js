import { useEffect, useState } from 'react'
import { api } from './data'

export function lookupInstitutions(value, {localOnly = false} = {}) {
  const query = value.trim()
  return query.length < 2 ? Promise.resolve([]) : api('/institutions?q=' + encodeURIComponent(query) + (localOnly ? '&local=1' : ''))
}

export function useInstitutionLookup(value, enabled = true, localOnly = false) {
  const query = value.trim()
  const [result, setResult] = useState({query: '', rows: []})
  useEffect(() => {
    if (query.length < 2 || !enabled) return
    let active = true
    const timer = setTimeout(() => {
      lookupInstitutions(query, {localOnly}).then(rows => {
        if (active) setResult({query, rows})
      }).catch(() => { if (active) setResult({query, rows: []}) })
    }, 200)
    return () => { active = false; clearTimeout(timer) }
  }, [query, enabled, localOnly])
  return enabled && result.query === query ? result.rows : []
}

export function resolveInstitution(value, rows) {
  const exact = rows.filter(row => row.name.toLowerCase() === value.trim().toLowerCase())
  if (exact.length) return exact.length === 1 ? exact[0] : null
  for (const rank of [0, 1, 2]) {
    const matches = rows.filter(row => row.rank === rank)
    if (matches.length) return matches.length === 1 ? matches[0] : null
  }
  return null
}
