// EB feasibility, tech feasibility and documents: processes that run next to the stage on Franchise and Private sites.
// Ticks go through database functions that enforce the rules (no future dates, first box before Received, undone ticks kept as history).
import { supabase, fetchAll } from './supabase'
import { istDay } from './visits'
import { daysBetween } from './deployment'
import { isHandedOver } from './deals'

export const CHECKS = [
  { key: 'eb', label: 'EB feasibility', first: 'Applied' },
  { key: 'tech', label: 'Tech feasibility', first: 'Raised' },
  { key: 'docs', label: 'Documents', first: 'Asked' },
]
export const CHECK_TYPES = ['Franchise', 'Private']

/** { siteId: { eb: { applied, received }, … } } */
export async function fetchChecks() {
  const rows = await fetchAll(() => supabase.from('site_checks').select('id,site_id,check_key,step,done_on').is('undone_at', null).order('id'))
  const out = {}
  for (const r of rows) ((out[r.site_id] ||= {})[r.check_key] ||= {})[r.step] = r.done_on
  return out
}
const rpc = (fn, args) => supabase.rpc(fn, args).then(({ error }) => { if (error) throw error })
export const tickCheck = (site, check, step, on) => rpc('site_check_tick', { p_site: site, p_check: check, p_step: step, p_on: on || null })
export const undoCheck = (site, check) => rpc('site_check_undo', { p_site: site, p_check: check })

/** state: none → waiting → received. days = waiting so far, or the days it took. */
export function checkState(c, today = istDay()) {
  if (!c?.applied) return { state: 'none', days: null }
  return { state: c.received ? 'received' : 'waiting', applied: c.applied, received: c.received || null, days: daysBetween(c.applied, c.received || today) }
}

/** Dropped sites never count; a site already handed over is not "to do". */
export const inCheckState = (d, key, state) => CHECK_TYPES.includes(d.site_type) && d.stage_category !== 'dropped' && d.checks[key].state === state && (state !== 'none' || !isHandedOver(d))

/** Excel columns for these checks, and the matching values on a row. */
export const CHECK_COLUMNS = CHECKS.flatMap(c => [[`${c.key}_applied`, `${c.label}: ${c.first.toLowerCase()} on`], [`${c.key}_received`, `${c.label}: received on`], [`${c.key}_took`, `${c.label}: days taken`], [`${c.key}_waiting`, `${c.label}: days waiting`]])
export const checkValues = d => !CHECK_TYPES.includes(d.site_type) ? {} : Object.fromEntries(CHECKS.flatMap(({ key }) => {
  const s = d.checks?.[key] || {}
  return [[`${key}_applied`, s.applied], [`${key}_received`, s.received], [`${key}_took`, s.state === 'received' ? s.days : null], [`${key}_waiting`, s.state === 'waiting' ? s.days : null]]
}))
