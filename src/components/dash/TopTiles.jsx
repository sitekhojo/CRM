// The top of the Dashboard: a whole-network snapshot that no filter touches, then the month tiles that follow the filters.
import { Link } from 'react-router-dom'
import { Num, useDash } from './bits'
import { fmtNum } from '../../lib/format'
import { PIPE_STAGES, sumQis, countSites } from '../../lib/summary'
import { monthsLabel } from '../../lib/months'
import { REGIONS } from '../../lib/config'
import { partnerOf, partnerGroup } from '../../lib/ceoReport'

export const TYPES = [['Franchise', 'FRN'], ['Private', 'PVT'], ['SPP', 'SPP']]
const ofType = (recs, t) => recs.filter(r => r.type === t)

/** SPP partner group (IOCL / Railways / Others), the same rule as the CEO report. */
export const sppGroup = r => partnerGroup(partnerOf(r))
const SPP_GROUPS = ['IOCL', 'Railways', 'Others']

const TYPE_STYLE = { Franchise: 'text-indigo-700', Private: 'text-teal-700', SPP: 'text-orange-700' }
const TYPE_DOT = { Franchise: 'bg-indigo-500', Private: 'bg-teal-500', SPP: 'bg-orange-500' }
const Dot = ({ t }) => <span className={`inline-block h-2 w-2 rounded-full ${TYPE_DOT[t]}`} />

/** One whole-network number with its FRN / PVT / SPP split, and SPP split again by partner. */
function SnapTile({ label, recs, tone = 'text-navy-900', accent, sub }) {
  const spp = ofType(recs, 'SPP')
  const Cell = ({ l, r, t, small }) => <div className="px-1.5 py-1 text-center"><p className={`flex items-center justify-center gap-1 text-[10px] font-semibold uppercase ${small ? 'text-slate-400' : 'text-slate-500'}`}>{t && <Dot t={t} />}{l}</p><p className={`tabular-nums ${small ? 'text-xs font-semibold text-slate-600' : 'text-sm font-bold text-slate-900'}`}><Num recs={r} title={`${label} · ${t || 'SPP · ' + l}`} zero="0" /></p></div>
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><span className={`h-2.5 w-1 rounded-full ${accent}`} />{label}</p>
        <p className={`text-2xl font-extrabold leading-none tabular-nums ${tone}`}><Num recs={recs} title={`${label} · till today`} zero="0" /></p>
      </div>
      <div className="mt-2 grid grid-cols-[1fr_1fr_2.2fr] divide-x divide-slate-200 overflow-hidden rounded-md border border-slate-200">
        {TYPES.filter(([t]) => t !== 'SPP').map(([t, short]) => <div key={t} className="flex flex-col justify-center"><Cell l={short} r={ofType(recs, t)} t={t} /></div>)}
        <div className="bg-orange-50/60">
          <Cell l="SPP" r={spp} t="SPP" />
          <div className="grid grid-cols-3 divide-x divide-orange-100 border-t border-orange-100">{SPP_GROUPS.map(g => <Cell key={g} l={g === 'Railways' ? 'Rail' : g} r={spp.filter(r => sppGroup(r) === g)} small />)}</div>
        </div>
      </div>
      {sub && <p className="mt-1.5 text-[11px]">{sub}</p>}
    </div>
  )
}

/** Till today, whole network. Not affected by the filters below. */
export function Snapshot({ all }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2">
        <h2 className="text-sm font-bold text-navy-900">Till today · whole network</h2>
        <span className="text-[11px] text-slate-500">Not changed by the filters below</span>
      </div>
      <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
        <SnapTile label="Energized" recs={all.energized} tone="text-emerald-700" accent="bg-emerald-500" />
        <SnapTile label="Handed over, not live" recs={all.awaiting} accent="bg-sky-500" sub={<Link to="/app/deployment" className="font-semibold text-brand-700 hover:underline">Track in Deployment →</Link>} />
        <SnapTile label="Open pipeline" recs={all.open} accent="bg-navy-900" />
        <SnapTile label="On hold" recs={all.hold} tone="text-amber-700" accent="bg-amber-500" />
      </div>
    </section>
  )
}

const THB = 'whitespace-nowrap py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400'
const TH = `${THB} px-2 text-right`, THL = `${THB} px-2 text-left`
const TD = 'whitespace-nowrap px-2 py-1 text-right text-[13px] tabular-nums'

