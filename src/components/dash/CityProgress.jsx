// City progress for the months picked, in the layout of the weekly CEO email, with Franchise / Private / SPP ticks:
// target, then what reached each stage in the period (from the stage history), handovers against target, and energised.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import { fetchAll, supabase } from '../../lib/supabase'
import { isBulkImport } from '../../lib/deals'
import { fmtNum } from '../../lib/format'
import { addMonths, isoDay, lastDay, monthName, monthsLabel } from '../../lib/months'
import { countSites, sumQis } from '../../lib/summary'
import { useSessionState } from '../../lib/session'
import { errMsg } from '../../lib/supabase'
import { saveHoTargets } from '../../lib/hoTargets'
import { useToast } from '../ui'
import { DashCtx, Num, Switch, useDash, useTypeTicks } from './bits'

const CITIES = ['Delhi', 'Gurugram', 'Noida', 'Mumbai', 'Pune', 'Bengaluru', 'Hyderabad', 'Chennai']
const PA = ['Franchise', 'Private']
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return isoDay(t) }
const once = recs => { const seen = new Set(); return recs.filter(r => !seen.has(r.site) && seen.add(r.site)) }
const dm = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Stage moves of every site, oldest first. Loaded again whenever the sites are. */
function useMoves(deals) {
  const [state, set] = useState({ rows: null, error: false })
  useEffect(() => {
    let live = true
    fetchAll(() => supabase.from('site_stage_history').select('id,site_id,from_stage_id,to_stage_id,changed_at').order('id'))
      .then(rows => live && set({ rows, error: false })).catch(() => live && set(x => ({ rows: x.rows, error: true })))
    return () => { live = false }
  }, [deals])
  return state
}

/**
 * Everything counted, as records with the day it happened. `total` columns add up the stage columns beside them,
 * so a site that moved through two stages in the period is in both, as in the weekly email.
 */
function useEvents(s, moves) {
  return useMemo(() => {
    const byId = Object.fromEntries(s.rowRecs.map(r => [r.deal.id, r]))
    const steps = {}
    for (const h of moves || []) {
      const r = byId[h.site_id]
      if (!r || (isBulkImport(r.deal) && !h.from_stage_id)) continue // a bulk upload is not a move
      ;(steps[s.stageKey[h.to_stage_id]] ||= []).push({ ...r, day: isoDay(new Date(h.changed_at)) })
    }
    const at = keys => keys.flatMap(k => steps[k] || [])
    return {
      added: s.inflow.filter(r => r.deal.stage_category !== 'dropped'),
      feas: at(['deployment_feasibility']), loi: at(['loi_signed', 'agreement_signed']), pesoApplied: at(['peso_applied']), pesoApproved: at(['peso_approved']),
      ho: s.ho.done, en: s.en.done,
    }
  }, [s, moves])
}

/** Feasibility and LOI / Agreement are Franchise and Private stages, PESO is SPP only: a column shows when its type is ticked. */
const colsFor = (pa, spp) => {
  const mid = [
    { k: 'added', h: pa ? 'Under disn' : 'Survey done', ev: 'added' },
    ...(pa ? [{ k: 'feas', h: 'Under feasibility', ev: 'feas' }, { k: 'loi', h: 'LOI / Agreement', ev: 'loi' }] : []),
    ...(spp ? [{ k: 'applied', h: 'PESO applied', ev: 'pesoApplied' }, { k: 'approved', h: 'PESO approved', ev: 'pesoApproved' }] : []),
    { k: 'ho', h: 'HO’d to Deployment', ev: 'ho', vsTarget: true },
  ]
  return [{ k: 'total', h: 'Scouted', of: mid.map(c => c.k) }, ...mid, { k: 'en', h: 'Energised', ev: 'en' }]
}

/** Handover against target: green met, yellow half, orange started, red nil. */
const heat = (done, target) => (!target ? '' : done >= target ? 'bg-emerald-300 text-emerald-950' : done >= target / 2 ? 'bg-amber-200 text-amber-900' : done > 0 ? 'bg-orange-300 text-orange-950' : 'bg-red-400 text-white')
const B = 'border border-slate-300'
const HEAD = `${B} bg-sky-100/70 px-1.5 py-1 text-center text-[11px] font-semibold leading-tight text-navy-900`

