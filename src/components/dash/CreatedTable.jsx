import { Fragment, useState } from 'react'
import { fmtNum } from '../../lib/format'
import { lastDay, monthName, monthsLabel, thisMonth } from '../../lib/months'
import { useSessionState } from '../../lib/session'
import { valueOf, weeksOf } from '../../lib/summary'
import { REGIONS } from '../../lib/config'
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

/** Leads and deals added in any months, by month or week, then zone, then city, and the stage each one is in today. */
export default function CreatedTable({ s: page }) {
  const ctx = useDash()
  const [s, ticks, types] = useTypeTicks(page, 'created')
  const [months, setMonths] = useSessionState('dash:created:months', () => [thisMonth()])
  const [by, setBy] = useSessionState('dash:created:by', 'month')
  const [unit, setUnit] = useSessionState('dash:created:unit', 'sites')
  const [kind, setKind] = useSessionState('dash:created:kind', 'both')
  const [open, setOpen] = useState({})
  const weekly = by === 'week'
  // Months start opened to their zones, weeks start closed
  const isOpen = x => open[x.key] ?? !weekly
  const toggle = key => setOpen(o => ({ ...o, [key]: !o[key] }))
  const label = monthsLabel(months)

  const spans = (weekly ? months.flatMap(weeksOf) : months.map(m => ({ key: m, label: monthName(m, { month: 'long', year: 'numeric' }), from: m + '-01', to: lastDay(m) })))
    .filter(x => x.from <= s.today).map(x => { const recs = s.inflow.filter(r => r.day >= x.from && r.day <= x.to && (kind === 'both' || isLead(r) === (kind === 'lead'))); return { ...x, recs, now: s.today >= x.from && s.today <= x.to } })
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
    {weekly && <td className={TD}>{i == null ? '' : change(i)}</td>}
    {stageCells(recs, who)}
  </>
  // Zones inside a month or week, cities inside a zone, biggest first
  const groups = (recs, of) => Object.entries(recs.reduce((o, r) => { (o[of(r)] ||= []).push(r); return o }, {}))
  const zoneRank = z => { const i = REGIONS.indexOf(z); return i < 0 ? 9 : i }
  const zones = x => groups(x.recs, r => r.deal.region || 'No zone').sort((a, b) => zoneRank(a[0]) - zoneRank(b[0])).map(([z, recs]) => {
    const key = `${x.key}|${z}`
    return (
      <Fragment key={key}>
        <tr className="cursor-pointer hover:bg-slate-50" onClick={() => toggle(key)}><td className="whitespace-nowrap py-1.5 pl-9 pr-3 text-left font-semibold text-slate-800"><PlusBox open={open[key]} />{z}</td>{cells(recs, `${z} · ${x.label}`, null)}</tr>
        {open[key] && groups(recs, r => r.city).sort((a, b) => kept(b[1]).length - kept(a[1]).length || a[0].localeCompare(b[0])).map(([c, ys]) => (
          <tr key={c} className="bg-slate-50/70 text-[13px]"><td className="whitespace-nowrap py-1 pl-16 pr-3 text-left text-slate-600">{c}</td>{cells(ys, `${c} · ${x.label}`, null)}</tr>
        ))}
      </Fragment>
    )
  })

  return (
    <DashCtx.Provider value={{ ...ctx, unit }}>
      <section className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="mr-auto font-bold text-navy-900">Leads and deals created</h2>
          <MonthPicker value={months} onChange={setMonths} />
          <Switch value={kind} onChange={setKind} options={[['both', 'Leads + deals'], ['lead', 'Leads'], ['deal', 'Deals']]} />
          <Switch value={by} onChange={setBy} options={[['month', 'Month'], ['week', 'Week on week']]} />
          <Switch value={unit} onChange={setUnit} options={[['sites', 'Count'], ['qis', 'QIS']]} />
          {ticks}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-slate-50"><th /><th colSpan={weekly ? 4 : 3} className="px-2 py-1.5 text-center text-xs font-bold text-navy-900">Created</th><th colSpan={cols.length} className={`${EDGE} px-2 py-1.5 text-center text-xs font-bold text-navy-900`}>Where they are today</th><th className={EDGE} /></tr>
              <tr className="border-b border-slate-200"><th className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">{weekly ? 'Week' : 'Month'} / zone / city</th><th className={TH}>Leads</th><th className={TH}>Deals</th><th className={TH}>Total</th>{weekly && <th className={TH}>vs last week</th>}
                {cols.map(([l], i) => <th key={l} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>)}<th className={`${TH} ${EDGE}`} title="Not counted in the totals">Dropped</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {spans.map((x, i) => (
                <Fragment key={x.key}>
                  <tr className={`cursor-pointer hover:bg-slate-100 ${x.now && weekly ? 'bg-sky-50/60' : weekly ? '' : 'bg-slate-50'}`} onClick={() => setOpen(o => ({ ...o, [x.key]: !isOpen(x) }))}>
                    <td className="whitespace-nowrap px-4 py-1.5 text-left font-semibold text-slate-900"><PlusBox open={isOpen(x)} />{x.label}{x.now && <span className="ml-2 text-xs font-semibold text-sky-700">so far</span>}</td>{cells(x.recs, x.label, i)}
                  </tr>
                  {isOpen(x) && zones(x)}
                </Fragment>
              ))}
              {!spans.length && <tr><td colSpan={cols.length + 6} className="py-6 text-center text-slate-400">These months haven't started yet.</td></tr>}
            </tbody>
            {spans.length > 1 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-4 py-2 text-left">Total</td>{cells(all, label)}</tr></tfoot>}
          </table>
        </div>
        <p className="px-4 py-2 text-xs text-slate-500">Dropped sites and bulk uploads are not counted.</p>
      </section>
    </DashCtx.Provider>
  )
}