/** A tile: title and month on the left, the headline number on the right. */
const Card = ({ title, period, big, bigLabel, right, children }) => (
  <section className="card flex flex-col overflow-hidden">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-slate-100 px-4 py-2">
      <h3 className="text-sm font-bold text-navy-900">{title}{period && <span className="ml-2 text-xs font-normal text-slate-500">{period}</span>}</h3>
      {big !== undefined && <p className="text-right"><span className="text-xl font-extrabold tabular-nums text-navy-900">{big}</span><span className="ml-1 text-[10px] font-semibold uppercase text-slate-400">{bigLabel}</span></p>}
      {right}
    </div>
    <div className="flex flex-1 flex-col px-4 py-3">{children}</div>
  </section>
)

/** Small FRN · PVT · SPP line under a number. */
const TypeLine = ({ recs, title, types }) => (
  <p className="flex flex-wrap gap-x-2 text-[11px] text-slate-500">
    {TYPES.filter(([t]) => types.includes(t)).map(([t, short]) => <span key={t} className="inline-flex items-center gap-1"><Dot t={t} />{short} <b className="tabular-nums text-slate-700"><Num recs={ofType(recs, t)} title={`${title} · ${t}`} zero="0" /></b></span>)}
  </p>
)

/** The set handover target (always QIS), beside the tile title: total, then property acquisition and SPP. */
function HoTarget({ t, months }) {
  if (t.pa === null && t.spp === null) return null
  const part = t.months.length < months.length ? ` ${monthsLabel(t.months)}` : '' // some months picked have no target
  return (
    <p className="flex items-baseline gap-2 whitespace-nowrap text-[11px] text-slate-500" title="Handover target in QIS. PA = Franchise + Private">
      <span className="font-semibold">Target{part}</span>
      <span className="text-xl font-extrabold leading-none tabular-nums text-navy-900">{fmtNum((t.pa || 0) + (t.spp || 0))}</span>
      {[['PA', t.pa], ['SPP', t.spp]].map(([l, n]) => <span key={l}>{l} <b className="tabular-nums text-slate-700">{n === null ? '–' : fmtNum(n)}</b></span>)}
    </p>
  )
}

