// City progress for the months picked, one table per team, in the layout of the weekly CEO email:
// target, then what reached each stage in the period (from the stage history), handovers against target, and energised.
import { useEffect, useMemo, useState } from 'react'
import { fetchAll, supabase } from '../../lib/supabase'
import { isBulkImport } from '../../lib/deals'
import { fmtNum } from '../../lib/format'
import { addMonths, isoDay, lastDay, monthName, monthsLabel } from '../../lib/months'
import { countSites, sumQis } from '../../lib/summary'
import { sppTypeOf } from '../../lib/spp'
import { useSessionState } from '../../lib/session'
import { DashCtx, Num, Switch, useDash } from './bits'

const CITIES = ['Delhi', 'Gurugram', 'Noida', 'Mumbai', 'Pune', 'Bengaluru', 'Hyderabad', 'Chennai']
const PA = ['Franchise', 'Private']
const isIocl = r => sppTypeOf(r.deal) === 'IOCL' // same rule as the SPP list, hand-picked types included
const once = recs => { const seen = new Set(); return recs.filter(r => !seen.has(r.site) && seen.add(r.site)) }
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return isoDay(t) }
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

const PA_COLS = [
  { k: 'total', h: 'Scouted', of: ['disn', 'feas', 'loi', 'ho'] },
  { k: 'disn', h: 'Under disn', ev: 'added' }, { k: 'feas', h: 'Under feasibility', ev: 'feas' }, { k: 'loi', h: 'LOI / Agreement', ev: 'loi' },
  { k: 'ho', h: 'Handover', ev: 'ho', vsTarget: true },
  { k: 'en', h: 'Energised', ev: 'en', end: true },
]
const nonIocl = r => !isIocl(r)
const SPP_COLS = [
  { k: 'iTotal', g: 'IOCL', h: 'Total', of: ['iNew', 'iApplied', 'iApproved', 'iHo'] },
  { k: 'iNew', g: 'IOCL', h: 'Survey done', ev: 'added', test: isIocl }, { k: 'iApplied', g: 'IOCL', h: 'PESO applied', ev: 'pesoApplied' }, { k: 'iApproved', g: 'IOCL', h: 'PESO approved', ev: 'pesoApproved' }, { k: 'iHo', g: 'IOCL', h: 'Hand\u00adover', ev: 'ho', test: isIocl },
  { k: 'nTotal', g: 'Non-IOCL', h: 'Total', of: ['nNew', 'nHo'] },
  { k: 'nNew', g: 'Non-IOCL', h: 'Survey done', ev: 'added', test: nonIocl }, { k: 'nHo', g: 'Non-IOCL', h: 'Hand\u00adover', ev: 'ho', test: nonIocl },
  { k: 'ho', g: 'All SPP', h: 'Hand\u00adover', ev: 'ho', vsTarget: true }, { k: 'en', g: 'All SPP', h: 'Energ\u00adised', ev: 'en' },
]

/** Handover against target: green met, yellow half, orange started, red nil. */
const heat = (done, target) => (!target ? '' : done >= target ? 'bg-emerald-300 text-emerald-950' : done >= target / 2 ? 'bg-amber-200 text-amber-900' : done > 0 ? 'bg-orange-300 text-orange-950' : 'bg-red-400 text-white')
const B = 'border border-slate-300'
const HEAD = `${B} bg-sky-100/70 px-0.5 py-1.5 text-center text-[10.5px] font-semibold leading-tight text-navy-900`

