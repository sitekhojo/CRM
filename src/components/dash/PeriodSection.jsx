import { useSessionState } from '../../lib/session'
import { monthsLabel } from '../../lib/months'
import { Num, PlusBox, Section, useTypeTicks } from './bits'
import PeriodTable from './PeriodTable'

/** Handovers and energizations in the months picked: big numbers for one month, a table for several. */
export default function PeriodSection({ s: page, label, till, months }) {
  const [s, ticks] = useTypeTicks(page, 'period')
  const [weeks, setWeeks] = useSessionState('dash:weeks', false)
  const { period: p } = s
  // Dates missed before the months shown still need action, so they're one click away when this month is ticked
  const earlier = k => (!till && months.includes(s.cur) ? s[k].missed.filter(r => r.day < months[0]) : [])
  const extra = k => {
    const old = earlier(k), none = s[k].nodate
    return (old.length > 0 || none.length > 0) && <>{old.length > 0 && <span className="mr-3"><Num recs={old} title={`Expected ${k === 'ho' ? 'handover' : 'energization'} date missed before ${monthsLabel([months[0]])}`} className="font-semibold text-red-600" /> missed earlier</span>}
      {none.length > 0 && <span><Num recs={none} title={`No expected ${k === 'ho' ? 'handover' : 'energization'} date`} className="font-semibold text-slate-700" /> with no date</span>}</>
  }
  if (s.multi) return <Section title="Month by month" note={<><span className="mr-4">Handover: {extra('ho') || 'all dated'}</span><span>Energization: {extra('en') || 'all dated'}</span></>} right={ticks}><PeriodTable s={s} label={label} /></Section>
  return (
    <Section title={label} right={<>{ticks}<button type="button" aria-expanded={weeks} onClick={() => setWeeks(x => !x)} className="flex items-center whitespace-nowrap text-xs font-semibold text-slate-600 hover:text-slate-900"><PlusBox open={weeks} />Week by week</button></>}>
      <div className="grid gap-px bg-slate-100 md:grid-cols-2">
        {[['ho', 'Handover', 'Handed over', 'Pending HO'], ['en', 'Energization', 'Energized', 'Pending']].map(([k, title, done, pend]) => (
          <div key={k} className="bg-white px-4 py-3">
            <p className="text-xs font-bold text-navy-900">{title}</p>
            <div className="mt-1 grid grid-cols-3 gap-3">
              {[['done', done, 'text-emerald-700'], ['pending', pend, 'text-sky-700'], ['missed', 'Missed deadline', 'text-red-600']].map(([st, l, tone]) => (
                <div key={st}><p className={`text-2xl font-extrabold ${tone}`}><Num recs={p[k][st]} title={`${title} · ${l.toLowerCase()} · ${label}`} zero="0" /></p><p className="text-xs text-slate-500">{l}</p></div>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{extra(k)}</p>
          </div>
        ))}
      </div>
      {weeks && <div className="border-t border-slate-100"><PeriodTable s={s} label={label} /></div>}
    </Section>
  )
}
