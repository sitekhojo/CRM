import { Fragment, useState } from 'react'
import { fmtNum } from '../../lib/format'
import { useSessionState } from '../../lib/session'
import { PIPE_STAGES, TYPE_ORDER, sumQis } from '../../lib/summary'
import { EDGE, Num, PlusBox, Section, Switch, TD, TH, TONE, useDash } from './bits'

const STATES = [['done', 'Done'], ['pending', 'Pending'], ['missed', 'Missed']]
const WHAT = { ho: 'Handover', en: 'Energization' }
const flat = (rows, f) => rows.flatMap(f)
/** Add up city rows into one (used for the total and for "Other cities"). */
const merge = rows => ({
  target: rows.reduce((a, r) => a + r.target, 0), short: rows.reduce((a, r) => a + r.short, 0), toFind: rows.reduce((a, r) => a + r.toFind, 0),
  ...Object.fromEntries(['live', 'hold', 'awaiting', 'open'].map(k => [k, flat(rows, r => r[k])])),
  ...Object.fromEntries(['ho', 'en'].map(h => [h, Object.fromEntries(STATES.map(([s]) => [s, flat(rows, r => r[h][s])]))])),
})
const onlyType = (r, t) => {
  const f = xs => xs.filter(x => x.type === t)
  return { ...r, live: f(r.live), hold: f(r.hold), awaiting: f(r.awaiting), open: f(r.open), ho: Object.fromEntries(STATES.map(([s]) => [s, f(r.ho[s])])), en: Object.fromEntries(STATES.map(([s]) => [s, f(r.en[s])])) }
}

