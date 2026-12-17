import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { monthChoices, monthName, monthsLabel, thisMonth, fyStartOf } from '../lib/months'

/**
 * The one period control: tick any months, past or upcoming.
 * allTime = nothing ticked means "All time"; otherwise at least one month always stays ticked.
 */
export default function MonthPicker({ value, onChange, allTime = false, emptyLabel }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const away = e => { if (!box.current?.contains(e.target)) setOpen(false) }
    const esc = e => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const cur = thisMonth()
  const all = monthChoices(cur)
  const toggle = m => {
    const next = value.includes(m) ? value.filter(x => x !== m) : [...value, m].sort()
    if (next.length || allTime) onChange(next)
  }
  const years = [...new Set(all.map(fyStartOf))]
  const quick = 'rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50'
  return (
    <div className="relative" ref={box}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="input flex w-auto min-w-[170px] items-center justify-between gap-2 text-left font-semibold">
        <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-slate-400" />{!value.length && emptyLabel ? emptyLabel : monthsLabel(value)}</span><ChevronDown className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div className="absolute left-0 z-[700] mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          {years.map(y => (
            <div key={y} className="mb-2">
              <p className="mb-1 text-[11px] font-semibold text-slate-400">FY{String(+y.slice(0, 4) + 1).slice(2)}</p>
              <div className="grid grid-cols-4 gap-1">
                {all.filter(m => fyStartOf(m) === y).map(m => {
                  const on = value.includes(m)
                  return (
                    <button key={m} type="button" aria-pressed={on} onClick={() => toggle(m)} title={m === cur ? 'This month' : m > cur ? 'Upcoming' : undefined}
                      className={`rounded-md px-1 py-1.5 text-xs font-semibold ${on ? 'bg-navy-900 text-white' : m > cur ? 'bg-sky-50 text-sky-800 hover:bg-sky-100' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'} ${m === cur ? 'ring-2 ring-brand-500' : ''}`}>
                      {monthName(m)}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2">
            {allTime && <button type="button" className={quick} onClick={() => onChange([])}>All time</button>}
            <button type="button" className={quick} onClick={() => onChange([cur])}>This month</button>
            <button type="button" className="ml-auto text-xs font-semibold text-brand-700" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  )
}
