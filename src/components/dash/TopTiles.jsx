// The top of the Dashboard: a whole-network snapshot that no filter touches, then the month tiles that follow the filters.
import { Link } from 'react-router-dom'
import { Num, useDash } from './bits'
import { PIPE_STAGES, sumQis, countSites } from '../../lib/summary'
import { fmtNum } from '../../lib/format'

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

/** One whole-network number with its FRN / PVT / SPP split, and SPP split again by partner. */
function SnapTile({ label, recs, tone = 'text-navy-900', sub }) {
  const spp = ofType(recs, 'SPP')
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className={`text-2xl font-extrabold ${tone}`}><Num recs={recs} title={`${label} · till today`} zero="0" /></p>
      <div className="mt-1.5 grid grid-cols-3 gap-1 border-t border-slate-100 pt-1.5 text-center">
        {TYPES.map(([t, s]) => <div key={t}><p className="text-[10px] font-bold uppercase text-slate-400">{s}</p><p className="text-sm font-bold text-slate-800"><Num recs={ofType(recs, t)} title={`${label} · ${t}`} zero="0" /></p></div>)}
      </div>
      {spp.length > 0 && <p className="mt-1 rounded bg-slate-50 px-1.5 py-0.5 text-center text-[11px] text-slate-500">SPP: {SPP_GROUPS.map((g, i) => <span key={g}>{i > 0 && ' · '}{g} <b className="text-slate-700"><Num recs={spp.filter(r => sppGroup(r) === g)} title={`${label} · SPP · ${g}`} zero="0" /></b></span>)}</p>}
      {sub && <p className="mt-1 text-xs">{sub}</p>}
    </div>
  )
}

/** Till today, whole network. Not affected by the filters below. */
export function Snapshot({ all }) {
  return (
    <section className="rounded-2xl bg-slate-100 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Till today · whole network <span className="font-normal normal-case tracking-normal">· the filters below don't change these</span></p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <SnapTile label="Energized" recs={all.energized} tone="text-emerald-700" />
        <SnapTile label="Handed over, not live" recs={all.awaiting} sub={<Link to="/app/deployment" className="font-semibold text-brand-700 hover:underline">Track in Deployment</Link>} />
        <SnapTile label="Open pipeline" recs={all.open} />
        <SnapTile label="On hold" recs={all.hold} tone="text-amber-700" />
      </div>
    </section>
  )
}

const TH = 'whitespace-nowrap px-1.5 py-1 text-right text-[11px] font-semibold text-slate-500'
const TD = 'whitespace-nowrap px-1.5 py-1 text-right'

/** Rows × Total / FRN / PVT / SPP, every cell clickable. */
function SplitTable({ rows, title, types }) {
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b border-slate-100"><th className={`${TH} text-left`} /><th className={TH}>Total</th>{TYPES.filter(([t]) => types.includes(t)).map(([t, s]) => <th key={t} className={TH}>{s}</th>)}</tr></thead>
      <tbody>{rows.map(([label, recs, tone = '', note]) => (
        <tr key={label} className="border-b border-slate-50 last:border-0">
          <td className="py-1 pr-1 text-xs font-semibold text-slate-700">{label}{note && <span className="block text-[10px] font-normal text-slate-400">{note}</span>}</td>
          <td className={`${TD} font-extrabold ${tone}`}><Num recs={recs} title={`${title} · ${label}`} zero="0" /></td>
          {TYPES.filter(([t]) => types.includes(t)).map(([t]) => <td key={t} className={`${TD} ${tone}`}><Num recs={ofType(recs, t)} title={`${title} · ${label} · ${t}`} /></td>)}
        </tr>
      ))}</tbody>
    </table>
  )
}

const Card = ({ title, big, bigTone, bigLabel, children }) => (
  <div className="card flex flex-col p-4">
    <div className="mb-2 flex items-baseline justify-between gap-2"><h3 className="font-bold text-navy-900">{title}</h3>{big !== undefined && <p className="text-right"><span className={`text-2xl font-extrabold ${bigTone}`}>{big}</span><span className="ml-1 text-xs text-slate-500">{bigLabel}</span></p>}</div>
    {children}
  </div>
)