function TeamTable({ title, cols, types, ev, targets, period, week, unit, targetLabel }) {
  const val = recs => (unit === 'sites' ? countSites(recs) : sumQis(recs))
  const cell = (c, inPlace, [from, to]) => once(ev[c.ev].filter(r => types.includes(r.type) && inPlace(r) && (!c.test || c.test(r)) && r.day >= from && r.day <= to))
  /** { colKey: { n, recs } } for one row */
  const line = (inPlace, range) => {
    const x = {}
    for (const c of cols) if (c.ev) { const recs = cell(c, inPlace, range); x[c.k] = { recs, n: val(recs), qis: sumQis(recs) } }
    for (const c of cols) if (c.of) x[c.k] = { recs: once(c.of.flatMap(k => x[k].recs)), n: c.of.reduce((a, k) => a + x[k].n, 0) }
    return x
  }
  const other = r => !CITIES.includes(r.city)
  const rows = [...CITIES.map(c => [c, r => r.city === c, targets?.[c] || 0]), ['Other cities', other, targets ? Object.entries(targets).reduce((a, [c, n]) => a + (CITIES.includes(c) ? 0 : n), 0) : 0]]
    .map(([name, test, target]) => ({ name, target, x: line(test, period) })).filter(r => r.target || cols.some(c => r.x[c.k].recs.length))
  const total = { target: rows.reduce((a, r) => a + r.target, 0), x: line(() => true, period), up: week && line(() => true, week) }
  const max = Object.fromEntries(cols.map(c => [c.k, Math.max(1, ...rows.map(r => r.x[c.k].n))]))
  const grouped = cols.some(c => c.g)
  const groups = cols.reduce((a, c) => { const l = a[a.length - 1]; if (l && l.g === c.g) l.n++; else a.push({ g: c.g, n: 1 }); return a }, [])
  const GROUP = { IOCL: 'bg-teal-700', 'Non-IOCL': 'bg-rose-800', 'All SPP': 'bg-navy-900' }
  const headCell = c => <th key={c.k} rowSpan={c.end ? 2 : 1} title={c.of ? 'The stage columns added up. A site that moved through two stages is counted in both; the list shows it once.' : undefined} className={`${HEAD} ${c.of ? '!bg-emerald-100' : ''}`}>{c.h}</th>
  const number = (c, r, who) => {
    const { n, recs } = r.x[c.k]
    // A total can differ from the QIS of its list (sites in two stages), so it prints its own number and opens the list
    return c.of ? <Total n={n} recs={recs} title={`${title} · ${c.g ? c.g + ' ' : ''}all stages, each site once · ${who}`} /> : <Num recs={recs} title={`${title} · ${c.g ? c.g + ' ' : ''}${c.h.replace('\u00ad', '')} · ${who}`} zero={c.vsTarget && r.target ? <span className="text-white">0</span> : ''} />
  }
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px] tabular-nums">
        <thead>
          <tr><th colSpan={cols.length + 2} className="border border-slate-900 bg-slate-900 px-3 py-1.5 text-left text-sm font-bold text-white">{title} <span className="font-semibold text-slate-300">(#{unit === 'sites' ? 'sites' : 'QIS'})</span></th></tr>
          <tr>
            <th rowSpan={2} className={`${HEAD} !px-2 text-left`}>City</th><th rowSpan={2} className={HEAD}>{targetLabel}<br />#QIS</th>
            {grouped ? groups.map(g => <th key={g.g} colSpan={g.n} className={`${B} ${GROUP[g.g]} px-1 py-1 text-center text-[11px] font-bold text-white`}>{g.g}</th>)
              : <><th colSpan={cols.filter(c => !c.end).length} className={HEAD}>Scouted → Handover</th>{cols.filter(c => c.end).map(headCell)}</>}
          </tr>
          <tr>{cols.filter(c => !c.end).map(headCell)}</tr>
        </thead>
        <tbody>
          <tr className="border-b-2 border-slate-500 bg-slate-100 font-bold">
            <td className={`${B} px-2 py-2 text-left`}>Total</td>
            <td className={`${B} bg-amber-100 px-1 text-center`}>{total.target ? fmtNum(total.target) : '–'}</td>
            {cols.map(c => (
              <td key={c.k} className={`${B} px-1 text-center leading-tight ${c.vsTarget ? heat(total.x[c.k].qis, total.target) : c.of ? 'bg-emerald-200' : ''}`}>
                {number(c, total, 'all cities')}
                {total.up?.[c.k].n > 0 && c.k !== 'en' && <span className={`block whitespace-nowrap text-[11px] font-semibold ${c.vsTarget ? '' : 'text-emerald-700'}`} title={`Last week, ${dm(week[0])} – ${dm(week[1])}`}>▲ {fmtNum(total.up[c.k].n)}</span>}
              </td>
            ))}
          </tr>
          {rows.map(r => (
            <tr key={r.name}>
              <td className={`${B} whitespace-nowrap px-1.5 py-1.5 text-left font-semibold text-slate-800`}>{r.name}</td>
              <td className={`${B} bg-amber-50 px-1 text-center font-semibold`}>{r.target ? fmtNum(r.target) : ''}</td>
              {cols.map(c => {
                const { n, qis } = r.x[c.k], bar = !c.of && !c.vsTarget && n > 0
                return <td key={c.k} className={`${B} px-1 text-center ${c.of ? 'bg-emerald-100 font-semibold' : c.vsTarget ? `font-semibold ${heat(qis, r.target)}` : ''}`}
                  style={bar ? { background: `linear-gradient(90deg, #7ba7dc, #dbe8f7) no-repeat 0 / ${Math.max(6, Math.round((100 * n) / max[c.k]))}% 100%` } : undefined}>{number(c, r, r.name)}</td>
              })}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={cols.length + 2} className={`${B} py-6 text-center text-slate-400`}>Nothing in this period.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

function Total({ n, recs, title }) {
  const { open } = useDash()
  return n ? <button type="button" title="Click to see the sites" className="decoration-dotted underline-offset-4 hover:underline" onClick={() => open(title, recs)}>{fmtNum(n)}</button> : null
}

/** Property acquisition and SPP side by side, with their own QIS / Sites switch. */
export default function CityProgress({ s, deals }) {
  const ctx = useDash()
  const [unit, setUnit] = useSessionState('dash:progress:unit', 'qis')
  const { rows: moves, error } = useMoves(deals)
  const ev = useEvents(s, moves)
  const from = s.months[0] + '-01', end = lastDay(s.months[s.months.length - 1])
  const single = s.months.length === 1, current = single && s.months[0] === s.cur
  const to = end > s.today ? s.today : end
  // Months picked with a gap between them only count the months picked
  const inMonths = useMemo(() => Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v.filter(r => s.months.includes(r.day.slice(0, 7)))])), [ev, s.months])
  // ▲ = the last full Monday–Sunday week, the part inside this month
  const monday = addDays(s.today, -((new Date(s.today + 'T12:00:00').getDay() + 6) % 7))
  const wk = [addDays(monday, -7), addDays(monday, -1)]
  const week = current && wk[1] >= from ? [wk[0] < from ? from : wk[0], wk[1]] : null
  const t = s.hoCity
  const pa = PA.filter(x => s.siteTypes.includes(x)), spp = s.siteTypes.includes('SPP')
  const targetLabel = single ? `${monthName(s.months[0], { month: 'long' })} target` : 'Target'
  const common = { ev: inMonths, period: [from, to], week, unit, targetLabel }
  const contiguous = s.months.every((m, i) => !i || m === addMonths(s.months[i - 1], 1))
  return (
    <DashCtx.Provider value={{ ...ctx, unit }}>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-2.5">
          <h2 className="font-bold text-navy-900">City progress</h2>
          <span className="text-xs text-slate-500">{from > s.today ? monthsLabel(s.months) : contiguous ? `${current ? 'MTD · ' : ''}${dm(from)} – ${dm(to)}` : monthsLabel(s.months)}{week && <> · <b className="text-emerald-700">▲</b> last week, {dm(week[0])} – {dm(week[1])}</>}</span>
          <div className="ml-auto print:hidden"><Switch value={unit} onChange={setUnit} options={[['qis', 'QIS level'], ['sites', 'Site level']]} /></div>
        </div>
        {error && <p className="bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">The stage history could not be loaded, so stage numbers may be missing. Refresh the page.</p>}
        {!moves && !error ? <p className="py-10 text-center text-sm text-slate-400">Loading…</p> : (
          <div className={`grid items-start gap-3 p-2 ${pa.length && spp ? 'min-[1400px]:grid-cols-[4fr_5fr]' : ''}`}>
            {pa.length > 0 && <TeamTable {...common} title="Property acquisition" cols={PA_COLS} types={pa} targets={t.pa} />}
            {spp && <TeamTable {...common} title="Strategic partnerships (SPP)" cols={SPP_COLS} types={['SPP']} targets={t.spp} />}
          </div>
        )}
      </section>
    </DashCtx.Provider>
  )
}
