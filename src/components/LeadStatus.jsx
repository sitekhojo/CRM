import { useMemo, useState } from 'react'
import { fmtNum } from '../lib/format'

const qisOf = d => Number(d.extra?.qis_count) || 0
export const STUCK_DAYS = 7 // placeholder until stage SLAs are set

// Stages are grouped by category + order, so renamed or SPP stages still land in the right bucket
export const BUCKETS = [
  ['scouting', 'Scouting', '#dbeafe', '#1e3a8a'],
  ['feas', 'Feasibility', '#bfdbfe', '#1e3a8a'],
  ['loi', 'LOI / Agreement', '#3b82f6', '#ffffff'],
  ['ho', 'Handover+', '#1e3a8a', '#ffffff'],
  ['hold', 'Hold', '#fde68a', '#78350f'],
]
export function bucketOf(d) {
  const c = d.stage_category, o = Number(d.stage_order) || 0
  if (c === 'dropped') return 'dropped'
  if (c === 'hold') return 'hold'
  if (c === 'live') return 'ho'
  if (c === 'approved') return o >= 6 ? 'ho' : 'loi'
  return o <= 2 ? 'scouting' : o === 3 ? 'feas' : 'loi'
}
const ahead = b => b === 'feas' || b === 'loi' || b === 'ho'

/**
 * Where the leads created from new-site visits in the period stand today.
 * Counts match the "lead" number under New site in the Where the time goes tab.
 * Dropped leads are shown for information only and never added to active, QIS or moved-ahead totals.
 */
