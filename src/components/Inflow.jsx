import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useDeals, isBulkImport, isTrackerSite } from '../lib/deals'
import { useConfig, REGIONS } from '../lib/config'
import { useAuth } from '../lib/auth'
import { supabase, fetchAll } from '../lib/supabase'
import { istDay } from '../lib/visits'
import { fmtNum, SITE_TYPES } from '../lib/format'
import { exportRows } from '../lib/excel'
import { PageLoader, StageBadge } from './ui'
import { useSessionState } from '../lib/session'
import MultiSelect from './MultiSelect'
import { BUCKETS, bucketOf } from './LeadStatus'

const qisOf = d => Number(d.extra?.qis_count) || 0
const ymOf = d => istDay(d.created_at).slice(0, 7)
const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7) }
const ymLabel = (ym, short) => new Date(ym + '-01T12:00:00Z').toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: short ? '2-digit' : 'numeric' })
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0)
const SHORT = { feas: 'Feasibility', loi: 'LOI / Agr.', ho: 'Handover+' }
const Bar = ({ n, of }) => <div className="flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-navy-900/70" style={{ width: `${of ? (100 * n) / of : 0}%` }} /></div><span className="w-9 text-right text-[11px] text-slate-500">{of ? Math.round((100 * n) / of) : 0}%</span></div>
const GROUPS = [['owner', 'Person'], ['city', 'City'], ['site_type', 'Site type']]
const isDrop = d => d.stage_category === 'dropped'

/**
 * Monthly inflow: leads and deals created in a month, where they sit today, and whether they came in
 * through Log visit or were added directly. Same base as the Dashboard "Created" chart:
 * manual adds only (imports and tracker copies left out). Dropped sites are shown but never added to totals.
 */
