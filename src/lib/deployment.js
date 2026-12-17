// Deployment journey: the stages after Handover Done. Reads and ticks go through database functions that enforce the rules.
import { supabase } from './supabase'
import { istDay } from './visits'

export const fetchSteps = () => supabase.from('deployment_steps').select('*').order('sort_order').then(({ data, error }) => { if (error) throw error; return data || [] })
export const fetchBoard = site => supabase.rpc('deployment_board', site ? { p_site: site } : {}).then(({ data, error }) => { if (error) throw error; return data || [] })
export const tickStep = (site, step, on) => supabase.rpc('deployment_tick', { p_site: site, p_step: step, p_on: on || null }).then(({ error }) => { if (error) throw error })
export const undoStep = site => supabase.rpc('deployment_undo', { p_site: site }).then(({ error }) => { if (error) throw error })

export const daysBetween = (a, b) => (a && b ? Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5) : null)

/** Adds the journey to a site: each step with its date and the days it took, the step it's waiting for, and the running clocks. */
export function withJourney(site, steps, today = istDay()) {
  let prev = site.ho_date, waiting = null
  const journey = steps.map(s => {
    // A site energized from the pipeline has no tick: show its energization date
    const t = site.ticks?.[s.key] || (s.key === 'energized' && site.energized ? { on: site.energized_on, by: 'Pipeline' } : null)
    if (t) { const took = daysBetween(prev, t.on); prev = t.on || prev; return { ...s, state: 'done', on: t.on, by: t.by, took } }
    if (site.energized) return { ...s, state: 'none' }
    if (!waiting) { waiting = s; return { ...s, state: 'next' } }
    return { ...s, state: 'later' }
  })
  const end = site.energized ? site.energized_on || today : today
  return { ...site, journey, waiting, sinceHo: daysBetween(site.ho_date, end), inStep: site.energized ? null : daysBetween(prev, today), lastOn: prev, ticked: Object.keys(site.ticks || {}).length }
}
