import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useDeals, isBulkImport, isTrackerSite } from '../lib/deals'
import { useConfig, REGIONS } from '../lib/config'
import { useAuth } from '../lib/auth'
import { supabase, fetchAll } from '../lib/supabase'
import { istDay } from '../lib/visits'
import { fmtNum, SITE_TYPES } from '../lib/format'
import { exportRows } from '../lib/excel'
import { PageLoader, StageBadge } from './ui'
import MultiSelect from './MultiSelect'
import { BUCKETS, bucketOf } from './LeadStatus'

const qisOf = d => Number(d.extra?.qis_count) || 0
const ymOf = d => istDay(d.created_at).slice(0, 7)
const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7) }
const ymLabel = (ym, short) => new Date(ym + '-01T12:00:00Z').toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: short ? '2-digit' : 'numeric' })
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0)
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
  const [ym, setYm] = useState(istDay().slice(0, 7))
  const [types, setTypes] = useState(['Franchise', 'Private'])
  const [regions, setRegions] = useState([])
  const [kind, setKind] = useState('')
  const [group, setGroup] = useState('owner')
  const [list, setList] = useState(null) // { title, rows }
  const [viaLog, setViaLog] = useState(null)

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
    const month = base.filter(d => ymOf(d) === ym)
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
    return { src, month, act, drop, leads, dls, log, direct, stages, breakdown, trend, sum }
  }, [base, ym, viaLog, group, team])

  if (loading || !m) return <PageLoader />
  const show = (title, rows) => setList(list?.title === title ? null : { title, rows })
  const N = ({ title, rows, cls = 'text-slate-700', q }) => rows.length
    ? <><button onClick={() => show(title, rows)} className={`font-semibold underline decoration-dotted ${cls}`}>{rows.length}</button>{q && m.sum(rows) > 0 && <p className="text-[10px] leading-tight text-slate-400">{fmtNum(m.sum(rows))} QIS</p>}</>
    : <span className="text-slate-300">—</span>
  const mLabel = ymLabel(ym)
  const exportXlsx = () => exportRows(m.month.map(d => ({ ...d, source: m.src(d) === 'log' ? 'Log visit' : 'Direct', created: istDay(d.created_at), qis: qisOf(d), kind: d.record_type === 'lead' ? 'Lead' : 'Deal' })),
    [['site_code', 'Code'], ['name', 'Site'], ['city', 'City'], ['owner', 'Owner'], ['site_type', 'Type'], ['kind', 'Lead / deal'], ['created', 'Created'], ['source', 'Created via'], ['stage_name', 'Current stage'], ['days_in_stage', 'Days in stage'], ['qis', 'QIS'], ['drop_reason', 'Drop reason']],
    `sitekhojo-inflow-${ym}`)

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

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <button onClick={() => show(`Leads created · ${mLabel}`, m.leads)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Leads created</p><p className="text-2xl font-extrabold text-violet-700">{m.leads.length}</p><p className="text-xs text-slate-500">{fmtNum(m.sum(m.leads))} QIS</p></button>
        <button onClick={() => show(`Deals created · ${mLabel}`, m.dls)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Deals created</p><p className="text-2xl font-extrabold text-sky-700">{m.dls.length}</p><p className="text-xs text-slate-500">{fmtNum(m.sum(m.dls))} QIS</p></button>
        <button onClick={() => show(`Created via Log visit · ${mLabel}`, m.log)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Via Log visit</p><p className="text-2xl font-extrabold text-emerald-700">{m.log.length} <span className="text-sm text-slate-400">{pct(m.log.length, m.act.length)}%</span></p><p className="text-xs text-slate-500">created on a field visit</p></button>
        <button onClick={() => show(`Added directly · ${mLabel}`, m.direct)} className="card p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Added directly</p><p className="text-2xl font-extrabold text-amber-600">{m.direct.length} <span className="text-sm text-slate-400">{pct(m.direct.length, m.act.length)}%</span></p><p className="text-xs text-slate-500">Add deal / bulk add, no visit</p></button>
        <button onClick={() => show(`Dropped · created ${mLabel}`, m.drop)} className="card bg-slate-50 p-4 text-left hover:shadow-md"><p className="text-xs font-semibold text-slate-500">Dropped since</p><p className="text-2xl font-extrabold text-slate-500">{m.drop.length}</p><p className="text-xs text-slate-400">not in any total</p></button>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="card overflow-x-auto xl:col-span-2">
          <p className="px-4 pt-3 text-sm font-extrabold text-navy-900">Current stage of {mLabel}'s inflow</p>
          <table className="mt-2 w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2 text-left">Stage today</th><th className="px-2 text-right">Leads</th><th className="px-2 text-right">Deals</th><th className="px-2 text-right">Total</th><th className="px-2 text-right text-emerald-700">Log</th><th className="px-2 text-right text-amber-600">Direct</th><th className="px-4 text-right">Avg days</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {m.stages.map(s => {
                const avg = s.rows.reduce((a, d) => a + (Number(d.days_in_stage) || 0), 0) / s.rows.length
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-1.5"><StageBadge name={s.name} color={s.color} /></td>
                    <td className="px-2 text-right"><N title={`${s.name} · leads`} rows={s.rows.filter(d => d.record_type === 'lead')} /></td>
                    <td className="px-2 text-right"><N title={`${s.name} · deals`} rows={s.rows.filter(d => d.record_type !== 'lead')} /></td>
                    <td className="px-2 text-right font-extrabold text-navy-900"><N title={s.name} rows={s.rows} cls="text-navy-900" q /></td>
                    <td className="px-2 text-right"><N title={`${s.name} · via Log visit`} rows={s.rows.filter(d => m.src(d) === 'log')} cls="text-emerald-700" /></td>
                    <td className="px-2 text-right"><N title={`${s.name} · added directly`} rows={s.rows.filter(d => m.src(d) === 'direct')} cls="text-amber-600" /></td>
                    <td className="px-4 text-right text-slate-500">{Math.round(avg)}</td>
                  </tr>
                )
              })}
              {!m.stages.length && <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">Nothing created in {mLabel}.</td></tr>}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
              <tr><td className="px-4 py-2">Total (excl. dropped)</td><td className="px-2 text-right">{m.leads.length}</td><td className="px-2 text-right">{m.dls.length}</td><td className="px-2 text-right">{m.act.length}<p className="text-[10px] leading-tight text-slate-400">{fmtNum(m.sum(m.act))} QIS</p></td><td className="px-2 text-right text-emerald-700">{m.log.length}</td><td className="px-2 text-right text-amber-600">{m.direct.length}</td><td /></tr>
              {m.drop.length > 0 && <tr className="text-slate-400"><td className="px-4 pb-2 font-semibold">Dropped (info only)</td><td className="px-2 text-right">{m.drop.filter(d => d.record_type === 'lead').length || '—'}</td><td className="px-2 text-right">{m.drop.filter(d => d.record_type !== 'lead').length || '—'}</td><td className="px-2 text-right"><N title="Dropped" rows={m.drop} cls="text-slate-500" /></td><td className="px-2 text-right">{m.drop.filter(d => m.src(d) === 'log').length || '—'}</td><td className="px-2 text-right">{m.drop.filter(d => m.src(d) === 'direct').length || '—'}</td><td /></tr>}
            </tfoot>
          </table>
        </div>

        <div className="card overflow-x-auto xl:col-span-3">
          <div className="flex items-center justify-between px-4 pt-3">
            <p className="text-sm font-extrabold text-navy-900">Inflow by {GROUPS.find(g => g[0] === group)[1].toLowerCase()}</p>
            <div className="flex overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold">
              {GROUPS.map(([k, l]) => <button key={k} onClick={() => setGroup(k)} className={`px-2.5 py-1 ${group === k ? 'bg-navy-900 text-white' : 'bg-white text-slate-600'}`}>{l}</button>)}
            </div>
          </div>
          <table className="mt-2 w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2 text-left">{GROUPS.find(g => g[0] === group)[1]}</th><th className="px-2 text-right">Created</th><th className="px-2 text-right">L / D</th><th className="px-2 text-right text-emerald-700">Log</th><th className="px-2 text-right text-amber-600">Direct</th>
                {BUCKETS.map(([k, l]) => <th key={k} className="px-2 text-right">{l}</th>)}<th className="px-2 text-right">Dropped</th><th className="px-4 text-right">Moved ahead</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {m.breakdown.map(r => {
                const p = pct(r.moved.length, r.all.length)
                return (
                  <tr key={r.key}>
                    <td className="px-4 py-1.5 font-semibold text-slate-800">{r.key}{r.sub && <span className="ml-1.5 text-[11px] font-normal text-slate-400">{r.sub}</span>}</td>
                    <td className="px-2 text-right font-extrabold"><N title={`${r.key} · created`} rows={r.act} cls="text-navy-900" q /></td>
                    <td className="px-2 text-right text-xs"><span className="text-violet-700">{r.leads.length}</span> / <span className="text-sky-700">{r.deals.length}</span></td>
                    <td className="px-2 text-right"><N title={`${r.key} · via Log visit`} rows={r.log} cls="text-emerald-700" /></td>
                    <td className="px-2 text-right"><N title={`${r.key} · added directly`} rows={r.direct} cls="text-amber-600" /></td>
                    {BUCKETS.map(([k, l]) => <td key={k} className="px-2 text-right"><N title={`${r.key} · ${l}`} rows={r.by[k]} /></td>)}
                    <td className="px-2 text-right"><N title={`${r.key} · dropped`} rows={r.drop} cls="text-slate-400" /></td>
                    <td className="px-4 text-right"><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${p >= 50 ? 'bg-emerald-50 text-emerald-700' : p >= 25 ? 'bg-amber-50 text-amber-700' : 'bg-red-100 text-red-700'}`}>{r.moved.length} · {p}%</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {list && (
        <div className="card overflow-x-auto">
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
