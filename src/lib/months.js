// Month helpers ('YYYY-MM' strings) shared by the month filter, the Dashboard and the site lists.
export const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const thisMonth = () => isoDay(new Date()).slice(0, 7)
export const addMonths = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1); return isoDay(d).slice(0, 7) }
export const lastDay = m => isoDay(new Date(+m.slice(0, 4), +m.slice(5, 7), 0))
export const monthName = (m, opts = { month: 'short', year: '2-digit' }) => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('en-IN', opts)
export const fyStartOf = m => `${+m.slice(5, 7) >= 4 ? +m.slice(0, 4) : +m.slice(0, 4) - 1}-04`
/** Months offered in the filter: the whole financial year, and at least 5 months either side of today. */
export function monthChoices(cur = thisMonth()) {
  const fy = fyStartOf(cur)
  const from = [fy, addMonths(cur, -5)].sort()[0], to = [addMonths(fy, 11), addMonths(cur, 5)].sort()[1]
  const out = []
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m)
  return out
}
/** "Till today" is stored in place of a month list: everything up to today, shown by month from the start of the FY. */
export const TILL = ['till']
export const isTill = ms => ms[0] === 'till'
export function monthsTillNow(cur = thisMonth()) {
  const out = []
  for (let m = fyStartOf(cur); m <= cur; m = addMonths(m, 1)) out.push(m)
  return out
}
const contiguous = ms => ms.every((m, i) => i === 0 || m === addMonths(ms[i - 1], 1))
export function monthsLabel(ms) {
  if (!ms.length) return 'All time'
  if (isTill(ms)) return 'Till today'
  if (ms.length === 1) return monthName(ms[0], { month: 'long', year: 'numeric' })
  if (contiguous(ms)) return `${monthName(ms[0])} – ${monthName(ms[ms.length - 1])}`
  return ms.length <= 3 ? ms.map(m => monthName(m)).join(', ') : `${ms.length} months`
}
