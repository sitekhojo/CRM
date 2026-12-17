import { createContext, useContext } from 'react'
import { fmtNum } from '../../lib/format'
import { onlyTypes, valueOf } from '../../lib/summary'
import { useSessionState } from '../../lib/session'

/** { unit: 'qis' | 'sites', open(title, recs) } */
export const DashCtx = createContext(null)
export const useDash = () => useContext(DashCtx)

/** A clickable number: the total of `recs`, opening exactly those sites. */
export function Num({ recs, title, className = '', zero = '·' }) {
  const { unit, open } = useDash()
  if (!recs?.length) return <span className="text-slate-300">{zero}</span>
  return (
    <button type="button" title="Click to see the sites" onClick={e => { e.stopPropagation(); open(title, recs) }}
      className={`tabular-nums decoration-dotted underline-offset-4 hover:underline ${className}`}>{fmtNum(valueOf(recs, unit))}</button>
  )
}

export const TONE = { done: 'font-bold text-emerald-700', pending: 'font-semibold text-sky-700', missed: 'font-semibold text-red-600' }

export function Section({ title, note, right, children }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3">
        <h2 className="font-bold text-navy-900">{title}</h2>
        {note && <span className="text-xs text-slate-500">{note}</span>}
        <div className="ml-auto flex items-center gap-2 print:hidden">{right}</div>
      </div>
      {children}
    </section>
  )
}

export function Switch({ value, onChange, options }) {
  return (
    <span className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
      {options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`whitespace-nowrap rounded-md px-2.5 py-1 ${value === k ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
    </span>
  )
}

/**
 * Site type ticks for one section. Returns [summary for the ticked types, the ticks].
 * Only offers the types the filter at the top of the page lets through.
 */
export function useTypeTicks(s, key, offer = s.siteTypes) {
  const [saved, setSaved] = useSessionState(`dash:types:${key}`, offer)
  const types = offer.filter(t => saved.includes(t))
  const on = types.length ? types : offer
  const all = on.length === offer.length
  const toggle = t => { const next = on.includes(t) ? on.filter(x => x !== t) : [...on, t]; if (next.length) setSaved(next) }
  const ticks = offer.length > 1 && (
    <span className="flex flex-wrap gap-1">
      {offer.map(t => (
        <label key={t} className={`flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-semibold ${on.includes(t) ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}>
          <input type="checkbox" className="h-3.5 w-3.5 accent-emerald-500" checked={on.includes(t)} onChange={() => toggle(t)} />{t}
        </label>
      ))}
    </span>
  )
  return [all ? s : onlyTypes(s, on), ticks || null, on]
}

export const TH = 'whitespace-nowrap px-2 py-1.5 text-right text-xs font-semibold text-slate-600'
export const TD = 'whitespace-nowrap px-2 py-1.5 text-right'
export const EDGE = 'border-l border-slate-200'
export const PlusBox = ({ open }) => <span className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded border border-slate-300 bg-white text-[11px] font-bold leading-none text-slate-600 print:hidden">{open ? '−' : '+'}</span>

export function Tile({ label, recs, title, tone = 'text-navy-900', sub, value }) {
  return (
    <div className="card p-3">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className={`mt-0.5 text-2xl font-extrabold ${tone}`}>{value !== undefined ? value : <Num recs={recs} title={title || label} zero="0" />}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  )
}
