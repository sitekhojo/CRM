import { Fragment } from 'react'
import { EDGE, Num, TD, TH, TONE } from './bits'

const STATES = [['done', 'Done'], ['pending', 'Pending'], ['missed', 'Missed']]
const GROUPS = [['ho', 'Handover'], ['en', 'Energization']]

/** One row per month (or per week of a single month): handovers, energizations and what was added. */
export default function PeriodTable({ s, label }) {
  const cells = (r, who) => (
    <>
      {GROUPS.map(([g, gl]) => STATES.map(([k, l], i) => <td key={g + k} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={r[g][k]} title={`${gl} ${l.toLowerCase()} · ${who}`} className={TONE[k]} /></td>))}
      <td className={`${TD} ${EDGE}`}><Num recs={r.leads} title={`Leads added · ${who}`} /></td>
      <td className={TD}><Num recs={r.deals} title={`Deals added · ${who}`} /></td>
    </>
  )
  const head = `px-2 pt-2 text-center text-xs font-bold text-navy-900 ${EDGE}`
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr><th /><th className={head} colSpan={3}>Handover</th><th className={head} colSpan={3}>Energization</th><th className={head} colSpan={2}>Added</th></tr>
          <tr className="border-b border-slate-200"><th className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">{s.months.length > 1 ? 'Month' : 'Week'}</th>
            {GROUPS.map(([g]) => <Fragment key={g}>{STATES.map(([k, l], i) => <th key={k} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>)}</Fragment>)}
            <th className={`${TH} ${EDGE}`}>Leads</th><th className={TH}>Deals</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {s.timeline.map(r => (
            <tr key={r.key} className={r.now ? 'bg-sky-50/60' : ''}>
              <td className="whitespace-nowrap px-4 py-1.5 font-semibold text-slate-800">{r.label}{r.now && <span className="ml-2 text-xs font-semibold text-sky-700">now</span>}</td>{cells(r, r.label)}
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-4 py-2">Total</td>{cells(s.period, label)}</tr></tfoot>
      </table>
    </div>
  )
}