/** Handover or energization in the months picked: target = done + still to do; week by week (or month by month) below. */
function FlowTile({ s, k, title, doneLabel, label, months, till }) {
  const p = s.period[k]
  const pending = [...p.pending, ...p.missed], target = [...p.done, ...pending]
  const earlier = !till && months.includes(s.cur) ? s[k].missed.filter(r => r.day < months[0]) : []
  const what = k === 'ho' ? 'handover' : 'energization'
  const { unit } = useDash(), u = unit === 'qis' ? 'QIS' : 'sites'
  const val = recs => (unit === 'qis' ? sumQis(recs) : countSites(recs))
  const pct = val(target) ? Math.round((100 * val(p.done)) / val(target)) : 0
  const stats = [
    [till ? 'Done + overdue' : k === 'ho' ? 'Target pipeline' : 'Target', target, 'text-navy-900'],
    [doneLabel, p.done, 'text-emerald-700'],
    ['Pending', pending, 'text-sky-700'],
  ]
  return (
    <Card title={title} period={`${label} · ${u}`} right={k === 'ho' && <HoTarget t={s.hoTarget} months={months} />}>
      <div className="grid grid-cols-3 divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
        {stats.map(([l, recs, tone], i) => (
          <div key={l} className={`min-w-0 px-2.5 py-1.5 ${i === 0 ? 'bg-slate-50' : ''}`}>
            <p className="flex items-baseline justify-between gap-1"><span className="text-[11px] font-semibold text-slate-500">{l}</span><span className={`text-lg font-extrabold leading-tight tabular-nums ${tone}`}><Num recs={recs} title={`${title} · ${l} · ${label}`} zero="0" /></span></p>
            <TypeLine recs={recs} title={`${title} · ${l}`} types={s.siteTypes} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, pct)}%` }} /></div>
        <span className="text-xs font-semibold tabular-nums text-slate-600">{pct}% done</span>
        {p.missed.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700"><Num recs={p.missed} title={`${title} · expected date passed · ${label}`} /> past date</span>}
      </div>
      <div className="mt-2 overflow-hidden rounded-md border border-slate-200"><table className="w-full text-sm">
        <thead className="bg-slate-50"><tr className="divide-x divide-slate-200 border-b border-slate-200"><th className={THL}>{s.multi ? 'Month' : 'Week'}</th><th className={TH}>{k === 'ho' ? <>Target <br className="sm:hidden" />pipeline</> : 'Target'}</th><th className={TH}>Done</th><th className={TH}>Pending</th></tr></thead>
        <tbody className="divide-y divide-slate-200">{s.timeline.map(w => {
          const pend = [...w[k].pending, ...w[k].missed]
          return <tr key={w.key} className={`divide-x divide-slate-200 ${w.now ? 'bg-sky-50/70' : ''}`}>
            <td className="whitespace-nowrap px-2 py-1 text-[13px] text-slate-700">{w.label.replace(' · ', '  ')}{w.now && <span className="ml-1.5 rounded bg-sky-100 px-1 text-[10px] font-bold uppercase text-sky-700">now</span>}</td>
            <td className={`${TD} font-bold text-navy-900`}><Num recs={[...w[k].done, ...pend]} title={`${title} target · ${w.label}`} zero="–" /></td>
            <td className={`${TD} text-emerald-700`}><Num recs={w[k].done} title={`${doneLabel} · ${w.label}`} zero="–" /></td>
            <td className={`${TD} ${w[k].missed.length ? 'font-semibold text-red-600' : 'text-sky-700'}`}><Num recs={pend} title={`${title} pending · ${w.label}`} zero="–" /></td>
          </tr>
        })}</tbody>
      </table></div>
      {(earlier.length > 0 || s[k].nodate.length > 0) && <div className="mt-auto flex flex-wrap gap-1.5 pt-2 text-[11px]">
        {earlier.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700"><Num recs={earlier} title={`Expected ${what} before ${label}, not done`} className="font-bold" /> overdue from earlier months</span>}
        {s[k].nodate.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600"><Num recs={s[k].nodate} title={`No expected ${what} date`} className="font-bold" /> with no expected date</span>}
      </div>}
    </Card>
  )
}

/** Deals (not leads) added in the months picked, by the stage they are at now. Dropped never counts. */
function DealsTile({ s, label }) {
  const recs = s.period.deals
  const at = keys => recs.filter(r => keys.includes(s.stageKey[r.deal.stage_id]))
  const rows = [
    ...PIPE_STAGES.map(([l, keys]) => [l, at(keys)]),
    ['Handover done', recs.filter(r => r.deal.stage_category === 'approved' && keys6(s, r))],
    ['Energized', recs.filter(r => r.deal.stage_category === 'live'), 'text-emerald-700'],
    ['On hold', recs.filter(r => r.deal.stage_category === 'hold'), 'text-amber-700'],
  ].filter(([, x]) => x.length)
  const { unit } = useDash()
  const types = TYPES.filter(([t]) => s.siteTypes.includes(t))
  const regionOf = r => r.deal.region || 'Not set'
  const regionRows = [...REGIONS, 'Not set'].map(g => [g, recs.filter(r => regionOf(r) === g)]).filter(([, x]) => x.length)
  return (
    <Card title="New deals" period={`${label} · stage now`} big={<Num recs={recs} title={`New deals · ${label}`} zero="0" />} bigLabel={unit === 'qis' ? 'QIS' : 'sites'}>
      {rows.length ? <>
        <DealsTable first="Stage" rows={rows} types={types} />
        <DealsTable first="Region" rows={regionRows} types={types} className="mt-2" />
      </> : <p className="py-6 text-center text-sm text-slate-400">No new deals in {label}</p>}
      <p className="mt-auto pt-2 text-[11px] text-slate-400">Deals added in {label}{unit === 'qis' && recs.length ? ` · ${countSites(recs)} sites` : ''} · dropped not counted</p>
    </Card>
  )
}

function DealsTable({ first, rows, types, className = '' }) {
  return (
        <div className={`overflow-hidden rounded-md border border-slate-200 ${className}`}><table className="w-full text-sm">
          <thead className="bg-slate-50"><tr className="divide-x divide-slate-200 border-b border-slate-200"><th className={THL}>{first}</th>{types.map(([t, short]) => <th key={t} className={TH}><span className="inline-flex items-center gap-1"><Dot t={t} />{short}</span></th>)}<th className={TH}>Total</th></tr></thead>
          <tbody className="divide-y divide-slate-200">{rows.map(([l, x, tone = '']) => (
            <tr key={l} className="divide-x divide-slate-200">
              <td className={`px-2 py-1 text-[13px] ${tone || 'text-slate-700'}`}>{l}</td>
              {types.map(([t]) => <td key={t} className={`${TD} text-slate-600`}><Num recs={ofType(x, t)} title={`New deals · ${l} · ${t}`} zero="–" /></td>)}
              <td className={`${TD} font-bold ${tone || 'text-navy-900'}`}><Num recs={x} title={`New deals · ${l}`} zero="–" /></td>
            </tr>
          ))}</tbody>
        </table></div>
  )
}
const keys6 = (s, r) => s.stageKey[r.deal.stage_id] === 'ho_done'

export function MonthTiles({ s, label, months, till }) {
  return (
    <div className="grid gap-3 xl:grid-cols-3">
      <FlowTile s={s} k="ho" title="Handover" doneLabel="Handed over" label={label} months={months} till={till} />
      <FlowTile s={s} k="en" title="Energization" doneLabel="Energized" label={label} months={months} till={till} />
      <DealsTile s={s} label={label} />
    </div>
  )
}
