// Monthly handover targets (QIS), typed in by an admin on the Dashboard's City progress table and kept in app_settings.
// { '2026-12': { pa: { Delhi: 30, … }, spp: { … } } } — pa = Franchise + Private together, spp = Strategic Partnerships.
import { supabase } from './supabase'

export const HO_TARGETS_KEY = 'ho_targets'

/** Save some targets of one month. `edits` = [{ team: 'pa' | 'spp', city, qis }]; an empty or zero target is removed. */
export async function saveHoTargets(month, edits) {
  // Read the latest first, so a change made in another window isn't overwritten
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', HO_TARGETS_KEY).maybeSingle()
  if (error) throw error
  const all = structuredClone(data?.value || {})
  for (const { team, city, qis } of edits) {
    const t = ((all[month] ||= {})[team] ||= {})
    if (qis > 0) t[city] = qis
    else delete t[city]
  }
  const { data: saved, error: failed } = await supabase.from('app_settings').upsert({ key: HO_TARGETS_KEY, value: all, updated_at: new Date().toISOString() }).select('key')
  if (failed) throw failed
  if (!saved?.length) throw new Error('The target was not saved')
}
