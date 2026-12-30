// A monthly handover target that admins can type into, used by City progress and Handover MoM.
import { useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import { errMsg } from '../../lib/supabase'
import { fmtNum } from '../../lib/format'
import { saveHoTargets } from '../../lib/hoTargets'
import { useToast } from '../ui'

const TEAMS = ['pa', 'spp'] // always asked for both, whatever types are ticked
const TEAM = { pa: 'Prop Acq', spp: 'SPP' }

/**
 * A city's target: a typed-in number. Admins click it to change it, one box for property acquisition and one for SPP.
 * Enter or clicking away saves, Escape cancels.
 */
export default function TargetCell({ city, value, edit, right = false, empty = '' }) {
  const toast = useToast()
  const [draft, setDraft] = useState(null) // { pa: '30', spp: '73' } while editing
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  const shown = value ? fmtNum(value) : empty
  if (!edit) return shown
  const stop = () => setDraft(null)
  const save = async () => {
    if (!draft || busy) return
    const edits = TEAMS.filter(t => draft[t].trim() !== String(edit.of(t, city) || '')).map(t => ({ team: t, city, qis: Number(draft[t].trim() || 0) }))
    if (edits.some(e => !Number.isInteger(e.qis) || e.qis < 0 || e.qis > 9999)) return toast('Type a whole number of QIS', 'error')
    if (!edits.length) return stop()
    setBusy(true)
    try { await saveHoTargets(edit.month, edits); await edit.onSaved(); toast(`${city} target saved`); stop() } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(false) }
  }
  if (!draft) return (
    <button type="button" title={`Click to change the ${city} target`} aria-label={`Change the ${city} target${value ? `, now ${shown}` : ''}`} onClick={() => setDraft(Object.fromEntries(TEAMS.map(t => [t, String(edit.of(t, city) || '')])))}
      className={`group flex h-5 w-full items-center gap-1 rounded hover:bg-amber-200/70 ${right ? 'flex-row-reverse' : 'justify-center'}`}>{value ? shown : <span className="font-normal text-slate-400">–</span>}<Pencil className="h-2.5 w-2.5 text-slate-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 print:hidden" /></button>
  )
  return (
    <span ref={box} className={`flex flex-col gap-0.5 py-0.5 ${right ? 'items-end' : 'items-center'}`} onBlur={e => { if (!box.current?.contains(e.relatedTarget)) save() }}>
      {TEAMS.map((t, i) => (
        <label key={t} className="flex items-center gap-1 text-[10px] font-semibold text-slate-600"><span className="w-11 whitespace-nowrap text-right" title={t === 'pa' ? 'Franchise + Private' : undefined}>{TEAM[t]}</span>
          <input autoFocus={!i} inputMode="numeric" disabled={busy} aria-label={`${city} target, ${TEAM[t]}, QIS`} value={draft[t]} onFocus={e => e.target.select()} onChange={e => setDraft({ ...draft, [t]: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') stop() }} className="w-10 rounded border border-amber-500 bg-white px-1 py-0 text-center text-xs font-semibold leading-5 text-navy-900 outline-none focus:ring-2 focus:ring-amber-300" /></label>
      ))}
    </span>
  )
}
