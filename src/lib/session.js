// State that survives leaving a page and coming back, until the tab is closed or the user signs out.
import { useEffect, useState } from 'react'

const PRE = 'sk:'
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)

/** Like useState, but remembered for the session under `key`. Saved objects are merged over the defaults. */
export function useSessionState(key, init) {
  const [value, setValue] = useState(() => {
    const def = typeof init === 'function' ? init() : init
    try {
      const raw = sessionStorage.getItem(PRE + key)
      if (raw !== null) { const saved = JSON.parse(raw); return isObj(def) && isObj(saved) ? { ...def, ...saved } : saved }
    } catch { /* storage blocked or unreadable: use the default */ }
    return def
  })
  useEffect(() => { try { sessionStorage.setItem(PRE + key, JSON.stringify(value)) } catch { /* ignore */ } }, [key, value])
  return [value, setValue]
}

export function clearSessionState() {
  try { Object.keys(sessionStorage).filter(k => k.startsWith(PRE)).forEach(k => sessionStorage.removeItem(k)) } catch { /* ignore */ }
}
