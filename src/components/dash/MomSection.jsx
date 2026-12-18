// Month-on-month handovers and energisations against target, by city group, with the overdue sites and who owns them.
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { addMonths, monthName } from '../../lib/months'
import { FY_TARGETS, countSites, sumQis } from '../../lib/summary'
import { fmtNum } from '../../lib/format'
import { Num, PlusBox, Section, useDash, useTypeTicks } from './bits'
import { SiteTypeChip } from '../Forecast'
import EditCell from '../EditCell'

const MAIN = ['Bengaluru', 'Hyderabad', 'Chennai', 'Mumbai', 'Pune']
const NCR = ['Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad']
const SHORT = { Bengaluru: 'BLR', Hyderabad: 'HYD' }
const daysLate = (d, today) => Math.round((new Date(today + 'T12:00:00Z') - new Date(d + 'T12:00:00Z')) / 864e5)

const TH = 'whitespace-nowrap px-2 py-1.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500'
const TD = 'whitespace-nowrap px-2 py-1.5 text-right tabular-nums'
const LINE = 'border-l border-slate-200'

/** City groups: five big cities, NCR (+ its cities) and Others (+ the rest), each a test on the city name. */
function groupsFor(cities) {
  const rest = [...new Set(cities)].filter(c => !MAIN.includes(c) && !NCR.includes(c)).sort()
  return [
    ...MAIN.map(c => ({ key: c, label: c, test: x => x === c, fixed: true })),
    { key: 'NCR', label: 'NCR', test: x => NCR.includes(x), fixed: true, kids: NCR.map(c => ({ key: c, label: c, test: x => x === c })) },
    { key: 'Others', label: 'Others', test: x => rest.includes(x), kids: rest.map(c => ({ key: c, label: c, test: x => x === c })) },
  ]
}

/**
 * One milestone, month by month. Target of a month = done in it + still open with the committed date in it.
 * Missed = open sites whose committed date has passed, whatever month it was in. It should be zero.
 */
