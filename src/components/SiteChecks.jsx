import { useState } from 'react'
import { Check, Undo2 } from 'lucide-react'
import { Modal, Field, useToast } from './ui'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/supabase'
import { istDay } from '../lib/visits'
import { fmtDate } from '../lib/format'
import { daysBetween } from '../lib/deployment'
import { isHandedOver } from '../lib/deals'
import { CHECKS, inCheckState, tickCheck, undoCheck } from '../lib/checks'

const days = n => `${n} ${n === 1 ? 'day' : 'days'}`
const dm = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })

/** One check on one site: two tick boxes that lock once ticked. */
export function CheckCell({ deal, check, onTick, onUndo }) {
  const s = deal.checks[check.key]
  const pending = s.state === 'none' && deal.stage_category !== 'dropped' && !isHandedOver(deal)
  const sinceAdded = pending ? daysBetween(istDay(deal.created_at), istDay()) : null
  const Box = ({ step, label, on, enabled, note }) => (
    <div className="flex items-center gap-1.5 py-0.5 text-xs">
      <button type="button" role="checkbox" aria-checked={!!on} aria-label={`${check.label}: ${label}, ${deal.name}`} disabled={!!on || !enabled} onClick={() => onTick({ deal, check, step, label })}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${on ? 'border-emerald-600 bg-emerald-600 text-white' : enabled ? 'border-slate-400 bg-white hover:border-brand-600 hover:bg-brand-50' : 'border-slate-200 bg-slate-50'}`}>{on && <Check className="h-3.5 w-3.5" />}</button>
      <span className={on ? 'font-semibold text-slate-800' : enabled ? 'text-slate-600' : 'text-slate-400'}>{label}</span>
      {on && <span className="text-slate-500" title={fmtDate(on)}>{dm(on)}</span>}
      {note}
    </div>
  )
  return (
    <div className="flex min-w-[190px] items-center gap-1 whitespace-nowrap">
      <div className="flex-1">
        <Box step="applied" label={check.first} on={s.applied} enabled
          note={sinceAdded !== null ? <span className={`rounded px-1.5 font-bold ${sinceAdded > 15 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`} title="Days since the site was added, not yet ticked">{days(sinceAdded)} pending</span> : null} />
        <Box step="received" label="Received" on={s.received} enabled={s.state === 'waiting'}
          note={s.state === 'waiting' ? <span className="rounded bg-amber-100 px-1.5 font-bold text-amber-800" title="Days since the first tick, not yet received">ageing {days(s.days)}</span> : s.state === 'received' ? <span className="rounded bg-emerald-50 px-1.5 font-bold text-emerald-800" title="Total days from the first tick to Received">total {days(s.days)}</span> : null} />
      </div>
      {onUndo && s.state !== 'none' && <button className="btn-ghost p-1 text-slate-400 hover:text-slate-800" title="Undo the last tick" aria-label={`Undo the last ${check.label} tick, ${deal.name}`} onClick={() => onUndo(deal, check)}><Undo2 className="h-3.5 w-3.5" /></button>}
    </div>
  )
}

/** Confirms a tick, because it can't be changed afterwards. Admins may enter the date it really happened. */
export function CheckTick({ tick, onClose, onDone }) {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const today = istDay()
  const [on, setOn] = useState(today)
  const [busy, setBusy] = useState(false)
  const [other, setOther] = useState(false)
  const { deal, check, step, label } = tick
  const save = async () => {
    setBusy(true)
    try { await tickCheck(deal.id, check.key, step, on === today ? null : on); toast(`${check.label}: ${label.toLowerCase()} · ${deal.name}`); onDone(); onClose() } catch (e) { toast(errMsg(e), 'error'); setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={`${check.label}: mark as ${label.toLowerCase()}?`}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !on} onClick={save}>{busy ? 'Saving…' : `Mark as ${label.toLowerCase()}`}</button></>}>
      <div className="space-y-3 text-sm">
        <p><b>{deal.name}</b> · {deal.city}</p>
        {other ? <Field label="Date it happened"><input type="date" className="input w-auto" min={(step === 'received' && deal.checks[check.key].applied) || undefined} max={today} value={on} onChange={e => setOn(e.target.value)} /></Field>
          : <p>Date recorded: <b>today, {fmtDate(today)}</b>{isAdmin && <button type="button" className="ml-2 text-xs font-semibold text-brand-700 underline" onClick={() => setOther(true)}>Happened earlier?</button>}</p>}
        {!isAdmin && <p className="text-slate-500">You can't change this afterwards. Only an admin can undo it.</p>}
      </div>
    </Modal>
  )
}

/** Counts and average days per check for the sites in the list. Clicking a count shows those sites. */
export function CheckSummary({ rows, value, onChange }) {
  return (
    <div className="mb-4 grid gap-2 md:grid-cols-3">
      {CHECKS.map(c => {
        const of = st => rows.filter(d => inCheckState(d, c.key, st))
        const took = of('received').map(d => d.checks[c.key].days)
        return (
          <div key={c.key} className="card p-3">
            <div className="flex items-baseline justify-between gap-2"><p className="text-sm font-bold text-slate-900">{c.label}</p>
              <p className="text-xs text-slate-500">{took.length ? <>avg <b className="text-sm text-navy-900">{days(Math.round(took.reduce((a, b) => a + b, 0) / took.length * 10) / 10)}</b> to receive</> : 'no average yet'}</p></div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {[['none', `Not ${c.first.toLowerCase()}`], ['waiting', 'Ageing'], ['received', 'Received']].map(([st, l]) => {
                const active = value === `${c.key}:${st}`
                return <button key={st} aria-pressed={active} onClick={() => onChange(active ? '' : `${c.key}:${st}`)} className={`rounded-lg border px-2 py-1 text-left hover:bg-slate-50 ${active ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200'}`}><span className="block text-lg font-extrabold text-navy-900">{of(st).length}</span><span className="block text-xs text-slate-500">{l}</span></button>
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export const confirmUndo = async (deal, check, toast, done) => {
  const last = deal.checks[check.key].received ? 'Received' : check.first
  if (!window.confirm(`Undo "${last}" for ${check.label} on ${deal.name}?`)) return
  try { await undoCheck(deal.id, check.key); toast(`${check.label}: ${last.toLowerCase()} undone`); done() } catch (e) { toast(errMsg(e), 'error') }
}
