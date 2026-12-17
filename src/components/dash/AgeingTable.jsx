import { AGE_BUCKETS } from '../../lib/summary'
import { EDGE, Num, Section, TD, TH } from './bits'

/** Days every open site has been in its current stage. */
export default function AgeingTable({ s }) {
  const all = s.ageStages
  const tone = ['', '', 'text-amber-700 font-semibold', 'text-orange-700 font-semibold', 'text-red-600 font-bold']
  return (
    <Section title="How long sites have been in their stage">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead><tr className="border-b border-slate-200"><th className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">Stage</th>{AGE_BUCKETS.map(([l], i) => <th key={l} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>)}<th className={`${TH} ${EDGE}`}>Total</th><th className={TH}>Avg days</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {all.map(x => (
              <tr key={x.id}><td className="whitespace-nowrap px-4 py-1.5 font-semibold text-slate-800"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: x.color }} />{x.name}</td>
                {x.cells.map((c, i) => <td key={i} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={c} title={`${x.name} · ${AGE_BUCKETS[i][0]}${i ? ' days' : ''}`} className={tone[i]} /></td>)}
                <td className={`${TD} ${EDGE} font-bold`}><Num recs={x.recs} title={`${x.name} · all open sites`} /></td><td className={`${TD} text-slate-600`}>{x.avg}</td></tr>
            ))}
            {!all.length && <tr><td colSpan={8} className="py-6 text-center text-slate-400">No open sites.</td></tr>}
          </tbody>
          {all.length > 0 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-4 py-2">Total</td>{AGE_BUCKETS.map(([l], i) => <td key={l} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={all.flatMap(x => x.cells[i])} title={`All stages · ${l}${i ? ' days' : ''}`} /></td>)}<td className={`${TD} ${EDGE}`}><Num recs={all.flatMap(x => x.recs)} title="All open sites" /></td><td /></tr></tfoot>}
        </table>
      </div>
    </Section>
  )
}