function MomTable({ s: page, k, title, doneLabel, what }) {
  const [s, ticks] = useTypeTicks(page, `mom:${k}`)
  const { unit } = useDash()
  const [open, setOpen] = useState({})
  const [late, setLate] = useState(null) // { label, test } — the list is rebuilt from the latest data, so a changed date drops out
  const today = s.today
  const fyEnd = `${+s.fyStart.slice(0, 4) + 1}-03`
  const months = [-3, -2, -1, 0, 1, 2, 3].map(i => addMonths(s.cur, i)).filter(m => m <= fyEnd)
  // Next FY as one column, with its first three months on +
  const nx = { from: addMonths(fyEnd, 1), to: addMonths(fyEnd, 12), label: `FY${String(+fyEnd.slice(2, 4) + 1).padStart(2, '0')}` }
  const nxMonths = [1, 2, 3].map(i => addMonths(fyEnd, i))
  const [fyOpen, setFyOpen] = useState(false)
  const done = s[k].done, todo = [...s[k].pending, ...s[k].missed], missed = s[k].missed
  const groups = groupsFor([...done, ...todo].map(r => r.city))
  const fy = k === 'en' && s.targetsOn && unit === 'qis'
  const month = (recs, m) => recs.filter(r => String(r.day).slice(0, 7) === m)
  const span = (recs, a, b) => recs.filter(r => { const m = String(r.day).slice(0, 7); return m >= a && m <= b })

  const cells = (g, who) => {
    const d = done.filter(r => g.test(r.city)), t = todo.filter(r => g.test(r.city)), x = missed.filter(r => g.test(r.city))
    const target = fy ? Object.entries(FY_TARGETS).filter(([c]) => g.test(c)).reduce((a, [, n]) => a + n, 0) : 0
    const live = fy ? s.energized.filter(r => g.test(r.city)) : []
    return <>
      {fy && <><td className={`${TD} ${LINE} text-slate-500`}>{target ? fmtNum(target) : '–'}</td>
        <td className={TD}><Num recs={live} title={`Energized till today · ${who}`} zero="–" /></td>
        <td className={`${TD} text-xs font-semibold ${target && sumQis(live) >= target ? 'text-emerald-700' : 'text-slate-500'}`}>{target ? `${Math.round((100 * sumQis(live)) / target)}%` : ''}</td></>}
      {months.map(m => {
        const md = month(d, m), mt = [...md, ...month(t, m)]
        const past = m < s.cur, now = m === s.cur, future = m > s.cur
        const val = recs => (unit === 'qis' ? sumQis(recs) : countSites(recs))
        const tone = !mt.length ? '' : future ? 'text-slate-400' : val(md) >= val(mt) - 1e-6 ? 'text-emerald-700' : past ? 'text-red-600' : 'text-sky-700'
        return <Fragment key={m}>
          <td className={`${TD} ${LINE} ${now ? 'bg-sky-50/60' : ''} font-semibold text-navy-900`}><Num recs={mt} title={`${title} target · ${who} · ${monthName(m)}`} zero="–" /></td>
          <td className={`${TD} ${now ? 'bg-sky-50/60' : ''} ${tone}`}>{future ? <span className="text-slate-300">·</span> : <Num recs={md} title={`${doneLabel} · ${who} · ${monthName(m)}`} zero="–" />}</td>
        </Fragment>
      })}
      <td className={`${TD} ${LINE} bg-violet-50/50 font-semibold text-violet-900`}><Num recs={span([...d, ...t], nx.from, nx.to)} title={`${title} · ${nx.label} (Apr–Mar) · ${who}`} zero="–" /></td>
      {fyOpen && nxMonths.map(m => <td key={m} className={`${TD} bg-violet-50/30 text-violet-800`}><Num recs={month([...d, ...t], m)} title={`${title} target · ${who} · ${monthName(m)}`} zero="–" /></td>)}
      <td className={`${TD} ${LINE} ${x.length ? 'bg-red-50' : ''}`}>{x.length
        ? <button type="button" onClick={e => { e.stopPropagation(); setLate(l => (l?.label === who ? null : { label: who, test: g.test })) }} className={`rounded px-1.5 font-extrabold text-red-700 hover:bg-red-100 ${late?.label === who ? 'ring-2 ring-red-400' : ''}`}>{fmtNum(unit === 'qis' ? sumQis(x) : countSites(x))}</button>
        : <span className="text-xs font-semibold text-emerald-600">0</span>}</td>
    </>
  }
  const shown = groups.filter(g => g.fixed || [...done, ...todo].some(r => g.test(r.city)))
  const all = { test: () => true }
  return (
    <Section title={title} note={`${unit === 'qis' ? 'QIS' : 'Sites'} · target vs actual by month · deadline missed should be 0`} right={ticks}>
      <div className="overflow-x-auto"><table className="min-w-full text-sm">
        <thead>
          <tr className="bg-slate-50">
            <th rowSpan={2} className="px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">City</th>
            {fy && <th colSpan={3} className={`${TH} ${LINE} text-center`}>FY26-27 exit</th>}
            {months.map(m => <th key={m} colSpan={2} className={`${TH} ${LINE} text-center ${m === s.cur ? 'bg-sky-100 text-sky-800' : ''}`}>{monthName(m)}{m === s.cur && ' · now'}</th>)}
            <th colSpan={fyOpen ? 4 : 1} className={`${TH} ${LINE} bg-violet-50 text-center text-violet-800`}><button type="button" aria-expanded={fyOpen} onClick={() => setFyOpen(o => !o)} className="inline-flex items-center hover:text-violet-950"><PlusBox open={fyOpen} />{nx.label}</button></th>
            <th rowSpan={2} className={`${TH} ${LINE} bg-red-50 text-red-700`}>Deadline<br />missed</th>
          </tr>
          <tr className="border-b border-slate-200 bg-slate-50">
            {fy && <><th className={`${TH} ${LINE}`}>Target</th><th className={TH}>Live</th><th className={TH}>%</th></>}
            {months.map(m => <Fragment key={m}><th className={`${TH} ${LINE} ${m === s.cur ? 'bg-sky-100' : ''}`}>Tgt</th><th className={`${TH} ${m === s.cur ? 'bg-sky-100' : ''}`}>{m > s.cur ? '' : 'Act'}</th></Fragment>)}
            <th className={`${TH} ${LINE} bg-violet-50`}>Tgt</th>
            {fyOpen && nxMonths.map(m => <th key={m} className={`${TH} bg-violet-50`}>{monthName(m, { month: 'short' })}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map(g => <Fragment key={g.key}>
            <tr className={g.kids ? 'cursor-pointer hover:bg-slate-50' : ''} onClick={g.kids ? () => setOpen(o => ({ ...o, [g.key]: !o[g.key] })) : undefined}>
              <td className="whitespace-nowrap px-3 py-1.5 font-semibold text-slate-900">{g.kids && <PlusBox open={open[g.key]} />}{g.label}{SHORT[g.label] && <span className="ml-1 text-xs font-normal text-slate-400">{SHORT[g.label]}</span>}</td>
              {cells(g, g.label)}
            </tr>
            {g.kids && open[g.key] && g.kids.filter(c => [...done, ...todo].some(r => c.test(r.city))).map(c => <tr key={c.key} className="bg-slate-50/50 text-[13px]"><td className="whitespace-nowrap py-1 pl-9 pr-3 text-slate-600">{c.label}</td>{cells(c, c.label)}</tr>)}
          </Fragment>)}
        </tbody>
        <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-3 py-1.5">Total</td>{cells(all, 'All cities')}</tr></tfoot>
      </table></div>
      <p className="border-t border-slate-100 px-4 py-1.5 text-[11px] text-slate-500">Tgt = done in the month + still open with the committed {what} date in it. <span className="text-emerald-700">Green</span> = target met, <span className="text-red-600">red</span> = month closed short. Click a red deadline-missed number for the sites and owners.</p>
      {late && <LateList title={title} what={what} field={k === 'ho' ? 'expected_ho' : 'expected_en'} late={{ ...late, recs: missed.filter(r => late.test(r.city)) }} today={today} onClose={() => setLate(null)} />}
    </Section>
  )
}

/** The overdue sites behind a deadline-missed number, grouped by owner so it's clear who has to act. */
function LateList({ title, what, field, late, today, onClose }) {
  const [who, setWho] = useState('')
  const { reload } = useDash()
  const owner = r => r.deal.owner || 'No owner'
  const by = Object.entries(late.recs.reduce((o, r) => { (o[owner(r)] ||= []).push(r); return o }, {})).sort((a, b) => b[1].length - a[1].length)
  const rows = late.recs.filter(r => !who || owner(r) === who).sort((a, b) => owner(a).localeCompare(owner(b)) || String(a.day).localeCompare(String(b.day)))
  return (
    <div className="border-t-2 border-red-200 bg-red-50/30 px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {!late.recs.length && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">All cleared</span>}
        <h3 className="text-sm font-bold text-red-800">{title} · deadline missed · {late.label} · {countSites(late.recs)} sites, {fmtNum(sumQis(late.recs))} QIS</h3>
        <button className="ml-auto text-xs font-semibold text-slate-600 underline" onClick={onClose}>Close</button>
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5 text-xs">
        <span className="py-1 font-semibold text-slate-500">By owner:</span>
        {by.map(([o, xs]) => <button key={o} type="button" aria-pressed={who === o} onClick={() => setWho(w => (w === o ? '' : o))} className={`rounded-full border px-2 py-0.5 ${who === o ? 'border-red-700 bg-red-700 text-white' : 'border-red-200 bg-white text-red-800 hover:bg-red-50'}`}>{o} <b>{xs.length}</b></button>)}
      </div>
      <div className="max-h-80 overflow-auto rounded-md border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50"><tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {['Owner', 'Site', 'City', 'Type', 'QIS', `Committed ${what}`, 'Days late', 'Stage now'].map(h => <th key={h} className={`whitespace-nowrap px-2 py-1.5 ${['QIS', 'Days late'].includes(h) ? 'text-right' : ''}`}>{h}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map(r => (
            <tr key={r.site} className="hover:bg-slate-50">
              <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-slate-800">{owner(r)}{r.deal.region && <span className="ml-1 text-[11px] font-normal text-slate-400">{r.deal.region}</span>}</td>
              <td className="max-w-[280px] truncate px-2 py-1.5"><Link to={`/app/deals/${r.deal.id}`} className="font-semibold text-brand-700 hover:underline">{r.deal.name}</Link></td>
              <td className="whitespace-nowrap px-2 py-1.5">{r.city}</td>
              <td className="px-2 py-1.5"><SiteTypeChip t={r.type} /></td>
              <td className="px-2 py-1.5 text-right tabular-nums">{fmtNum(r.qis)}</td>
              <td className="whitespace-nowrap px-2 py-1.5"><EditCell deal={r.deal} field={field} label={`Committed ${what} date`} onChanged={reload} /></td>
              <td className="px-2 py-1.5 text-right font-bold tabular-nums text-red-700">{daysLate(r.day, today)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-slate-600">{r.deal.stage_name}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] text-slate-500">Click a committed date to change it. A new date in the future takes the site off this list.</p>
    </div>
  )
}

export default function MomSection({ s }) {
  return <>
    <MomTable s={s} k="ho" title="Handover MoM" doneLabel="Handed over" what="handover" />
    <MomTable s={s} k="en" title="Energisation MoM" doneLabel="Energized" what="energisation" />
  </>
}
