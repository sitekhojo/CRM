// The top of the Dashboard: a whole-network snapshot that no filter touches, then the month tiles that follow the filters.
import { Link } from 'react-router-dom'
import { Num, useDash } from './bits'
import { PIPE_STAGES, sumQis, countSites } from '../../lib/summary'

export const TYPES = [['Franchise', 'FRN'], ['Private', 'PVT'], ['SPP', 'SPP']]
const ofType = (recs, t) => recs.filter(r => r.type === t)

/** SPP partner group, from the partner set on the site or, for tracker stations, the station code (_IOC_, _IRS_). */
export function sppGroup(r) {
  const acct = String(r.deal?.extra?.spp_account || ''), name = String(r.name || r.deal?.name || '')
  if (/iocl|indian oil/i.test(acct) || /(^|_)IOC(_|L)|iocl|indian oil/i.test(name)) return 'IOCL'
  if (/rail/i.test(acct) || /(^|_)IRS_|railway/i.test(name)) return 'Railways'
  return 'Others'
}
const SPP_GROUPS = ['IOCL', 'Railways', 'Others']

const TYPE_STYLE = { Franchise: 'text-indigo-700', Private: 'text-teal-700', SPP: 'text-orange-700' }
const TYPE_DOT = { Franchise: 'bg-indigo-500', Private: 'bg-teal-500', SPP: 'bg-orange-500' }
const Dot = ({ t }) => <span className={`inline-block h-2 w-2 rounded-full ${TYPE_DOT[t]}`} />

/** One whole-network number with its FRN / PVT / SPP split, and SPP split again by partner. */
function SnapTile({ label, recs, tone = 'text-navy-900', accent, sub }) {
  const spp = ofType(recs, 'SPP')
  return (
    <div className="flex flex-col px-5 py-4">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><span className={`h-3 w-1 rounded-full ${accent}`} />{label}</p>
      <p className={`mt-1 text-3xl font-extrabold tabular-nums ${tone}`}><Num recs={recs} title={`${label} · till today`} zero="0" /></p>
      <dl className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 text-sm">
        {TYPES.map(([t, short]) => (
          <div key={t}>
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <dt className="flex items-center gap-1.5 text-slate-600"><Dot t={t} />{short}</dt>
              <dd className="font-bold tabular-nums text-slate-900"><Num recs={ofType(recs, t)} title={`${label} · ${t}`} zero="0" /></dd>
            </div>
            {t === 'SPP' && spp.length > 0 && (
              <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                {SPP_GROUPS.map(g => <span key={g} className="px-1 py-1">{g}<br /><b className="tabular-nums text-slate-700"><Num recs={spp.filter(r => sppGroup(r) === g)} title={`${label} · SPP · ${g}`} zero="0" /></b></span>)}
              </div>
            )}
          </div>
        ))}
      </dl>
      {sub && <p className="mt-auto pt-3 text-xs">{sub}</p>}
    </div>
  )
}