export default function Inflow() {
  const { deals, loading } = useDeals()
  const { team = [] } = useConfig()
  const { isAdmin } = useAuth()
  const [ym, setYm] = useSessionState('inflow:month', istDay().slice(0, 7))
  const [types, setTypes] = useSessionState('inflow:types', ['Franchise', 'Private'])
  const [regions, setRegions] = useSessionState('inflow:regions', [])
  const [kind, setKind] = useSessionState('inflow:kind', '')
  const [group, setGroup] = useSessionState('inflow:group', 'owner')
  const [list, setList] = useState(null) // { title, rows }
  const [viaLog, setViaLog] = useState(null)
  const [wk, setWk] = useState('') // '' = whole month, else 0..3
  useEffect(() => { setWk('') }, [ym])
  useEffect(() => { setList(null) }, [ym, wk, types, regions, kind])
  const listRef = useRef(null)
  useEffect(() => { if (list) listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [list])

  useEffect(() => {
    fetchAll(() => supabase.from('site_visits').select('site_id').eq('lead_created', true).not('site_id', 'is', null))
      .then(vs => setViaLog(new Set(vs.map(v => v.site_id)))).catch(() => setViaLog(new Set()))
  }, [])

  const base = useMemo(() => {
    if (!deals) return []
    return deals.filter(d => !isBulkImport(d) && !isTrackerSite(d)
      && (!types.length || types.includes(d.site_type))
      && (!regions.length || regions.includes(d.region))
      && (!kind || (kind === 'lead' ? d.record_type === 'lead' : d.record_type !== 'lead')))
  }, [deals, types, regions, kind])

  const m = useMemo(() => {
    if (!viaLog) return null
    const src = d => (viaLog.has(d.id) ? 'log' : 'direct')
    const monthAll = base.filter(d => ymOf(d) === ym)
    // Weeks as on the Dashboard: 1–7, 8–14, 15–21, 22–month end
    const last = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()
    const mon = ymLabel(ym).split(' ')[0].slice(0, 3)
    const weeks = [[1, 7], [8, 14], [15, 21], [22, last]].map(([a, b], i) => {
      const rows = monthAll.filter(d => { const dd = +istDay(d.created_at).slice(8, 10); return dd >= a && dd <= b })
      const act = rows.filter(d => !isDrop(d))
      return { i, label: `W${i + 1} ${mon}`, range: `${a}–${b} ${mon}`, rows, act, leads: act.filter(d => d.record_type === 'lead'), deals: act.filter(d => d.record_type !== 'lead'), log: act.filter(d => src(d) === 'log'), drop: rows.filter(isDrop) }
    })
    const month = wk === '' ? monthAll : weeks[wk].rows
    const act = month.filter(d => !isDrop(d))
    const drop = month.filter(isDrop)
    const sum = xs => xs.reduce((a, d) => a + qisOf(d), 0)
    const leads = act.filter(d => d.record_type === 'lead'), dls = act.filter(d => d.record_type !== 'lead')
    const log = act.filter(d => src(d) === 'log'), direct = act.filter(d => src(d) === 'direct')

    // Stage table: every stage the month's sites sit in today, in pipeline order; Dropped kept apart
    const stageMap = {}
    act.forEach(d => { (stageMap[d.stage_id] ||= { id: d.stage_id, name: d.stage_name, color: d.stage_color, order: Number(d.stage_order) || 0, cat: d.stage_category, rows: [] }).rows.push(d) })
    const catRank = { active: 0, approved: 1, live: 2, hold: 3 }
    const stages = Object.values(stageMap).sort((a, b) => (catRank[a.cat] ?? 1) - (catRank[b.cat] ?? 1) || a.order - b.order || a.name.localeCompare(b.name))

    // Breakdown by person / city / site type
    const keyOf = d => d[group] || '—'
    const keys = [...new Set(month.map(keyOf))]
    const regionByName = Object.fromEntries(team.map(t => [t.name, t.region]))
    const breakdown = keys.map(k => {
      const all = month.filter(d => keyOf(d) === k), a = all.filter(d => !isDrop(d))
      const by = Object.fromEntries(BUCKETS.map(([b]) => [b, a.filter(d => bucketOf(d) === b)]))
      const moved = a.filter(d => ['feas', 'loi', 'ho'].includes(bucketOf(d)))
      return { key: k, sub: group === 'owner' ? regionByName[k] : '', all, act: a, leads: a.filter(d => d.record_type === 'lead'), deals: a.filter(d => d.record_type !== 'lead'),
        log: a.filter(d => src(d) === 'log'), direct: a.filter(d => src(d) === 'direct'), by, moved, drop: all.filter(isDrop), qis: sum(a) }
    }).sort((x, y) => y.act.length - x.act.length || y.drop.length - x.drop.length || String(x.key).localeCompare(String(y.key)))

    // Six-month trend ending at the selected month
    const trend = [-5, -4, -3, -2, -1, 0].map(i => ymAdd(ym, i)).map(k => {
      const all = base.filter(d => ymOf(d) === k), a = all.filter(d => !isDrop(d))
      return { ym: k, all, leads: a.filter(d => d.record_type === 'lead'), deals: a.filter(d => d.record_type !== 'lead'), log: a.filter(d => src(d) === 'log'),
        moved: a.filter(d => ['feas', 'loi', 'ho'].includes(bucketOf(d))), drop: all.filter(isDrop), qis: sum(a), act: a }
    })
    return { src, month, monthAll, weeks, act, drop, leads, dls, log, direct, stages, breakdown, trend, sum }
  }, [base, ym, viaLog, group, team, wk])

  if (loading || !m) return <PageLoader />
  const show = (title, rows) => setList(list?.title === title ? null : { title, rows })
  const N = ({ title, rows, cls = 'text-slate-700', q }) => rows.length
    ? <><button onClick={() => show(title, rows)} className={`-mx-1 cursor-pointer rounded px-1 font-semibold hover:bg-slate-100 hover:underline ${cls}`}>{rows.length}</button>{q && m.sum(rows) > 0 && <p className="text-[10px] leading-tight text-slate-400">{fmtNum(m.sum(rows))} QIS</p>}</>
    : <span className="text-slate-300">—</span>
  const mLabel = wk === '' ? ymLabel(ym) : `${m.weeks[wk].label} (${m.weeks[wk].range})`
  const exportXlsx = () => exportRows(m.month.map(d => ({ ...d, source: m.src(d) === 'log' ? 'Log visit' : 'Direct', created: istDay(d.created_at), qis: qisOf(d), kind: d.record_type === 'lead' ? 'Lead' : 'Deal' })),
    [['site_code', 'Code'], ['name', 'Site'], ['city', 'City'], ['owner', 'Owner'], ['site_type', 'Type'], ['kind', 'Lead / deal'], ['created', 'Created'], ['source', 'Created via'], ['stage_name', 'Current stage'], ['days_in_stage', 'Days in stage'], ['qis', 'QIS'], ['drop_reason', 'Drop reason']],
    `sitekhojo-inflow-${ym}${wk === '' ? '' : `-w${wk + 1}`}`)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-slate-300 bg-white">
          <button className="px-2 py-1.5 text-slate-500 hover:text-slate-900" onClick={() => setYm(ymAdd(ym, -1))} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-[8.5rem] px-1 text-center text-sm font-semibold">{mLabel}</span>
          <button className="px-2 py-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30" disabled={ym >= istDay().slice(0, 7)} onClick={() => setYm(ymAdd(ym, 1))} aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm font-semibold">
          {[['', 'Leads + deals'], ['lead', 'Leads'], ['deal', 'Deals']].map(([k, l]) => <button key={k} onClick={() => setKind(k)} className={`px-3 py-1.5 ${kind === k ? 'bg-navy-900 text-white' : 'bg-white text-slate-600'}`}>{l}</button>)}
        </div>
        <MultiSelect allLabel="All site types" noun="types" value={types} onChange={setTypes} options={SITE_TYPES.map(t => ({ value: t, label: t }))} />
        <MultiSelect allLabel="All regions" noun="regions" value={regions} onChange={setRegions} options={REGIONS.map(r => ({ value: r, label: r }))} />
        <div className="flex-1" />
        {isAdmin && m.month.length > 0 && <button className="btn-secondary" onClick={exportXlsx}><Download className="h-4 w-4" />Excel</button>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={() => setWk('')} className={`rounded-lg border px-3 py-2 text-left ${wk === '' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
          <p className="text-xs font-bold">Whole month</p><p className={`text-[11px] ${wk === '' ? 'text-slate-300' : 'text-slate-500'}`}>{ymLabel(ym, true)}</p>
          <p className="mt-0.5 text-sm font-extrabold tabular-nums"><span className={wk === '' ? '' : 'text-violet-700'}>{m.weeks.reduce((a, w) => a + w.leads.length, 0)}L</span> · <span className={wk === '' ? '' : 'text-sky-700'}>{m.weeks.reduce((a, w) => a + w.deals.length, 0)}D</span></p>
        </button>
        {m.weeks.map(w => {
          const on = wk === w.i, future = `${ym}-${String(w.range.split('–')[0]).padStart(2, '0')}` > istDay()
          return (
            <button key={w.i} disabled={future} onClick={() => setWk(on ? '' : w.i)} className={`min-w-[7.5rem] rounded-lg border px-3 py-2 text-left disabled:opacity-40 ${on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
              <p className="text-xs font-bold">{on && '✓ '}{w.label}</p><p className={`text-[11px] ${on ? 'text-slate-300' : 'text-slate-500'}`}>{w.range}</p>
              <p className="mt-0.5 text-sm font-extrabold tabular-nums"><span className={on ? '' : 'text-violet-700'}>{w.leads.length}L</span> · <span className={on ? '' : 'text-sky-700'}>{w.deals.length}D</span>
                <span className={`ml-1.5 text-[11px] font-semibold ${on ? 'text-emerald-300' : 'text-emerald-700'}`}>{w.log.length} log</span>{w.drop.length > 0 && <span className={`ml-1 text-[11px] font-semibold ${on ? 'text-slate-300' : 'text-slate-400'}`}>· {w.drop.length} drop</span>}</p>
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <button onClick={() => show(`Leads created · ${mLabel}`, m.leads)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Leads created</p><p className="text-2xl font-extrabold text-violet-700">{m.leads.length}</p><p className="text-xs text-slate-500">{fmtNum(m.sum(m.leads))} QIS</p></button>
        <button onClick={() => show(`Deals created · ${mLabel}`, m.dls)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Deals created</p><p className="text-2xl font-extrabold text-sky-700">{m.dls.length}</p><p className="text-xs text-slate-500">{fmtNum(m.sum(m.dls))} QIS</p></button>
        <button onClick={() => show(`Created via Log visit · ${mLabel}`, m.log)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Via Log visit</p><p className="text-2xl font-extrabold text-emerald-700">{m.log.length} <span className="text-sm text-slate-400">{pct(m.log.length, m.act.length)}%</span></p><p className="text-xs text-slate-500">created on a field visit</p></button>
        <button onClick={() => show(`Added directly · ${mLabel}`, m.direct)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Added directly</p><p className="text-2xl font-extrabold text-amber-600">{m.direct.length} <span className="text-sm text-slate-400">{pct(m.direct.length, m.act.length)}%</span></p><p className="text-xs text-slate-500">Add deal / bulk add, no visit</p></button>
        <button onClick={() => show(`Dropped · created ${mLabel}`, m.drop)} className="card bg-slate-50 p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Dropped since</p><p className="text-2xl font-extrabold text-slate-500">{m.drop.length}</p><p className="text-xs text-slate-400">not in any total</p></button>
      </div>

      <div className="card overflow-x-auto">
        <p className="px-4 pt-3 text-sm font-extrabold text-navy-900">Where {mLabel}'s inflow stands today</p>
        <table className="mt-2 w-full whitespace-nowrap text-sm tabular-nums">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-2 text-left">Stage today</th><th className="w-20 px-3 text-right">Leads</th><th className="w-20 px-3 text-right">Deals</th><th className="w-20 px-3 text-right">Total</th><th className="w-48 px-3 text-left">Share</th><th className="w-20 px-3 text-right">QIS</th>
              <th className="w-24 px-3 text-right text-emerald-700">Via Log</th><th className="w-24 px-3 text-right text-amber-600">Direct</th><th className="w-28 px-4 text-right">Avg days in stage</th></tr>
          </thead>
          {BUCKETS.map(([b, bl]) => {
            const ss = m.stages.filter(s => bucketOf(s.rows[0]) === b)
            if (!ss.length) return null
            const rows = ss.flatMap(s => s.rows)
            return (
              <tbody key={b} className="divide-y divide-slate-100 border-t border-slate-200">
                <tr className="bg-slate-50/60 text-xs font-bold text-slate-600">
                  <td className="px-4 py-1.5 uppercase tracking-wide">{bl}</td>
                  <td className="px-3 text-right"><N title={`${bl} · leads`} rows={rows.filter(d => d.record_type === 'lead')} cls="text-violet-700" /></td><td className="px-3 text-right"><N title={`${bl} · deals`} rows={rows.filter(d => d.record_type !== 'lead')} cls="text-sky-700" /></td>
                  <td className="px-3 text-right text-navy-900"><N title={bl} rows={rows} cls="text-navy-900" /></td>
                  <td className="px-3"><Bar n={rows.length} of={m.act.length} /></td>
                  <td className="px-3 text-right">{fmtNum(m.sum(rows))}</td>
                  <td className="px-3 text-right"><N title={`${bl} · via Log visit`} rows={rows.filter(d => m.src(d) === 'log')} cls="text-emerald-700" /></td><td className="px-3 text-right"><N title={`${bl} · added directly`} rows={rows.filter(d => m.src(d) === 'direct')} cls="text-amber-600" /></td><td />
                </tr>
                {ss.length > 1 || ss[0].name !== bl ? ss.map(s => {
                  const avg = s.rows.reduce((a, d) => a + (Number(d.days_in_stage) || 0), 0) / s.rows.length
                  return (
                    <tr key={s.id}>
                      <td className="py-1.5 pl-8 pr-4 text-slate-700"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}</td>
                      <td className="px-3 text-right"><N title={`${s.name} · leads`} rows={s.rows.filter(d => d.record_type === 'lead')} cls="text-violet-700" /></td>
                      <td className="px-3 text-right"><N title={`${s.name} · deals`} rows={s.rows.filter(d => d.record_type !== 'lead')} cls="text-sky-700" /></td>
                      <td className="px-3 text-right font-bold"><N title={s.name} rows={s.rows} cls="text-navy-900" /></td>
                      <td className="px-3" />
                      <td className="px-3 text-right text-slate-500">{m.sum(s.rows) ? fmtNum(m.sum(s.rows)) : '—'}</td>
                      <td className="px-3 text-right"><N title={`${s.name} · via Log visit`} rows={s.rows.filter(d => m.src(d) === 'log')} cls="text-emerald-700" /></td>
                      <td className="px-3 text-right"><N title={`${s.name} · added directly`} rows={s.rows.filter(d => m.src(d) === 'direct')} cls="text-amber-600" /></td>
                      <td className="px-4 text-right text-slate-500">{Math.round(avg)}</td>
                    </tr>
                  )
                }) : null}
              </tbody>
            )
          })}
          {!m.stages.length && <tbody><tr><td colSpan={9} className="px-4 py-6 text-center text-slate-400">Nothing created in {mLabel}.</td></tr></tbody>}
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
            <tr><td className="px-4 py-2">Total (excl. dropped)</td><td className="px-3 text-right"><N title={`Leads · ${mLabel}`} rows={m.leads} cls="text-violet-700" /></td><td className="px-3 text-right"><N title={`Deals · ${mLabel}`} rows={m.dls} cls="text-sky-700" /></td><td className="px-3 text-right"><N title={`All created · ${mLabel}`} rows={m.act} cls="text-navy-900" /></td><td /><td className="px-3 text-right">{fmtNum(m.sum(m.act))}</td>
              <td className="px-3 text-right"><N title={`Via Log visit · ${mLabel}`} rows={m.log} cls="text-emerald-700" /> <span className="text-xs font-semibold text-slate-400">{pct(m.log.length, m.act.length)}%</span></td><td className="px-3 text-right"><N title={`Added directly · ${mLabel}`} rows={m.direct} cls="text-amber-600" /> <span className="text-xs font-semibold text-slate-400">{pct(m.direct.length, m.act.length)}%</span></td><td /></tr>
            {m.drop.length > 0 && <tr className="text-slate-400"><td className="px-4 pb-2 text-xs font-semibold">Dropped since (info only)</td><td className="px-3 text-right"><N title="Dropped · leads" rows={m.drop.filter(d => d.record_type === 'lead')} cls="text-slate-500" /></td><td className="px-3 text-right"><N title="Dropped · deals" rows={m.drop.filter(d => d.record_type !== 'lead')} cls="text-slate-500" /></td><td className="px-3 text-right"><N title="Dropped" rows={m.drop} cls="text-slate-500" /></td><td /><td /><td className="px-3 text-right"><N title="Dropped · via Log visit" rows={m.drop.filter(d => m.src(d) === 'log')} cls="text-slate-500" /></td><td className="px-3 text-right"><N title="Dropped · added directly" rows={m.drop.filter(d => m.src(d) === 'direct')} cls="text-slate-500" /></td><td /></tr>}
          </tfoot>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <div className="flex items-center justify-between px-4 pt-3">
          <p className="text-sm font-extrabold text-navy-900">{mLabel}'s inflow by {GROUPS.find(g => g[0] === group)[1].toLowerCase()}</p>
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold">
            {GROUPS.map(([k, l]) => <button key={k} onClick={() => setGroup(k)} className={`px-2.5 py-1 ${group === k ? 'bg-navy-900 text-white' : 'bg-white text-slate-600'}`}>{l}</button>)}
          </div>
        </div>
        <table className="mt-2 w-full whitespace-nowrap text-sm tabular-nums">
          <thead className="text-[11px] uppercase tracking-wide text-slate-500">
            <tr className="bg-slate-100/70 text-[10px]">
              <th className="px-4 pt-1.5" /><th colSpan={4} className="border-l border-white px-3 pt-1.5 text-center">Created</th><th colSpan={3} className="border-l border-white px-3 pt-1.5 text-center">How it came in</th>
              <th colSpan={BUCKETS.length + 1} className="border-l border-white px-3 pt-1.5 text-center">Where it stands today</th><th className="border-l border-white px-4 pt-1.5" />
            </tr>
            <tr className="bg-slate-50">
              <th className="px-4 py-2 text-left">{GROUPS.find(g => g[0] === group)[1]}</th>
              <th className="border-l border-slate-200 px-3 text-right">Total</th><th className="px-3 text-right text-violet-700">Leads</th><th className="px-3 text-right text-sky-700">Deals</th><th className="px-3 text-right">QIS</th>
              <th className="border-l border-slate-200 px-3 text-right text-emerald-700">Log</th><th className="px-3 text-right text-amber-600">Direct</th><th className="px-3 text-right">% Log</th>
              {BUCKETS.map(([k, l], i) => <th key={k} className={`px-3 text-right ${i === 0 ? 'border-l border-slate-200' : ''}`}>{SHORT[k] || l}</th>)}<th className="px-3 text-right text-slate-400">Dropped</th>
              <th className="border-l border-slate-200 px-4 text-right">Moved ahead</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {m.breakdown.map(r => {
              const p = pct(r.moved.length, r.all.length), pl = pct(r.log.length, r.act.length)
              return (
                <tr key={r.key} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2 font-semibold text-slate-800">{r.key}{r.sub && <span className="ml-1.5 text-[11px] font-normal text-slate-400">{r.sub}</span>}</td>
                  <td className="border-l border-slate-100 px-3 text-right font-extrabold"><N title={`${r.key} · created`} rows={r.act} cls="text-navy-900" /></td>
                  <td className="px-3 text-right"><N title={`${r.key} · leads`} rows={r.leads} cls="text-violet-700" /></td>
                  <td className="px-3 text-right"><N title={`${r.key} · deals`} rows={r.deals} cls="text-sky-700" /></td>
                  <td className="px-3 text-right text-slate-500">{r.qis ? fmtNum(r.qis) : '—'}</td>
                  <td className="border-l border-slate-100 px-3 text-right"><N title={`${r.key} · via Log visit`} rows={r.log} cls="text-emerald-700" /></td>
                  <td className="px-3 text-right"><N title={`${r.key} · added directly`} rows={r.direct} cls="text-amber-600" /></td>
                  <td className="px-3 text-right">{r.act.length ? <span className={`text-xs font-bold ${pl >= 50 ? 'text-emerald-700' : pl >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{pl}%</span> : '—'}</td>
                  {BUCKETS.map(([k, l], i) => <td key={k} className={`px-3 text-right ${i === 0 ? 'border-l border-slate-100' : ''}`}><N title={`${r.key} · ${l}`} rows={r.by[k]} /></td>)}
                  <td className="px-3 text-right"><N title={`${r.key} · dropped`} rows={r.drop} cls="text-slate-400" /></td>
                  <td className="border-l border-slate-100 px-4 text-right"><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${p >= 50 ? 'bg-emerald-50 text-emerald-700' : p >= 25 ? 'bg-amber-50 text-amber-700' : 'bg-red-100 text-red-700'}`}>{r.moved.length} · {p}%</span></td>
                </tr>
              )
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
            <tr><td className="px-4 py-2">Total</td><td className="border-l border-slate-200 px-3 text-right"><N title={`All created · ${mLabel}`} rows={m.act} cls="text-navy-900" /></td><td className="px-3 text-right"><N title={`Leads · ${mLabel}`} rows={m.leads} cls="text-violet-700" /></td><td className="px-3 text-right"><N title={`Deals · ${mLabel}`} rows={m.dls} cls="text-sky-700" /></td><td className="px-3 text-right">{fmtNum(m.sum(m.act))}</td>
              <td className="border-l border-slate-200 px-3 text-right"><N title={`Via Log visit · ${mLabel}`} rows={m.log} cls="text-emerald-700" /></td><td className="px-3 text-right"><N title={`Added directly · ${mLabel}`} rows={m.direct} cls="text-amber-600" /></td><td className="px-3 text-right text-xs">{pct(m.log.length, m.act.length)}%</td>
              {BUCKETS.map(([k, l], i) => <td key={k} className={`px-3 text-right ${i === 0 ? 'border-l border-slate-200' : ''}`}><N title={`${l} · ${mLabel}`} rows={m.breakdown.flatMap(r => r.by[k])} /></td>)}
              <td className="px-3 text-right"><N title={`Dropped · ${mLabel}`} rows={m.drop} cls="text-slate-400" /></td>
              <td className="border-l border-slate-200 px-4 text-right">{(() => { const mv = m.breakdown.reduce((a, r) => a + r.moved.length, 0); return `${mv} · ${pct(mv, m.month.length)}%` })()}</td></tr>
          </tfoot>
        </table>
      </div>

      {list && (
        <div ref={listRef} className="card scroll-mt-4 overflow-x-auto ring-2 ring-navy-900/10">
          <div className="flex items-center justify-between px-4 py-2"><p className="text-sm font-bold text-navy-900">{list.title} ({list.rows.length})</p><button className="text-xs text-slate-400 hover:text-slate-700" onClick={() => setList(null)}>Close</button></div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-1.5 text-left">Site</th><th className="px-2 text-left">City</th><th className="px-2 text-left">Owner</th><th className="px-2 text-left">Type</th><th className="px-2 text-left">Created</th><th className="px-2 text-left">Via</th><th className="px-2 text-left">Stage today</th><th className="px-2 text-right">Days</th><th className="px-4 text-right">QIS</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.rows.map(d => (
                <tr key={d.id}>
                  <td className="max-w-[16rem] truncate px-4 py-1.5"><a href={`/app/deals/${d.id}`} className="font-mono text-slate-400 hover:underline">{d.site_code}</a> <span className="text-slate-800">{d.name}</span></td>
                  <td className="px-2">{d.city}</td><td className="px-2">{d.owner}</td><td className="px-2">{d.site_type} · {d.record_type === 'lead' ? 'Lead' : 'Deal'}</td><td className="px-2">{istDay(d.created_at).slice(5).split('-').reverse().join('/')}</td>
                  <td className={`px-2 font-semibold ${m.src(d) === 'log' ? 'text-emerald-700' : 'text-amber-600'}`}>{m.src(d) === 'log' ? 'Log visit' : 'Direct'}</td>
                  <td className="px-2"><StageBadge name={d.stage_name} color={d.stage_color} />{isDrop(d) && d.drop_reason ? <span className="ml-1 text-slate-400">{d.drop_reason}</span> : ''}</td>
                  <td className="px-2 text-right">{isDrop(d) ? '—' : Math.floor(Number(d.days_in_stage) || 0)}</td><td className="px-4 text-right">{qisOf(d) ? fmtNum(qisOf(d)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card overflow-x-auto">
        <p className="px-4 pt-3 text-sm font-extrabold text-navy-900">Monthly inflow · last 6 months</p>
        <table className="mt-2 w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-2 text-left">Month</th><th className="px-2 text-right">Leads</th><th className="px-2 text-right">Deals</th><th className="px-2 text-right">QIS</th><th className="px-2 text-right text-emerald-700">Via Log visit</th><th className="px-2 text-right">Moved past Scouting</th><th className="px-4 text-right">Dropped since</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {m.trend.map(t => (
              <tr key={t.ym} className={t.ym === ym ? 'bg-brand-50/50' : ''}>
                <td className="px-4 py-1.5"><button onClick={() => setYm(t.ym)} className={`font-semibold hover:underline ${t.ym === ym ? 'text-brand-700' : 'text-slate-700'}`}>{ymLabel(t.ym)}</button></td>
                <td className="px-2 text-right"><N title={`Leads · ${ymLabel(t.ym)}`} rows={t.leads} cls="text-violet-700" /></td>
                <td className="px-2 text-right"><N title={`Deals · ${ymLabel(t.ym)}`} rows={t.deals} cls="text-sky-700" /></td>
                <td className="px-2 text-right text-slate-600">{t.qis ? fmtNum(t.qis) : '—'}</td>
                <td className="px-2 text-right">{t.log.length ? <><N title={`Via Log visit · ${ymLabel(t.ym)}`} rows={t.log} cls="text-emerald-700" /> <span className="text-xs text-slate-400">{pct(t.log.length, t.act.length)}%</span></> : <span className="text-slate-300">—</span>}</td>
                <td className="px-2 text-right">{t.moved.length ? <><N title={`Moved past Scouting · ${ymLabel(t.ym)}`} rows={t.moved} /> <span className="text-xs text-slate-400">{pct(t.moved.length, t.all.length)}%</span></> : <span className="text-slate-300">—</span>}</td>
                <td className="px-4 text-right">{t.drop.length ? <><N title={`Dropped · created ${ymLabel(t.ym)}`} rows={t.drop} cls="text-slate-400" /> <span className="text-xs text-slate-400">{pct(t.drop.length, t.all.length)}%</span></> : <span className="text-slate-300">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-4 py-2 text-[11px] text-slate-400">Created = added in the CRM that month (IST), manual adds only; SPP pipeline imports and tracker copies are left out, same as the Dashboard "Created" chart. Via Log visit = created from the Log visit page on a field visit; Direct = added from Add deal or bulk add. Stage is where the site stands today. Dropped sites are listed for information and never added to any total; percentages for moved ahead and dropped are of everything created that month. Click any number to see the sites.</p>
      </div>
    </div>
  )
}