/** Colour of a reference figure: green = this month is ahead of it, red = behind. */
const tone = d => (d > 0 ? 'text-emerald-700' : d < 0 ? 'text-red-600' : 'text-slate-500')

const TEAM = { pa: 'Franchise + Private', spp: 'SPP' }

/**
 * A city's target: a typed-in number. Admins click it to change it, one box per team in view.
 * Enter or clicking away saves, Escape cancels.
 */
function TargetCell({ city, value, edit }) {
  const toast = useToast()
  const [draft, setDraft] = useState(null) // { pa: '30', spp: '73' } while editing
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  const shown = value ? fmtNum(value) : ''
  if (!edit) return shown
  const stop = () => setDraft(null)
  const save = async () => {
    if (!draft || busy) return
    const edits = edit.teams.filter(t => draft[t].trim() !== String(edit.of(t, city) || '')).map(t => ({ team: t, city, qis: Number(draft[t].trim() || 0) }))
    if (edits.some(e => !Number.isInteger(e.qis) || e.qis < 0 || e.qis > 9999)) return toast('Type a whole number of QIS', 'error')
    if (!edits.length) return stop()
    setBusy(true)
    try { await saveHoTargets(edit.month, edits); await edit.onSaved(); toast(`${city} target saved`); stop() } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(false) }
  }
  if (!draft) return (
    <button type="button" title={`Click to change the ${city} target`} aria-label={`Change the ${city} target${shown ? `, now ${shown}` : ''}`} onClick={() => setDraft(Object.fromEntries(edit.teams.map(t => [t, String(edit.of(t, city) || '')])))}
      className="group flex h-5 w-full items-center justify-center gap-1 rounded hover:bg-amber-200/70">{shown || <span className="font-normal text-slate-400">–</span>}<Pencil className="h-2.5 w-2.5 text-slate-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 print:hidden" /></button>
  )
  return (
    <span ref={box} className="flex flex-col items-center gap-0.5 py-0.5" onBlur={e => { if (!box.current?.contains(e.relatedTarget)) save() }}>
      {edit.teams.map((t, i) => (
        <label key={t} className="flex items-center gap-1 text-[10px] font-semibold text-slate-600">{edit.teams.length > 1 && <span className="w-6 text-right" title={TEAM[t]}>{t === 'pa' ? 'F+P' : 'SPP'}</span>}
          <input autoFocus={!i} inputMode="numeric" disabled={busy} aria-label={`${city} target, ${TEAM[t]}, QIS`} value={draft[t]} onFocus={e => e.target.select()} onChange={e => setDraft({ ...draft, [t]: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') stop() }} className="w-11 rounded border border-amber-500 bg-white px-1 py-0 text-center text-xs font-semibold leading-5 text-navy-900 outline-none focus:ring-2 focus:ring-amber-300" /></label>
      ))}
    </span>
  )
}

function Table({ edit, cols, types, ev, evAll, before, nowLabel, refLabel, refNote, targets, period, unit, targetLabel }) {
  const val = recs => (unit === 'sites' ? countSites(recs) : sumQis(recs))
  const cell = (c, inPlace, [from, to], src = ev) => once(src[c.ev].filter(r => types.includes(r.type) && inPlace(r) && r.day >= from && r.day <= to))
  /** { colKey: { n, recs } } for one row */
  const line = (inPlace, range, src) => {
    const x = {}
    for (const c of cols) if (c.ev) { const recs = cell(c, inPlace, range, src); x[c.k] = { recs, n: val(recs), qis: sumQis(recs) } }
    for (const c of cols) if (c.of) x[c.k] = { recs: once(c.of.flatMap(k => x[k].recs)), n: c.of.reduce((a, k) => a + x[k].n, 0) }
    return x
  }
  const other = r => !CITIES.includes(r.city)
  const rows = [...CITIES.map(c => [c, r => r.city === c, targets?.[c] || 0]), ['Others', other, targets ? Object.entries(targets).reduce((a, [c, n]) => a + (CITIES.includes(c) ? 0 : n), 0) : 0]]
    .map(([name, test, target]) => ({ name, target, x: line(test, period), was: before && line(test, before, evAll) })).filter(r => r.target || (edit && r.name !== 'Others' && edit.shown(r.name)) || cols.some(c => r.x[c.k].recs.length))
  const total = { target: rows.reduce((a, r) => a + r.target, 0), x: line(() => true, period), was: before && line(() => true, before, evAll) }
  const max = Object.fromEntries(cols.map(c => [c.k, Math.max(1, ...rows.map(r => r.x[c.k].n))]))
  const span = before ? 2 : 1
  const headCell = c => <th key={c.k} colSpan={span} title={c.of ? 'The stage columns added up. A site that moved through two stages is counted in both; the list shows it once.' : undefined} className={`${HEAD} ${c.of ? '!bg-emerald-100' : ''}`}>{c.h}</th>
  const SUB = `${B} px-0.5 py-0.5 text-center text-[10px] font-semibold leading-tight`
  /** The reference column: its own cell beside this month's. Opens its own sites. */
  const was = (c, r, who, bold = '') => {
    const w = r.was[c.k], n = r.x[c.k].n
    return <td className={`${B} bg-slate-50 px-1 text-center ${bold} ${tone(n - w.n)}`}>{w.n ? <Total n={w.n} recs={w.recs} title={`City progress · ${c.h} · ${who} · ${dm(before[0])} – ${dm(before[1])}`} /> : n ? '0' : null}</td>
  }
  const number = (c, r, who) => {
    const { n, recs } = r.x[c.k]
    // A total can differ from the QIS of its list (sites in two stages), so it prints its own number and opens the list
    return c.of ? !n && r.was?.[c.k].n ? '0' : <Total n={n} recs={recs} title={`City progress · all stages, each site once · ${who}`} /> : <Num recs={recs} title={`City progress · ${c.h} · ${who}`} zero={c.vsTarget && r.target ? <span className="text-white">0</span> : r.was?.[c.k].n ? <span className="text-slate-700">0</span> : ''} />
  }
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-xs tabular-nums">
        <thead>
          <tr>
            <th rowSpan={span} className={`${HEAD} !px-2 !text-left`}>City</th><th rowSpan={span} className={HEAD}>{targetLabel}<br />#QIS</th>
            {cols.map(headCell)}
          </tr>
          {before && <tr>{cols.map(c => <Fragment key={c.k}><th className={`${SUB} bg-white text-navy-900`}>{nowLabel}</th><th className={`${SUB} bg-slate-100 text-slate-600`} title={refNote}>{refLabel}</th></Fragment>)}</tr>}
        </thead>
        <tbody>
          <tr className="border-b-2 border-slate-500 bg-slate-100 font-bold">
            <td className={`${B} px-2 py-1 text-left`}>Total</td>
            <td className={`${B} bg-amber-100 px-1 text-center`}>{total.target ? fmtNum(total.target) : '–'}</td>
            {cols.map(c => (
              <Fragment key={c.k}><td className={`${B} px-1 text-center leading-tight ${c.vsTarget ? heat(total.x[c.k].qis, total.target) : c.of ? 'bg-emerald-200' : ''}`}>
                {number(c, total, 'all cities')}
              </td>{before && was(c, total, 'all cities')}</Fragment>
            ))}
          </tr>
          {rows.map(r => (
            <tr key={r.name}>
              <td className={`${B} whitespace-nowrap px-2 py-0.5 text-left font-semibold text-slate-800`}>{r.name}</td>
              <td className={`${B} bg-amber-50 px-1 text-center font-semibold`}><TargetCell city={r.name} value={r.target} edit={r.name === 'Others' ? null : edit} /></td>
              {cols.map(c => {
                const { n, qis } = r.x[c.k], bar = !c.of && !c.vsTarget && n > 0
                return <Fragment key={c.k}><td className={`${B} px-1 text-center ${c.of ? 'bg-emerald-100 font-semibold' : c.vsTarget ? `font-semibold ${heat(qis, r.target)}` : ''}`}
                  style={bar ? { background: `linear-gradient(90deg, #7ba7dc, #dbe8f7) no-repeat 0 / ${Math.max(6, Math.round((100 * n) / max[c.k]))}% 100%` } : undefined}>{number(c, r, r.name)}</td>{before && was(c, r, r.name)}</Fragment>
              })}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={span * cols.length + 2} className={`${B} py-6 text-center text-slate-400`}>Nothing in this period.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

function Total({ n, recs, title, className = '' }) {
  const { open } = useDash()
  return n ? <button type="button" title="Click to see the sites" className={`decoration-dotted underline-offset-4 hover:underline ${className}`} onClick={() => open(title, recs)}>{fmtNum(n)}</button> : null
}

/** One table for the site types ticked, with its own QIS / Sites switch. */
export default function CityProgress({ s, deals, canEdit = false, onTargets }) {
  const ctx = useDash()
  const [, ticks, types] = useTypeTicks(s, 'progress')
  const [unit, setUnit] = useSessionState('dash:progress:unit', 'qis')
  const { rows: moves, error } = useMoves(deals)
  const ev = useEvents(s, moves)
  const from = s.months[0] + '-01', end = lastDay(s.months[s.months.length - 1])
  const single = s.months.length === 1, current = single && s.months[0] === s.cur
  const to = end > s.today ? s.today : end
  // Reference figures: this table a week ago, or the whole of the month before
  const [ref, setRef] = useSessionState('dash:progress:ref', 'month')
  const weekAgo = addDays(s.today, -7), prev = addMonths(s.months[0], -1)
  const refs = {
    ...(current && weekAgo >= from ? { week: [from, weekAgo] } : {}),
    ...(single && from <= s.today ? { month: [prev + '-01', lastDay(prev)] } : {}),
  }
  const before = refs[ref] || null
  // Column names in words, for someone seeing the table for the first time
  const nowLabel = current ? 'This month' : monthName(s.months[0], { month: 'short' })
  const refLabel = ref === 'week' ? 'Last week' : current ? 'Last month' : monthName(prev, { month: 'short' })
  const refNote = !before ? '' : ref === 'week' ? `Last week = this month up to ${dm(before[1])}` : `${refLabel} = full ${monthName(prev, { month: 'long' })}`
  // Months picked with a gap between them only count the months picked
  const inMonths = useMemo(() => Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v.filter(r => s.months.includes(r.day.slice(0, 7)))])), [ev, s.months])
  // Property acquisition has one target for Franchise and Private together, so with only one of them ticked there is none to show
  const pa = PA.filter(x => types.includes(x)), spp = types.includes('SPP')
  const parts = [pa.length && s.hoCity.pa, spp && s.hoCity.spp].filter(Boolean)
  const targets = pa.length === 1 || !parts.length ? null : parts.flatMap(Object.entries).reduce((o, [c, n]) => ({ ...o, [c]: (o[c] || 0) + n }), {})
  // Targets are typed in, month by month. Several months, or only one of Franchise and Private, have no single number to type.
  const teams = [pa.length === 2 && 'pa', spp && 'spp'].filter(Boolean)
  const edit = canEdit && single && !s.till && pa.length !== 1 && teams.length ? { month: s.months[0], teams, of: (t, c) => s.hoCity[t]?.[c], shown: s.shownCity, onSaved: onTargets } : null
  const targetLabel = single ? `${monthName(s.months[0], { month: 'short' }).replace(/ .*/, '')} target` : 'Target'
  const contiguous = s.months.every((m, i) => !i || m === addMonths(s.months[i - 1], 1))
  return (
    <DashCtx.Provider value={{ ...ctx, unit }}>
      <section className="card max-w-4xl overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-3 py-2">
          <h2 className="text-sm font-bold text-navy-900">City progress</h2>
          <span className="text-xs text-slate-500">{from > s.today ? monthsLabel(s.months) : contiguous ? `${current ? 'MTD · ' : ''}${dm(from)} – ${dm(to)}` : monthsLabel(s.months)}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2 print:hidden">{ticks}{Object.keys(refs).length > 0 && <Switch value={before ? ref : 'off'} onChange={setRef} options={[...(refs.week ? [['week', 'Last week']] : []), ...(refs.month ? [['month', 'Last month']] : []), ['off', 'Off']]} />}<Switch value={unit} onChange={setUnit} options={[['qis', 'QIS'], ['sites', 'Sites']]} /></div>
        </div>
        {error && <p className="bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">The stage history could not be loaded, so stage numbers may be missing. Refresh the page.</p>}
        {!moves && !error ? <p className="py-10 text-center text-sm text-slate-400">Loading…</p> : (
          <div className="p-2"><Table edit={edit} cols={colsFor(pa.length > 0, spp)} types={types} ev={inMonths} evAll={ev} before={before} nowLabel={nowLabel} refLabel={refLabel} refNote={refNote} targets={targets} period={[from, to]} unit={unit} targetLabel={targetLabel} /></div>
        )}
      </section>
    </DashCtx.Provider>
  )
}
