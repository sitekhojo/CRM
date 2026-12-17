import { Fragment, useState } from 'react'
import { fmtNum } from '../../lib/format'
import { addMonths, monthName } from '../../lib/months'
import { countSites, sumQis, TYPE_ORDER } from '../../lib/summary'
import { DashCtx, Num, PlusBox, Section, TD, TH, useDash, useTypeTicks } from './bits'

const CITY = 'whitespace-nowrap px-3 py-1.5 text-left font-semibold text-slate-900'
const HEAD = 'px-3 py-2 text-left text-xs font-semibold text-slate-600'
const dot = <span className="text-slate-300">·</span>

// ---------- 1. FY target
/** Where each city stands against its FY target, and what covers the pending part. Always in QIS: targets are in QIS. */
export function TargetTable({ s: page }) {
  const [s, ticks] = useTypeTicks(page, 'target')
  const ctx = useDash()
  const [plan, setPlan] = useState(false)
  const [met, setMet] = useState(false)
  const T = s.targetsOn // off when a site type, owner, stage or lead/deal is picked: targets aren't split that way
  const rows = T ? s.cityRows.filter(r => r.target).sort((a, b) => b.target - a.target) : s.cityRows.filter(r => r.live.length || r.open.length || r.awaiting.length || r.hold.length).sort((a, b) => sumQis(b.live) - sumQis(a.live))
  const pending = T ? rows.filter(r => r.short > 0) : rows, done = T ? rows.filter(r => !r.short) : []
  const noTarget = !T ? [] : s.cityRows.filter(r => !r.target && (r.live.length || r.open.length || r.awaiting.length || r.hold.length))
  const others = [...done, ...noTarget]
  const add = xs => ({ target: xs.reduce((a, r) => a + r.target, 0), short: xs.reduce((a, r) => a + r.short, 0), toFind: xs.reduce((a, r) => a + r.toFind, 0), ...Object.fromEntries(['live', 'awaiting', 'hold', 'open'].map(k => [k, xs.flatMap(r => r[k])])) })
  const end = `${+s.fyStart.slice(0, 4) + 1}-03`
  const planCols = []
  for (let m = s.cur; m <= end; m = addMonths(m, 1)) planCols.push(m)
  const enDay = r => String(r.deal.extra?.expected_en || '').slice(0, 7)
  const inPlan = (r, m) => r.open.filter(x => (m ? enDay(x) === m : !planCols.includes(enDay(x))))
  const Pct = ({ r }) => {
    if (!r.target) return dot
    const p = Math.round((100 * sumQis(r.live)) / r.target)
    return <span className="inline-flex items-center gap-2"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full ${p >= 100 ? 'bg-emerald-500' : p >= 75 ? 'bg-sky-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, p)}%` }} /></span><span className="w-10">{p}%</span></span>
  }
  const cells = (r, who) => <>
    {T && <td className={TD}>{r.target ? fmtNum(r.target) : dot}</td>}
    <td className={`${TD} font-semibold`}><Num recs={r.live} title={`Energized · ${who}`} /></td>
    {T && <><td className={TD}><Pct r={r} /></td>
    <td className={`${TD} bg-amber-50/60 font-bold text-amber-800`}>{r.short ? fmtNum(r.short) : <span className="text-xs font-semibold text-emerald-700">{r.target ? 'Met' : ''}</span>}</td></>}
    <td className={TD}><Num recs={r.awaiting} title={`Handed over, not yet energized · ${who}`} /></td>
    <td className={TD}><Num recs={r.open} title={`Open pipeline · ${who}`} /></td>
    {plan && [...planCols, null].map(m => <td key={m || 'none'} className={`${TD} bg-sky-50/60 text-sky-900`}><Num recs={inPlan(r, m)} title={`Expected energization ${m ? monthName(m) : 'not in this plan'} · ${who}`} /></td>)}
    <td className={`${TD} text-amber-800`}><Num recs={r.hold} title={`On hold · ${who}`} /></td>
    {T && <td className={`${TD} bg-rose-50/60 font-bold text-rose-700`}>{r.toFind ? fmtNum(r.toFind) : dot}</td>}
  </>
  return (
    <DashCtx.Provider value={{ ...ctx, unit: 'qis' }}>
      <Section title={T ? 'FY26-27 target by city' : 'Network by city'} note={T ? 'QIS' : 'QIS · targets are set per city only, so they show with all site types ticked and no owner or stage filter'} right={ticks}>
        <div className="overflow-x-auto"><table className="min-w-full text-sm">
          <thead><tr className="border-b border-slate-200 bg-slate-50">
            <th className={HEAD}>City</th>{T && <th className={TH}>FY target</th>}<th className={TH}>Energized</th>{T && <><th className={TH}>% achieved</th><th className={`${TH} bg-amber-50`}>Pending</th></>}<th className={TH}>Handed over</th>
            <th className={TH}><button type="button" aria-expanded={plan} title="Month-wise energization plan" onClick={() => setPlan(x => !x)} className="inline-flex items-center hover:text-slate-900"><PlusBox open={plan} />Pipeline</button></th>
            {plan && [...planCols, null].map(m => <th key={m || 'none'} className={`${TH} bg-sky-50 text-sky-800`}>{m ? monthName(m) : 'No date'}</th>)}
            <th className={TH}>On hold</th>{T && <th className={`${TH} bg-rose-50`}>Still to find</th>}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {pending.map(r => <tr key={r.city} className="hover:bg-slate-50"><td className={CITY}>{r.city}</td>{cells(r, r.city)}</tr>)}
            {others.length > 0 && <tr className="cursor-pointer bg-slate-50/70 hover:bg-slate-100" onClick={() => setMet(x => !x)}><td className={CITY}><PlusBox open={met} />Others <span className="text-xs font-normal text-slate-500">({others.length} cities, nothing pending)</span></td>{cells(add(others), 'other cities')}</tr>}
            {met && others.map(r => <tr key={r.city} className="bg-slate-50/40 text-[13px]"><td className="py-1 pl-9 pr-3 text-left text-slate-700">{r.city}</td>{cells(r, r.city)}</tr>)}
          </tbody>
          <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-3 py-2 text-left">Total</td>{cells(add([...rows, ...noTarget]), 'all cities')}</tr></tfoot>
        </table></div>
        {T && <p className="px-4 py-2 text-xs text-slate-500">Pending = target − energized. Still to find = pending − handed over − pipeline. Totals add up city by city.</p>}
      </Section>
    </DashCtx.Provider>
  )
}

// ---------- 2. Handovers and energizations by city and month, side by side
const KINDS = [['ho', 'Handovers'], ['en', 'Energizations']]
export function MonthsTable({ s: page }) {
  const [s, ticks] = useTypeTicks(page, 'months')
  const [open, setOpen] = useState({})
  // One month picked: show it with 3 months either side, so there is a trend. Several picked: show those.
  const cols = s.multi ? s.months : [-3, -2, -1, 0, 1, 2, 3].map(k => addMonths(s.months[0], k))
  const inCol = (r, m) => r.day.slice(0, 7) === m
  const due = k => [...s[k].pending, ...s[k].missed].filter(r => r.day.slice(0, 7) >= s.cur) // still to come this month (late or not) and later
  const data = { ho: { done: s.ho.done, due: due('ho') }, en: { done: s.en.done, due: due('en') } }
  const shown = k => ({ done: data[k].done.filter(r => cols.includes(r.day.slice(0, 7))), due: data[k].due.filter(r => cols.includes(r.day.slice(0, 7))) })
  const vis = { ho: shown('ho'), en: shown('en') }
  const all = [...vis.ho.done, ...vis.ho.due, ...vis.en.done, ...vis.en.due]
  const order = s.cityRows.map(r => r.city)
  const cities = [...new Set(all.map(r => r.city))].sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const bg = m => (m === s.cur ? 'bg-emerald-50' : '')
  const cells = (test, who) => KINDS.map(([k, label]) => (
    <Fragment key={k}>
      {cols.map((m, i) => {
        const done = vis[k].done.filter(r => test(r) && inCol(r, m)), later = vis[k].due.filter(r => test(r) && inCol(r, m))
        return (
          <td key={m} className={`${TD} ${bg(m)} ${i === 0 ? 'border-l-2 border-slate-300' : ''}`}>
            {!done.length && !later.length ? dot : <>{done.length > 0 && <Num recs={done} title={`${label} done · ${who} · ${monthName(m)}`} className="font-semibold text-slate-900" />}
              {later.length > 0 && <span className={`font-semibold text-sky-700 ${done.length ? 'ml-1' : ''}`}>{done.length > 0 && '+'}<Num recs={later} title={`${label} expected · ${who} · ${monthName(m)}`} /></span>}</>}
          </td>
        )
      })}
    </Fragment>
  ))
  return (
    <Section title="Handovers and energizations by city" note={<><b className="text-slate-900">Black</b> = done · <b className="text-sky-700">blue</b> = still expected</>} right={ticks}>
      <div className="overflow-x-auto"><table className="min-w-full text-sm">
        <thead>
          <tr className="bg-slate-50"><th />{KINDS.map(([k, l]) => <th key={k} colSpan={cols.length} className="border-l-2 border-slate-300 px-2 py-1.5 text-center text-sm font-bold text-navy-900">{l}</th>)}</tr>
          <tr className="border-b border-slate-200"><th className={HEAD}>City</th>{KINDS.map(([k]) => cols.map((m, i) => <th key={k + m} className={`${TH} ${bg(m)} ${i === 0 ? 'border-l-2 border-slate-300' : ''}`}>{monthName(m)}</th>))}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {cities.map(c => (
            <Fragment key={c}>
              <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(o => ({ ...o, [c]: !o[c] }))}><td className={CITY}><PlusBox open={open[c]} />{c}</td>{cells(r => r.city === c, c)}</tr>
              {open[c] && TYPE_ORDER.filter(t => all.some(r => r.city === c && r.type === t)).map(t => <tr key={t} className="bg-slate-50/70 text-[13px]"><td className="py-1 pl-10 pr-3 text-left text-slate-600">{t}</td>{cells(r => r.city === c && r.type === t, `${c} · ${t}`)}</tr>)}
            </Fragment>
          ))}
          {!cities.length && <tr><td colSpan={1 + cols.length * 2} className="py-6 text-center text-slate-400">Nothing in these months.</td></tr>}
        </tbody>
        {cities.length > 0 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-3 py-2 text-left">Total</td>{cells(() => true, 'all cities')}</tr></tfoot>}
      </table></div>
    </Section>
  )
}

// ---------- 3. Where the pipeline is
const ACQ = [['Scouted', ['scouting', 'scouted']], ['Feasibility', ['deployment_feasibility']], ['LOI', ['loi_signed']], ['Agreement', ['agreement_signed']], ['HO done', ['ho_done']], ['Hold', ['hold']]]
const SPP = [['Scouted', ['scouting', 'scouted']], ['CPT appr.', ['cpt_approved']], ['PESO appl.', ['peso_applied']], ['PESO appr.', ['peso_approved']], ['HO done', ['ho_done']], ['Hold', ['hold']]]
const isIocl = r => r.deal.extra?.spp_account === 'IOCL' || r.deal.extra?.original_site_type === 'IOCL'

function StageTable({ s: page, title, types: offer, defs, split }) {
  const [s, ticks, types] = useTypeTicks(page, 'pipe' + offer.length, offer.filter(t => page.siteTypes.includes(t)))
  const [open, setOpen] = useState({})
  const keys = defs.flatMap(([, k]) => k)
  const recs = [...s.open, ...s.awaiting, ...s.hold].filter(r => types.includes(r.type) && keys.includes(s.stageKey[r.deal.stage_id]))
  const order = s.cityRows.map(r => r.city)
  const cities = [...new Set(recs.map(r => r.city))].sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const cells = (xs, who) => <>
    {defs.map(([l, k]) => <td key={l} className={TD}><Num recs={xs.filter(r => k.includes(s.stageKey[r.deal.stage_id]))} title={`${l} · ${who}`} className="font-semibold text-slate-800" /></td>)}
    <td className={`${TD} border-l border-slate-200 font-bold`}><Num recs={xs} title={`All open sites · ${who}`} /></td>
  </>
  return (
    <Section title={title} note={`${fmtNum(countSites(recs))} sites`} right={ticks}>
      <div className="overflow-x-auto"><table className="min-w-full text-sm">
        <thead><tr className="border-b border-slate-200 bg-slate-50"><th className={HEAD}>City</th>{defs.map(([l]) => <th key={l} className={TH}>{l}</th>)}<th className={`${TH} border-l border-slate-200`}>Total</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {cities.map(c => {
            const xs = recs.filter(r => r.city === c)
            return (
              <Fragment key={c}>
                <tr className={split ? 'cursor-pointer hover:bg-slate-50' : ''} onClick={split ? () => setOpen(o => ({ ...o, [c]: !o[c] })) : undefined}><td className={CITY}>{split && <PlusBox open={open[c]} />}{c}</td>{cells(xs, c)}</tr>
                {split && open[c] && [['IOCL', xs.filter(isIocl)], ['Non-IOCL', xs.filter(r => !isIocl(r))]].map(([l, ys]) => <tr key={l} className="bg-slate-50/70 text-[13px]"><td className="py-1 pl-10 pr-3 text-left text-slate-600">{l}</td>{cells(ys, `${c} · ${l}`)}</tr>)}
              </Fragment>
            )
          })}
          {!cities.length && <tr><td colSpan={defs.length + 2} className="py-6 text-center text-slate-400">No open sites.</td></tr>}
        </tbody>
        {cities.length > 0 && <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="px-3 py-2 text-left">Total</td>{cells(recs, 'all cities')}</tr></tfoot>}
      </table></div>
    </Section>
  )
}
export const PipelineTables = ({ s }) => (
  <div className="grid items-start gap-4 xl:grid-cols-2">
    <StageTable s={s} title="Pipeline · Franchise + Private" types={['Franchise', 'Private']} defs={ACQ} />
    <StageTable s={s} title="Pipeline · Strategic Partnerships" types={['SPP']} defs={SPP} split />
  </div>
)