/** Till today, whole network. Not affected by the filters below. */
export function Snapshot({ all }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
        <h2 className="text-sm font-bold text-navy-900">Till today · whole network</h2>
        <span className="text-xs text-slate-500">Fixed totals, the filters below don't change them</span>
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

const THB = 'whitespace-nowrap py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400'
const TH = `${THB} px-3 text-right`, THL = `${THB} px-3 text-left`
const TD = 'whitespace-nowrap px-3 py-1.5 text-right tabular-nums'

/** A tile: title and month on the left, the headline number on the right. */
const Card = ({ title, period, big, bigLabel, children }) => (
  <section className="card flex flex-col overflow-hidden">
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
      <div><h3 className="text-base font-bold text-navy-900">{title}</h3>{period && <p className="text-xs text-slate-500">{period}</p>}</div>
      {big !== undefined && <div className="text-right"><p className="text-3xl font-extrabold leading-none tabular-nums text-navy-900">{big}</p><p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{bigLabel}</p></div>}
    </div>
    <div className="flex flex-1 flex-col px-5 py-4">{children}</div>
  </section>
)

/** Small FRN · PVT · SPP line under a number. */
const TypeLine = ({ recs, title, types }) => (
  <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
    {TYPES.filter(([t]) => types.includes(t)).map(([t, short]) => <span key={t} className="inline-flex items-center gap-1"><Dot t={t} />{short} <b className="tabular-nums text-slate-700"><Num recs={ofType(recs, t)} title={`${title} · ${t}`} zero="0" /></b></span>)}
  </p>
)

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
    [till ? 'Done + overdue' : 'Target', target, 'text-navy-900'],
    [doneLabel, p.done, 'text-emerald-700'],
    ['Pending', pending, 'text-sky-700'],
  ]
  return (
    <Card title={title} period={`${label} · ${u}`}>
      <div className="grid grid-cols-3 divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
        {stats.map(([l, recs, tone], i) => (
          <div key={l} className={`min-w-0 px-3 py-2.5 ${i === 0 ? 'bg-slate-50' : ''}`}>
            <p className="text-xs font-semibold text-slate-500">{l}</p>
            <p className={`text-2xl font-extrabold tabular-nums ${tone}`}><Num recs={recs} title={`${title} · ${l} · ${label}`} zero="0" /></p>
            <TypeLine recs={recs} title={`${title} · ${l}`} types={s.siteTypes} />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, pct)}%` }} /></div>
        <span className="text-xs font-semibold tabular-nums text-slate-600">{pct}% done</span>
        {p.missed.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700"><Num recs={p.missed} title={`${title} · expected date passed · ${label}`} /> past date</span>}
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border border-slate-200"><table className="w-full text-sm">
        <thead className="bg-slate-50"><tr className="divide-x divide-slate-200 border-b border-slate-200"><th className={THL}>{s.multi ? 'Month' : 'Week'}</th><th className={TH}>Target</th><th className={TH}>Done</th><th className={TH}>Pending</th></tr></thead>
        <tbody className="divide-y divide-slate-200">{s.timeline.map(w => {
          const pend = [...w[k].pending, ...w[k].missed]
          return <tr key={w.key} className={`divide-x divide-slate-200 ${w.now ? 'bg-sky-50/70' : ''}`}>
            <td className="whitespace-nowrap px-3 py-1.5 text-slate-700">{w.label.replace(' · ', '  ')}{w.now && <span className="ml-1.5 rounded bg-sky-100 px-1 text-[10px] font-bold uppercase text-sky-700">now</span>}</td>
            <td className={`${TD} font-bold text-navy-900`}><Num recs={[...w[k].done, ...pend]} title={`${title} target · ${w.label}`} zero="–" /></td>
            <td className={`${TD} text-emerald-700`}><Num recs={w[k].done} title={`${doneLabel} · ${w.label}`} zero="–" /></td>
            <td className={`${TD} ${w[k].missed.length ? 'font-semibold text-red-600' : 'text-sky-700'}`}><Num recs={pend} title={`${title} pending · ${w.label}`} zero="–" /></td>
          </tr>
        })}</tbody>
      </table></div>
      {(earlier.length > 0 || s[k].nodate.length > 0) && <div className="mt-auto flex flex-wrap gap-2 pt-3 text-xs">
        {earlier.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700"><Num recs={earlier} title={`Expected ${what} before ${label}, not done`} className="font-bold" /> overdue from earlier months</span>}
        {s[k].nodate.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600"><Num recs={s[k].nodate} title={`No expected ${what} date`} className="font-bold" /> with no expected date</span>}
      </div>}
    </Card>
  )
}

/** Deals (not leads) by the stage they're at now. Dropped and energized are left out. */
function DealsTile({ s, label }) {
  const isDeal = r => r.deal.record_type !== 'lead'
  const open = s.open.filter(isDeal)
  const rows = [
    ...PIPE_STAGES.map(([l, keys]) => [l, open.filter(r => keys.includes(s.stageKey[r.deal.stage_id]))]),
    ['Handover done', s.awaiting.filter(isDeal)],
    ['On hold', s.hold.filter(isDeal), true],
  ].filter(([, recs]) => recs.length)
  const all = rows.flatMap(([, r]) => r)
  const { unit } = useDash()
  const types = TYPES.filter(([t]) => s.siteTypes.includes(t))
  return (
    <Card title="Deals by stage" period="Where they are now" big={<Num recs={all} title="Deals · all stages" zero="0" />} bigLabel={unit === 'qis' ? 'QIS in deals' : 'deal sites'}>
      {rows.length ? (
        <div className="overflow-hidden rounded-lg border border-slate-200"><table className="w-full text-sm">
          <thead className="bg-slate-50"><tr className="divide-x divide-slate-200 border-b border-slate-200"><th className={THL}>Stage</th>{types.map(([t, short]) => <th key={t} className={TH}><span className="inline-flex items-center gap-1"><Dot t={t} />{short}</span></th>)}<th className={TH}>Total</th></tr></thead>
          <tbody className="divide-y divide-slate-200">{rows.map(([l, recs, hold]) => (
            <tr key={l} className="divide-x divide-slate-200">
              <td className={`px-3 py-1.5 ${hold ? 'text-amber-700' : 'text-slate-700'}`}>{l}</td>
              {types.map(([t]) => <td key={t} className={`${TD} text-slate-600`}><Num recs={ofType(recs, t)} title={`Deals · ${l} · ${t}`} zero="–" /></td>)}
              <td className={`${TD} font-bold ${hold ? 'text-amber-700' : 'text-navy-900'}`}><Num recs={recs} title={`Deals · ${l}`} zero="–" /></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="py-8 text-center text-sm text-slate-400">No deals for these filters</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-3 text-xs">
        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-800"><Num recs={s.period.deals} title={`New deals added · ${label}`} className="font-bold" zero="0" /> new deals in {label}</span>
        {unit === 'qis' && all.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600"><b>{countSites(all)}</b> sites</span>}
        <span className="px-1 py-0.5 text-slate-400">Dropped and energized not counted</span>
      </div>
    </Card>
  )
}

export function MonthTiles({ s, label, months, till }) {
  return (
    <div className="grid gap-3 xl:grid-cols-3">
      <FlowTile s={s} k="ho" title="Handover" doneLabel="Handed over" label={label} months={months} till={till} />
      <FlowTile s={s} k="en" title="Energization" doneLabel="Energized" label={label} months={months} till={till} />
      <DealsTile s={s} label={label} />
    </div>
  )
}
