import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Download, MapPin, Undo2 } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/supabase'
import { useSessionState } from '../lib/session'
import { fetchBoard, fetchSteps, undoStep, withJourney } from '../lib/deployment'
import { exportRows } from '../lib/excel'
import { fmtDate, fmtNum, SITE_TYPES } from '../lib/format'
import MultiSelect from '../components/MultiSelect'
import JourneyTick from '../components/JourneyTick'
import { SiteTypeChip } from '../components/Forecast'
import { Empty, PageLoader, useToast } from '../components/ui'

const dm = d => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—')
const avg = xs => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
const START = { q: '', status: 'open', city: [], siteType: [], step: '' }

/** Everything after Handover Done: which stage each site is waiting for, and how long each stage took. */
export default function Deployment() {
  const { isAdmin, isDeployment } = useAuth()
  const canTick = isAdmin || isDeployment
  const toast = useToast()
  const [board, setBoard] = useState(null)
  const [steps, setSteps] = useState([])
  const [error, setError] = useState(null)
  const [f, setF] = useSessionState('deployment:filters', START)
  const [tick, setTick] = useState(null)
  const set = patch => setF(x => ({ ...x, ...patch }))

  const load = useCallback(async () => {
    try { const [s, b] = await Promise.all([fetchSteps(), fetchBoard()]); setSteps(s); setBoard(b); setError(null) } catch (e) { setError(e) }
  }, [])
  useEffect(() => { load() }, [load])

  const all = useMemo(() => (board || []).map(x => withJourney(x, steps)), [board, steps])
  const scoped = useMemo(() => {
    const q = f.q.trim().toLowerCase()
    return all.filter(x => (!f.city.length || f.city.includes(x.city)) && (!f.siteType.length || f.siteType.includes(x.site_type)) && (!q || [x.name, x.site_code, x.city, x.owner].some(v => v && v.toLowerCase().includes(q))))
  }, [all, f.q, f.city, f.siteType])

  if (error) return <div className="p-6"><Empty title="Couldn't load the deployment sites">{errMsg(error)}<div className="mt-3"><button className="btn-secondary" onClick={load}>Try again</button></div></Empty></div>
  if (!board) return <PageLoader />

  const open = scoped.filter(x => !x.energized), live = scoped.filter(x => x.energized)
  const base = f.status === 'open' ? open : f.status === 'energized' ? live : scoped
  const rows = base.filter(x => !f.step || x.waiting?.key === f.step)
    .sort((a, b) => (a.energized ? 1 : 0) - (b.energized ? 1 : 0) || (a.energized ? String(b.energized_on || '').localeCompare(String(a.energized_on || '')) : (b.sinceHo ?? 0) - (a.sinceHo ?? 0)))
  const qis = xs => fmtNum(xs.reduce((a, x) => a + Number(x.qis || 0), 0))
  const summary = steps.map(s => ({ ...s, waiting: open.filter(x => x.waiting?.key === s.key), took: avg(scoped.flatMap(x => x.journey.filter(j => j.key === s.key && j.state === 'done' && j.took !== null && j.by !== 'Pipeline').map(j => j.took))) }))

  const undo = async x => {
    const last = [...x.journey].reverse().find(j => j.state === 'done')
    if (!confirm(`Undo "${last.name}" for ${x.name}?${last.key === 'energized' ? ' The site moves back to Handover Done.' : ''}`)) return
    try { await undoStep(x.id); toast(`${last.name} undone`); load() } catch (e) { toast(errMsg(e), 'error') }
  }
  const canUndo = x => isAdmin && (x.energized ? !!x.ticks?.energized : x.ticked > 0)
  const excel = () => exportRows(rows.map(x => ({ ...x, ho: x.ho_date, waiting_for: x.waiting?.name || 'Energized', in_step: x.inStep ?? '', ...Object.fromEntries(x.journey.flatMap(j => [[j.key, j.on || ''], [j.key + '_d', j.took ?? '']])) })),
    [['site_code', 'ID'], ['name', 'Site'], ['city', 'City'], ['site_type', 'Site type'], ['qis', 'QIS'], ['owner', 'Owner'], ['ho', 'Handover date'], ['sinceHo', 'Days since handover'], ['waiting_for', 'Waiting for'], ['in_step', 'Days waiting'], ...steps.flatMap(s => [[s.key, s.name], [s.key + '_d', `${s.name}: days taken`]])], 'sitekhojo-deployment')

  const Title = ({ x }) => (
    <div className="min-w-0">
      {isDeployment ? <p className="truncate font-semibold text-slate-900">{x.name}</p> : <Link to={`/app/deals/${x.id}`} className="block truncate font-semibold text-slate-900 hover:text-brand-700">{x.name}</Link>}
      <p className="flex items-center gap-1.5 text-xs text-slate-500">{x.city} · <SiteTypeChip t={x.site_type || 'Not set'} /> · {fmtNum(x.qis)} QIS
        {x.latitude != null && <a href={`https://www.google.com/maps/search/?api=1&query=${x.latitude},${x.longitude}`} target="_blank" rel="noreferrer" className="inline-flex items-center text-brand-700 hover:underline"><MapPin className="h-3 w-3" />Map</a>}</p>
    </div>
  )
  const Step = ({ x, j }) => {
    if (j.state === 'done') return <div title={j.by ? `Ticked by ${j.by}` : undefined}><p className="inline-flex items-center gap-1 font-semibold text-emerald-700"><Check className="h-3.5 w-3.5" />{dm(j.on)}</p>{j.took !== null && <p className="text-xs text-slate-500">{j.took} {j.took === 1 ? 'day' : 'days'}</p>}</div>
    if (j.state === 'next') return <div>{canTick ? <button className="rounded-md border-2 border-brand-500 bg-white px-2 py-1 text-xs font-bold text-brand-700 hover:bg-brand-50" onClick={() => setTick(x)}>Mark done</button> : <span className="text-xs font-semibold text-sky-700">Waiting</span>}<p className="mt-0.5 text-xs text-slate-500">{x.inStep ?? 0} {x.inStep === 1 ? 'day' : 'days'} so far</p></div>
    return <span className="text-slate-300" title={j.state === 'none' ? 'Not recorded' : undefined}>·</span>
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h1 className="text-xl font-extrabold text-navy-900">Deployment</h1><p className="text-sm text-slate-500">Handed over to energized · {open.length} sites, {qis(open)} QIS in progress</p></div>
        {isAdmin && <button className="btn-secondary" onClick={excel}><Download className="h-4 w-4" />Excel</button>}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input w-full sm:w-56" placeholder="Search site, ID or owner" value={f.q} onChange={e => set({ q: e.target.value })} />
        <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white text-sm font-semibold">
          {[['open', `In progress (${open.length})`], ['energized', `Energized (${live.length})`], ['all', 'All']].map(([k, l]) => <button key={k} aria-pressed={f.status === k} onClick={() => set({ status: k, step: '' })} className={`whitespace-nowrap px-3 py-1.5 ${f.status === k ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
        </div>
        <MultiSelect allLabel="All cities" noun="cities" value={f.city} onChange={city => set({ city })} options={[...new Set(all.map(x => x.city).filter(Boolean))].sort().map(c => ({ value: c, label: c }))} />
        <MultiSelect allLabel="All site types" noun="site types" value={f.siteType} onChange={siteType => set({ siteType })} options={SITE_TYPES.map(t => ({ value: t, label: t }))} />
        {(f.q || f.city.length > 0 || f.siteType.length > 0 || f.step) && <button className="btn-ghost text-sm" onClick={() => setF({ ...START, status: f.status })}>Clear</button>}
      </div>

      {f.status !== 'energized' && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {summary.map(s => (
            <button key={s.key} aria-pressed={f.step === s.key} onClick={() => set({ step: f.step === s.key ? '' : s.key })} className={`card p-3 text-left hover:shadow-md ${f.step === s.key ? 'ring-2 ring-brand-500' : ''}`}>
              <p className="text-xs font-semibold text-slate-500">{s.name}</p>
              <p className="text-xl font-extrabold text-navy-900">{s.waiting.length} <span className="text-xs font-semibold text-slate-500">waiting</span></p>
              <p className="text-xs text-slate-500">{qis(s.waiting)} QIS{s.took !== null ? ` · avg ${s.took} days` : ''}</p>
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 ? <div className="card"><Empty title="No sites match these filters" /></div> : <>
        <div className="card hidden overflow-x-auto md:block">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50"><tr className="text-left text-xs font-semibold text-slate-600"><th className="sticky left-0 z-10 bg-slate-50 px-3 py-2">Site</th><th className="whitespace-nowrap px-2">Handover</th><th className="whitespace-nowrap px-2 text-right">Days since HO</th>{steps.map(s => <th key={s.key} className="whitespace-nowrap px-2">{s.name}</th>)}{isAdmin && <th />}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(x => (
                <tr key={x.id} className="align-top">
                  <td className="sticky left-0 z-10 w-64 max-w-[16rem] bg-white px-3 py-2"><Title x={x} /></td>
                  <td className="whitespace-nowrap px-2 py-2" title={x.ho_date ? fmtDate(x.ho_date) : undefined}>{dm(x.ho_date)}</td>
                  <td className={`px-2 py-2 text-right text-base font-extrabold ${x.energized ? 'text-emerald-700' : x.sinceHo > 60 ? 'text-red-600' : x.sinceHo > 30 ? 'text-amber-700' : 'text-navy-900'}`}>{x.sinceHo ?? '—'}</td>
                  {x.journey.map(j => <td key={j.key} className="whitespace-nowrap px-2 py-2"><Step x={x} j={j} /></td>)}
                  {isAdmin && <td className="px-2 py-2">{canUndo(x) && <button className="btn-ghost p-1 text-slate-400 hover:text-slate-800" title="Undo the last stage" aria-label={`Undo the last stage of ${x.name}`} onClick={() => undo(x)}><Undo2 className="h-4 w-4" /></button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 md:hidden">
          {rows.map(x => (
            <div key={x.id} className="card p-3">
              <div className="flex items-start justify-between gap-3"><Title x={x} /><div className="shrink-0 text-right"><p className={`text-xl font-extrabold ${x.energized ? 'text-emerald-700' : 'text-navy-900'}`}>{x.sinceHo ?? '—'}</p><p className="text-xs text-slate-500">days since HO</p></div></div>
              <ol className="mt-2 divide-y divide-slate-100 border-t border-slate-100 text-sm">{x.journey.filter(j => j.state !== 'none').map(j => <li key={j.key} className="flex items-center justify-between gap-3 py-1.5"><span className={j.state === 'later' ? 'text-slate-400' : 'font-semibold text-slate-800'}>{j.name}</span><span className="text-right"><Step x={x} j={j} /></span></li>)}</ol>
              {canUndo(x) && <button className="btn-ghost mt-1 text-xs" onClick={() => undo(x)}><Undo2 className="h-3.5 w-3.5" />Undo last stage</button>}
            </div>
          ))}
        </div>
      </>}
      <p className="mt-3 text-xs text-slate-500">Days under a stage = time since the stage before it. Sites energized directly in the pipeline show no dates for the stages in between.</p>
      {tick && <JourneyTick site={tick} onClose={() => setTick(null)} onDone={load} />}
    </div>
  )
}