export default function LeadStatus({ visits, deals, names, regionOf, colorOf }) {
  const [open, setOpen] = useState(null) // { name, key }

  const s = useMemo(() => {
    const byId = Object.fromEntries(deals.map(d => [d.id, d]))
    const rows = names.map(n => {
      const seen = new Set()
      const leads = []
      visits.filter(v => v.member === n && v.visit_type === 'new_site' && v.lead_created && v.site_id).forEach(v => {
        if (seen.has(v.site_id) || !byId[v.site_id]) return
        seen.add(v.site_id); leads.push(byId[v.site_id])
      })
      const by = { scouting: [], feas: [], loi: [], ho: [], hold: [], dropped: [] }
      leads.forEach(d => by[bucketOf(d)].push(d))
      const active = leads.filter(d => bucketOf(d) !== 'dropped')
      const stuck = by.scouting.filter(d => Number(d.days_in_stage) > STUCK_DAYS)
      const moved = by.feas.length + by.loi.length + by.ho.length
      return { name: n, region: regionOf[n] || '—', total: leads.length, by, active, stuck, moved, qis: Object.fromEntries(Object.entries(by).map(([k, xs]) => [k, xs.reduce((a, d) => a + qisOf(d), 0)])) }
    }).filter(r => r.total).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    const sum = f => rows.reduce((a, r) => a + f(r), 0)
    const tot = {
      total: sum(r => r.total), active: sum(r => r.active.length), moved: sum(r => r.moved), stuck: sum(r => r.stuck.length),
      by: Object.fromEntries([...BUCKETS.map(b => b[0]), 'dropped'].map(k => [k, sum(r => r.by[k].length)])),
      qis: Object.fromEntries([...BUCKETS.map(b => b[0]), 'dropped'].map(k => [k, sum(r => r.qis[k])])),
    }
    tot.activeQis = BUCKETS.reduce((a, [k]) => a + tot.qis[k], 0)
    return { rows, tot }
  }, [visits, deals, names, regionOf])

  const { rows, tot } = s
  if (!rows.length) return null
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0)
  const listOf = (r, key) => (key === 'stuck' ? r.stuck : key === 'all' ? [...r.active, ...r.by.dropped] : r.by[key])
  const openRow = open && rows.find(r => r.name === open.name)
  const openList = open && (open.name === '__team' ? rows.flatMap(r => listOf(r, open.key)) : openRow ? listOf(openRow, open.key) : [])
  const labelOf = k => (k === 'stuck' ? `in Scouting over ${STUCK_DAYS} days` : k === 'dropped' ? 'dropped' : BUCKETS.find(b => b[0] === k)?.[1])
  const Cell = ({ r, k, n, q, cls = 'text-slate-700' }) => (
    <td className="px-2 text-right">
      {n ? <button onClick={() => setOpen(open?.name === r && open?.key === k ? null : { name: r, key: k })} className={`font-semibold underline decoration-dotted ${cls}`}>{n}</button> : <span className="text-slate-300">—</span>}
      {n > 0 && q > 0 && <p className="text-[10px] leading-tight text-slate-400">{fmtNum(q)} QIS</p>}
    </td>
  )

  return (
    <div className="border-t-2 border-slate-200">
      <div className="px-4 pt-3">
        <p className="text-sm font-extrabold text-navy-900">Where these leads stand today</p>
        <p className="text-xs text-slate-500">Leads created from new-site visits in this period, at their current stage</p>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 py-3 sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-[11px] font-semibold text-slate-500">Leads created</p><p className="text-xl font-extrabold text-navy-900">{tot.total}</p></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-[11px] font-semibold text-slate-500">Active</p><p className="text-xl font-extrabold text-navy-900">{tot.active} <span className="text-xs font-semibold text-slate-400">{fmtNum(tot.activeQis)} QIS</span></p></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-[11px] font-semibold text-slate-500">Moved past Scouting</p><p className="text-xl font-extrabold text-emerald-700">{tot.moved} <span className="text-xs font-semibold text-slate-400">{pct(tot.moved, tot.total)}% of created</span></p></div>
        <button onClick={() => setOpen(open?.key === 'dropped' && open?.name === '__team' ? null : { name: '__team', key: 'dropped' })} className="rounded-lg bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"><p className="text-[11px] font-semibold text-slate-500">Dropped (not in totals)</p><p className="text-xl font-extrabold text-slate-500">{tot.by.dropped} <span className="text-xs font-semibold text-slate-400">{pct(tot.by.dropped, tot.total)}% of created</span></p></button>
      </div>
      {tot.active > 0 && <>
        <div className="mx-4 flex h-6 overflow-hidden rounded-md text-[11px] font-semibold">
          {BUCKETS.filter(([k]) => tot.by[k]).map(([k, l, bg, fg]) => (
            <button key={k} title={`${l}: ${tot.by[k]}`} onClick={() => setOpen({ name: '__team', key: k })} style={{ flex: tot.by[k], background: bg, color: fg }} className="truncate px-1.5 text-left">{tot.by[k] / tot.active > 0.12 ? `${l} ${tot.by[k]}` : tot.by[k]}</button>
          ))}
        </div>
        <p className="px-4 pb-2 pt-1 text-[11px] text-slate-400">{BUCKETS.map(([k, l, bg]) => <span key={k} className="mr-3 inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: bg }} />{l}</span>)}</p>
      </>}
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr><th className="px-4 py-2 text-left">Person</th><th className="px-2 text-right">Leads</th>
            {BUCKETS.map(([k, l]) => <th key={k} className="px-2 text-right">{l}</th>)}
            <th className="px-2 text-right">Dropped</th><th className="px-2 text-right text-red-600" title={`Still in Scouting more than ${STUCK_DAYS} days after it was created or last moved`}>Stuck &gt;{STUCK_DAYS}d</th><th className="px-4 text-right">Moved ahead</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(r => {
            const p = pct(r.moved, r.total)
            return (
              <tr key={r.name}>
                <td className="px-4 py-1.5 font-semibold text-slate-800"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: colorOf[r.name] }} />{r.name}<span className="ml-1.5 text-[11px] font-normal text-slate-400">{r.region}</span></td>
                <td className="px-2 text-right"><button onClick={() => setOpen(open?.name === r.name && open?.key === 'all' ? null : { name: r.name, key: 'all' })} className="font-extrabold text-navy-900 underline decoration-dotted">{r.total}</button></td>
                {BUCKETS.map(([k]) => <Cell key={k} r={r.name} k={k} n={r.by[k].length} q={r.qis[k]} />)}
                <Cell r={r.name} k="dropped" n={r.by.dropped.length} cls="text-slate-400" />
                <Cell r={r.name} k="stuck" n={r.stuck.length} cls="text-red-600" />
                <td className="px-4 text-right"><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${p >= 50 ? 'bg-emerald-50 text-emerald-700' : p >= 25 ? 'bg-amber-50 text-amber-700' : 'bg-red-100 text-red-700'}`}>{r.moved} · {p}%</span></td>
              </tr>
            )
          })}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
          <tr><td className="px-4 py-2">Team</td><td className="px-2 text-right">{tot.total}</td>
            {BUCKETS.map(([k]) => <td key={k} className="px-2 text-right">{tot.by[k] || '—'}{tot.qis[k] > 0 && <p className="text-[10px] font-semibold leading-tight text-slate-400">{fmtNum(tot.qis[k])} QIS</p>}</td>)}
            <td className="px-2 text-right text-slate-400">{tot.by.dropped || '—'}</td><td className="px-2 text-right text-red-600">{tot.stuck || '—'}</td>
            <td className="px-4 text-right">{tot.moved} · {pct(tot.moved, tot.total)}%</td></tr>
        </tfoot>
      </table>
      {open && openList && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2">
          <div className="mb-1 flex items-center justify-between"><p className="text-xs font-bold text-slate-700">{open.name === '__team' ? 'Team' : open.name} · {open.key === 'all' ? 'all leads' : labelOf(open.key)} ({openList.length})</p><button className="text-xs text-slate-400 hover:text-slate-700" onClick={() => setOpen(null)}>Close</button></div>
          <ul className="grid gap-x-4 text-xs text-slate-700 sm:grid-cols-2">
            {openList.map(d => (
              <li key={d.id} className="truncate"><a href={`/app/deals/${d.id}`} className="font-mono text-slate-400 hover:underline">{d.site_code}</a> {d.name} · {d.city} · <span className="font-semibold">{d.stage_name}</span>
                {d.stage_category === 'dropped' ? (d.drop_reason ? <span className="text-slate-400"> · {d.drop_reason}</span> : '') : <span className="text-slate-400"> · {Math.round(Number(d.days_in_stage) || 0)}d in stage</span>}
                {qisOf(d) ? ` · ${fmtNum(qisOf(d))} QIS` : ''}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="px-4 py-2 text-[11px] text-slate-400">Counts the leads behind the "lead" number under New site, by the person who logged the visit; stage is as it stands right now. Dropped leads are listed but kept out of Active, QIS and Moved ahead. Moved ahead = Feasibility or later, as a share of all leads created. Stuck = still in Scouting more than {STUCK_DAYS} days (placeholder until stage SLAs are set). Click any number to see the sites.</p>
    </div>
  )
}