/** The long picture: one row per city with target, handovers, energizations and the pipeline side by side. */
export default function CityTable({ s, label }) {
  const { unit } = useDash()
  const multi = s.multi
  const cols = s.timeline // one per month when several are shown
  const [layout, setLayout] = useSessionState('dash:cityLayout', 'total')
  const [stages, setStages] = useSessionState('dash:stages', false)
  const [open, setOpen] = useState({})
  const [others, setOthers] = useState(false)
  const byMonth = multi && layout === 'month'
  const target = s.targetsOn && unit === 'qis'
  const main = s.cityRows.filter(r => !r.quiet), quiet = s.cityRows.filter(r => r.quiet)
  const total = merge(s.cityRows), rest = merge(quiet)
  const keyOf = s.stageKey
  const inStage = (recs, keys) => recs.filter(r => keys.includes(keyOf[r.deal.stage_id]))

  const activity = (r, h, who) => byMonth
    ? cols.map((m, i) => {
      const at = k => r[h][k].filter(x => (m.before ? x.day < cols[1].from : x.day >= m.from && x.day <= m.to))
      const any = STATES.some(([k]) => at(k).length)
      return (
        <td key={h + m.key} className={`${TD} ${i === 0 ? EDGE : ''}`}>
          {any ? <span className="inline-flex gap-1.5">{STATES.map(([k, l]) => at(k).length > 0 && <Num key={k} recs={at(k)} title={`${WHAT[h]} ${l.toLowerCase()} · ${who} · ${m.label}`} className={TONE[k]} />)}</span> : <span className="text-slate-300">·</span>}
        </td>
      )
    })
    : STATES.map(([k, l], i) => <td key={h + k} className={`${TD} ${i === 0 ? EDGE : ''}`}><Num recs={r[h][k]} title={`${WHAT[h]} ${l.toLowerCase()} · ${who} · ${label}`} className={TONE[k]} /></td>)

  const cells = (r, who, sub) => (
    <>
      {target && <>
        <td className={`${TD} ${EDGE}`}>{sub ? '' : r.target ? fmtNum(r.target) : <span className="text-slate-300">·</span>}</td>
      </>}
      <td className={`${TD} ${target ? '' : EDGE}`}><Num recs={r.live} title={`Energized till today · ${who}`} className="font-semibold text-slate-900" /></td>
      {target && <>
        <td className={`${TD} text-slate-500`}>{sub || !r.target ? '' : `${Math.round((100 * sumQis(r.live)) / r.target)}%`}</td>
        <td className={`${TD} font-semibold text-amber-700`}>{sub ? '' : r.short ? fmtNum(r.short) : <span className="text-slate-300">·</span>}</td>
        <td className={`${TD} font-bold text-red-600`}>{sub ? '' : r.toFind ? fmtNum(r.toFind) : <span className="text-slate-300">·</span>}</td>
      </>}
      {activity(r, 'ho', who)}
      {activity(r, 'en', who)}
      <td className={`${TD} ${EDGE}`}><Num recs={r.open} title={`Open pipeline · ${who}`} className="font-semibold text-slate-900" /></td>
      {stages && PIPE_STAGES.map(([l, keys]) => <td key={l} className={`${TD} bg-slate-50`}><Num recs={inStage(r.open, keys)} title={`${l} · ${who}`} /></td>)}
      <td className={TD}><Num recs={r.awaiting} title={`Handed over, not yet energized · ${who}`} className="font-semibold text-slate-900" /></td>
      <td className={TD}><Num recs={r.hold} title={`On hold · ${who}`} className="text-amber-700" /></td>
    </>
  )
  const actCols = byMonth ? cols.length : 3
  const width = 1 + (target ? 5 : 1) + actCols * 2 + 3 + (stages ? PIPE_STAGES.length : 0)
  const head = 'px-2 pt-2 text-center text-xs font-bold text-navy-900'

  const cityRow = (r, sub) => (
    <Fragment key={r.city}>
      <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(o => ({ ...o, [r.city]: !o[r.city] }))}>
        <td className={`sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 text-left font-semibold text-slate-900 ${sub ? 'pl-8' : ''}`}><PlusBox open={open[r.city]} />{r.city}</td>
        {cells(r, r.city)}
      </tr>
      {open[r.city] && <>
        {TYPE_ORDER.map(t => [t, onlyType(r, t)]).filter(([, x]) => [x.live, x.hold, x.awaiting, x.open, ...Object.values(x.ho), ...Object.values(x.en)].some(v => v.length)).map(([t, x]) => (
          <tr key={t} className="bg-slate-50/70 text-[13px]"><td className="sticky left-0 z-10 bg-slate-50 py-1 pl-10 pr-3 text-left text-slate-600">{t}</td>{cells(x, `${r.city} · ${t}`, true)}</tr>
        ))}
        {r.open.length > 0 && (
          <tr className="bg-slate-50/70 text-[13px]"><td className="sticky left-0 z-10 bg-slate-50 py-1.5 pl-10 pr-3 text-left text-slate-600">Pipeline now</td>
            <td colSpan={width - 1} className="px-2 py-1.5 text-left"><span className="flex flex-wrap gap-x-5 gap-y-1">
              {PIPE_STAGES.map(([l, keys]) => [l, inStage(r.open, keys)]).filter(([, x]) => x.length).map(([l, x]) => <span key={l} className="text-slate-500">{l} <Num recs={x} title={`${l} · ${r.city}`} className="font-bold text-slate-900" /></span>)}
            </span></td></tr>
        )}
      </>}
    </Fragment>
  )

  return (
    <Section title="City summary" note={<><span className="font-semibold text-emerald-700">done</span> · <span className="font-semibold text-sky-700">pending</span> · <span className="font-semibold text-red-600">missed</span> (expected date passed)</>}
      right={multi && <Switch value={layout} onChange={setLayout} options={[['total', 'Total of months'], ['month', 'Month by month']]} />}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white" />
              <th className={`${head} ${EDGE}`} colSpan={target ? 5 : 1}>{target ? 'FY26-27 target' : 'Network'}</th>
              <th className={`${head} ${EDGE}`} colSpan={actCols}>Handover · {label}</th>
              <th className={`${head} ${EDGE}`} colSpan={actCols}>Energization · {label}</th>
              <th className={`${head} ${EDGE}`} colSpan={3 + (stages ? PIPE_STAGES.length : 0)}>Today</th>
            </tr>
            <tr className="border-b border-slate-200">
              <th className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left text-xs font-semibold text-slate-600">City</th>
              {target && <th className={`${TH} ${EDGE}`}>Target</th>}
              <th className={`${TH} ${target ? '' : EDGE}`}>Energized</th>
              {target && <><th className={TH}>%</th><th className={TH}>Short</th><th className={TH} title="Short, minus handed over and open pipeline">To find</th></>}
              {['ho', 'en'].flatMap(h => byMonth ? cols.map((m, i) => <th key={h + m.key} className={`${TH} ${i === 0 ? EDGE : ''}`}>{m.label}</th>) : STATES.map(([k, l], i) => <th key={h + k} className={`${TH} ${i === 0 ? EDGE : ''}`}>{l}</th>))}
              <th className={`${TH} ${EDGE}`}><button type="button" aria-expanded={stages} onClick={() => setStages(x => !x)} title={stages ? 'Hide the stages' : 'Show the pipeline by stage'} className="inline-flex items-center hover:text-slate-900"><PlusBox open={stages} />Pipeline</button></th>
              {stages && PIPE_STAGES.map(([l]) => <th key={l} className={`${TH} bg-slate-50`}>{l}</th>)}
              <th className={TH} title="Handed over, not yet energized">HO, not live</th><th className={TH}>On hold</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {main.map(r => cityRow(r))}
            {quiet.length > 0 && (
              <tr className="cursor-pointer bg-slate-50/60 hover:bg-slate-100" onClick={() => setOthers(x => !x)}>
                <td className="sticky left-0 z-10 whitespace-nowrap bg-slate-50 px-3 py-1.5 text-left font-semibold text-slate-700"><PlusBox open={others} />Others ({quiet.length} at target)</td>
                {cells(rest, 'other cities')}
              </tr>
            )}
            {others && quiet.map(r => cityRow(r, true))}
            {!s.cityRows.length && <tr><td colSpan={width} className="py-6 text-center text-slate-400">No sites for these filters.</td></tr>}
          </tbody>
          {s.cityRows.length > 0 && (
            <tfoot><tr className="border-t-2 border-slate-300 bg-slate-50 font-bold"><td className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left">Total</td>{cells(total, 'all cities')}</tr></tfoot>
          )}
        </table>
      </div>
      {target && <p className="px-4 py-2 text-xs text-slate-500">Short and To find add up city by city, so a city above target doesn't cover for one below it.</p>}
    </Section>
  )
}