/** Handover or energization in the months picked: target = done + still to do; week by week (or month by month) below. */
function FlowTile({ s, k, title, doneLabel, label, months, till }) {
  const p = s.period[k]
  const pending = [...p.pending, ...p.missed], target = [...p.done, ...pending]
  const earlier = !till && months.includes(s.cur) ? s[k].missed.filter(r => r.day < months[0]) : []
  const what = k === 'ho' ? 'handover' : 'energization'
  const { unit } = useDash(), u = unit === 'qis' ? 'QIS' : 'sites'
  return (
    <Card title={`${title} · ${label}`} big={<Num recs={target} title={`${title} target · ${label}`} zero="0" />} bigTone="text-navy-900" bigLabel={`${u} ${till ? 'done + overdue' : 'target'}`}>
      <SplitTable title={title} types={s.siteTypes} rows={[
        [till ? 'Done + overdue' : 'Target', target, 'text-navy-900'],
        [doneLabel, p.done, 'text-emerald-700'],
        ['Pending', pending, 'text-sky-700', p.missed.length ? <><Num recs={p.missed} title={`${title} · expected date passed · ${label}`} className="font-semibold text-red-600" /> past expected date</> : null],
      ]} />
      <p className="mt-3 mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{s.multi ? 'Month by month' : 'Week by week'}</p>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-slate-100"><th className={`${TH} text-left`} /><th className={TH}>Target</th><th className={TH}>Done</th><th className={TH}>Pending</th></tr></thead>
        <tbody>{s.timeline.map(w => {
          const pend = [...w[k].pending, ...w[k].missed]
          return <tr key={w.key} className={`border-b border-slate-50 last:border-0 ${w.now ? 'bg-sky-50/60' : ''}`}>
            <td className="py-1 pr-1 text-xs text-slate-600">{w.label}{w.now && <span className="ml-1 text-[10px] font-bold text-sky-700">now</span>}</td>
            <td className={`${TD} font-bold`}><Num recs={[...w[k].done, ...pend]} title={`${title} target · ${w.label}`} /></td>
            <td className={`${TD} text-emerald-700`}><Num recs={w[k].done} title={`${doneLabel} · ${w.label}`} /></td>
            <td className={`${TD} ${w[k].missed.length ? 'text-red-600' : 'text-sky-700'}`}><Num recs={pend} title={`${title} pending · ${w.label}`} /></td>
          </tr>
        })}</tbody>
      </table>
      {(earlier.length > 0 || s[k].nodate.length > 0) && <p className="mt-auto pt-2 text-xs text-slate-500">
        {earlier.length > 0 && <span className="mr-3"><Num recs={earlier} title={`Expected ${what} before ${label}, not done`} className="font-semibold text-red-600" /> overdue from earlier months</span>}
        {s[k].nodate.length > 0 && <span><Num recs={s[k].nodate} title={`No expected ${what} date`} className="font-semibold text-slate-700" /> with no expected date</span>}
      </p>}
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
    ['On hold', s.hold.filter(isDeal), 'text-amber-700'],
  ].filter(([, recs]) => recs.length)
  const all = rows.flatMap(([, r]) => r)
  const { unit } = useDash()
  return (
    <Card title="Deals by stage, now" big={<Num recs={all} title="Deals · all stages" zero="0" />} bigTone="text-navy-900" bigLabel={unit === 'qis' ? 'QIS in deals' : 'deal sites'}>
      {rows.length ? <SplitTable title="Deals" types={s.siteTypes} rows={rows} /> : <p className="py-6 text-center text-sm text-slate-400">No deals for these filters</p>}
      <p className="mt-auto pt-2 text-xs text-slate-500"><Num recs={s.period.deals} title={`New deals added · ${label}`} className="font-semibold text-slate-800" zero="0" /> new deals added in {label}{unit === 'qis' && all.length ? ` · ${countSites(all)} sites, ${fmtNum(sumQis(all))} QIS in all` : ''}. Dropped and energized are not counted.</p>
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
