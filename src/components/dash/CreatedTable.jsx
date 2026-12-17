import { Fragment, useState } from 'react'
import { fmtNum } from '../../lib/format'
import { lastDay, monthName, monthsLabel, thisMonth } from '../../lib/months'
import { useSessionState } from '../../lib/session'
import { valueOf, weeksOf } from '../../lib/summary'
import MonthPicker from '../MonthPicker'
import { DashCtx, EDGE, Num, PlusBox, Switch, TD, TH, useDash, useTypeTicks } from './bits'

// [label, stage keys, site types that use it]
const STAGES = [
  ['Scouted', ['scouting', 'scouted']], ['Feasibility', ['deployment_feasibility'], 'acq'], ['LOI', ['loi_signed'], 'acq'], ['Agreement', ['agreement_signed'], 'acq'],
  ['CPT appr.', ['cpt_approved'], 'spp'], ['PESO appl.', ['peso_applied'], 'spp'], ['PESO appr.', ['peso_approved'], 'spp'],
  ['HO done', ['ho_done']], ['Energized', ['energized']], ['Hold', ['hold']],
]
const isLead = r => r.deal.record_type === 'lead'
const isDropped = r => r.deal.stage_category === 'dropped'

/** Leads and deals added in any months, by month or week on week, and the stage each one is in today. */
export default function CreatedTable({ s: page }) {
  const ctx = useDash()
  const [s, ticks, types] = useTypeTicks(page, 'created')
  const [months, setMonths] = useSessionState('dash:created:months', () => [thisMonth()])
  const [by, setBy] = useSessionState('dash:created:by', 'month')
  const [unit, setUnit] = useSessionState('dash:created:unit', 'sites')
  const [open, setOpen] = useState({})
  const weekly = by === 'week'
  const label = monthsLabel(months)

  const spans = (weekly ? months.flatMap(weeksOf) : months.map(m => ({ key: m, label: monthName(m, { month: 'long', year: 'numeric' }), from: m + '-01', to: lastDay(m) })))
    .filter(x => x.from <= s.today).map(x => { const recs = s.inflow.filter(r => r.day >= x.from && r.day <= x.to); return { ...x, recs, now: s.today >= x.from && s.today <= x.to } })
  const all = spans.flatMap(x => x.recs)
  const cols = STAGES.filter(([, , who]) => !who || (who === 'spp' ? types.includes('SPP') : types.some(t => t !== 'SPP')))
  const kept = recs => recs.filter(r => !isDropped(r))

  const change = i => {
    if (!i) return <span className="text-slate-300">·</span>
    const d = Math.ceil(valueOf(kept(spans[i].recs), unit)) - Math.ceil(valueOf(kept(spans[i - 1].recs), unit))
    return <span className={`font-semibold ${d > 0 ? 'text-emerald-700' : d < 0 ? 'text-red-600' : 'text-slate-500'}`}>{d > 0 ? '+' : ''}{fmtNum(d)}</span>
  }
  const stageCells = (recs, who) => <>
    {cols.map(([l, keys], i) => <td key={l} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={kept(recs).filter(r => keys.includes(s.stageKey[r.deal.stage_id]))} title={`${who} · now at ${l}`} className="text-slate-800" /></td>)}
    <td className={`${TD} ${EDGE}`}><Num recs={recs.filter(isDropped)} title={`${who} · dropped since`} className="text-slate-500" /></td>
  </>
  const cells = (recs, who, i) => <>
    <td className={TD}><Num recs={kept(recs).filter(isLead)} title={`Leads created · ${who}`} className="font-semibold text-violet-700" /></td>
    <td className={TD}><Num recs={kept(recs).filter(r => !isLead(r))} title={`Deals created · ${who}`} className="font-semibold text-sky-700" /></td>
    <td className={`${TD} font-bold text-navy-900`}><Num recs={kept(recs)} title={`Leads + deals created · ${who}`} /></td>
    {weekly && <td className={TD}>{i === undefined ? '' : change(i)}</td>}
    {stageCells(recs, who)}
  </>
  const split = (recs, who) => [['Leads', recs.filter(isLead)], ['Deals', recs.filter(r => !isLead(r))]].map(([l, xs]) => (
    <tr key={l} className="bg-slate-50/70 text-[13px]"><td className="py-1 pl-10 pr-3 text-left text-slate-600">{l}</td><td colSpan={2} /><td className={`${TD} font-semibold`}><Num recs={kept(xs)} title={`${l} created · ${who}`} /></td>{weekly && <td />}{stageCells(xs, `${l} · ${who}`)}</tr>
  ))

  return (
    <DashCtx.Provider value={{ ...ctx, unit }}>
      <section className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="mr-auto font-bold text-navy-900">Leads and deals created</h2>
          <MonthPicker value={months} onChange={setMonths} />
          <Switch value={by} onChange={setBy} options={[['month', 'Month'], ['week', 'Week on week']]} />
          <Switch value={unit} onChange={setUnit} options={[['sites', 'Count'], ['qis', 'QIS']]} />
          {ticks}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-slate-50"><th /><th colSpan={weekly ? 4 : 3} className="px-2 py-1.5 text-center text-xs font-bold text-navy-900">Created</th><th colSpan={cols.length} className={`${EDGE} px-2 py-1.5 text-center text-xs font-bold text-navy-900`}>Where they are today</th><th className={EDGE} /></tr>
              <tr className="border-b border-slate-200"><th className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">{weekly ? 'Week' : 'Month'}</th><th className={TH}>Leads</th><th className={TH}>Deals</th><th className={TH}>Total</th>{weekly && <th className={TH}>vs last week</th>}
                {cols.map(([l], i) => <th key={l} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>)}<th className={`${TH} ${EDGE}`} title="Not counted in the totals">Dropped</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {spans.map((x, i) => (
                <Fragment key={x.key}>
                  <tr className={`cursor-pointer hover:bg-slate-50 ${x.now && weekly ? 'bg-sky-50/60' : ''}`} onClick={() => setOpen(o => ({ ...o, [x.key]: !o[x.key] }))}>
                    <td className="whitespace-nowrap px-4 py-1.5 text-left font-semibold text-slate-900"><PlusBox open={open[x.key]} />{x.label}{x.now && <span className="ml-2 text-xs font-semibold text-sky-700">so far</span>}</td>{cells(x.recs, x.label, i)}
                  </tr>
                  {open[x.key] && split(x.recs, x.label)}
                </Fragment>
              ))}
              {!spans.length && <tr><td colSpan={cols.length + 6} className="py-6 text-center text-slate-400">These months haven't started yet.</td></tr>}
            </tbody>
            {spans.length > 1 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-4 py-2 text-left">Total</td>{cells(all, label)}</tr></tfoot>}
          </table>
        </div>
        <p className="px-4 py-2 text-xs text-slate-500">Dropped sites and bulk uploads are not counted. The + splits a row into leads and deals.</p>
      </section>
    </DashCtx.Provider>
  )
}
