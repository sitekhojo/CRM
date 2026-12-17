import { Fragment, useState } from 'react'
import { valueOf } from '../../lib/summary'
import { EDGE, Num, PlusBox, Section, TD, TH, useDash, useTypeTicks } from './bits'

const COLS = [['added', 'Added', 'text-slate-900'], ['ho', 'Handed over', 'font-bold text-emerald-700'], ['en', 'Energized', 'text-emerald-700'], ['dropped', 'Dropped', 'text-slate-500']]
const people = n => (Math.round(n * 10) / 10).toString()

/** Acquisition team by city; click a city for its people. */
export default function TeamTable({ s: page, label }) {
  const [s, ticks] = useTypeTicks(page, 'team', page.siteTypes.filter(t => t !== 'SPP'))
  const { unit } = useDash()
  const [open, setOpen] = useState({})
  const { teams, total, monthsElapsed } = s.team
  const per = (recs, n) => (n ? (valueOf(recs, unit) / n / monthsElapsed).toFixed(1) : '·')
  const cells = (r, who) => COLS.map(([k, l, c], i) => <td key={k} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={r[k]} title={`${l} · ${who} · ${label}`} className={c} /></td>)
  return (
    <Section title="Team productivity" note={`Acquisition team · ${label}`} right={ticks}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead><tr className="border-b border-slate-200"><th className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">Team</th><th className={TH} title="Zonal heads are split equally over the cities they cover">People</th>
            {COLS.map(([k, l], i) => <th key={k} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>)}<th className={`${TH} ${EDGE}`}>HO per person{monthsElapsed > 1 ? ' / month' : ''}</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {teams.map(t => (
              <Fragment key={t.base}>
                <tr className={t.people.length ? 'cursor-pointer hover:bg-slate-50' : ''} onClick={() => t.people.length && setOpen(o => ({ ...o, [t.base]: !o[t.base] }))}>
                  <td className="whitespace-nowrap px-4 py-1.5 font-semibold text-slate-900">{t.people.length > 0 && <PlusBox open={open[t.base]} />}{t.base}{t.region && <span className="ml-1.5 text-xs font-normal text-slate-400">{t.region}</span>}</td>
                  <td className={TD} title={[...t.members.map(x => x.name), ...t.heads.map(h => `${h} (part)`)].join(', ')}>{t.n ? people(t.n) : '·'}</td>{cells(t, t.base)}<td className={`${TD} ${EDGE} font-semibold`}>{per(t.ho, t.n)}</td>
                </tr>
                {open[t.base] && t.people.map(p => <tr key={p.name} className="bg-slate-50/70 text-[13px]"><td className="py-1 pl-10 pr-3 text-slate-700">{p.name}</td><td />{cells(p, p.name)}<td className={`${TD} ${EDGE}`}>{per(p.ho, 1)}</td></tr>)}
              </Fragment>
            ))}
            {!teams.length && <tr><td colSpan={7} className="py-6 text-center text-slate-400">No team for these filters.</td></tr>}
          </tbody>
          {teams.length > 0 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-4 py-2">Total</td><td className={TD}>{people(total.n)}</td>{cells(total, 'all teams')}<td className={`${TD} ${EDGE}`}>{per(total.ho, total.n)}</td></tr></tfoot>}
        </table>
      </div>
      <p className="px-4 py-2 text-xs text-slate-500">City rows count sites in that city. People count the sites they own.</p>
    </Section>
  )
}
