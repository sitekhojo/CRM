// Everything the Dashboard shows, as flat records. A number on screen is always the sum of a list of records,
// and clicking it opens that same list, so the two can't disagree.
import { applyFilters, EMPTY_FILTERS, addedDay, isBulkImport, isHandedOver, isTrackerSite } from './deals'
import { energizationEvents } from './energized'
import { REGIONS } from './config'
import { fyStartOf, isoDay, isTill, lastDay, monthName, monthsTillNow, thisMonth } from './months'

/** FY26-27 exit targets (QIS) by city, from the Zo_and_targets sheet (total 3,034). Used on the Dashboard only. */
export const FY_TARGETS = {
  Bengaluru: 934, Delhi: 525, Hyderabad: 480, Mumbai: 240, Gurugram: 205, Pune: 130, Chennai: 100, Noida: 95, Ghaziabad: 87,
  Jaipur: 69, Ahmedabad: 30, Faridabad: 20, Agra: 20, Warangal: 16, Chandigarh: 12, Trivandrum: 11, Sonipat: 10, Panipat: 10,
  Panchkula: 8, Calicut: 8, Vijayawada: 7, Kochi: 5, Kolkata: 5, Mohali: 4, Puducherry: 3,
}
/**
 * Monthly handover targets (QIS) by city, from the QIS acquisition summary sheet (29 Dec 2026).
 * pa = property acquisition (Franchise + Private together), spp = Strategic Partnerships. The sheet has no SPP target after December.
 */
export const HO_TARGETS = {
  '2026-12': {
    pa: { Pune: 26, Delhi: 30, Gurugram: 24, Noida: 6, Mumbai: 12, Bengaluru: 43, Hyderabad: 31 }, // 172
    spp: { Pune: 6, Delhi: 73, Gurugram: 4, Noida: 1, Mumbai: 39, Bengaluru: 11, Hyderabad: 19 }, // 153
  },
  // 1–15 Jan (98) + 16–30 Jan (92)
  '2027-01': { pa: { Pune: 7 + 18, Delhi: 35 + 10, Gurugram: 16, Noida: 6, Mumbai: 28 + 11, Bengaluru: 6 + 26, Hyderabad: 18, Chennai: 9 } }, // 190
  '2027-02': { pa: { Pune: 26, Delhi: 28, Gurugram: 20, Noida: 21, Mumbai: 34, Bengaluru: 41, Hyderabad: 27, Chennai: 26 } }, // 223
  '2027-03': { pa: { Pune: 21, Delhi: 26, Gurugram: 8, Noida: 10, Mumbai: 26, Bengaluru: 45, Hyderabad: 35, Chennai: 31 } }, // 202
}
/** Open pipeline columns, in the order a site moves. */
export const PIPE_STAGES = [
  ['Scouted', ['scouting', 'scouted']], ['Feasibility', ['deployment_feasibility']], ['LOI', ['loi_signed']], ['Agreement', ['agreement_signed']],
  ['CPT approved', ['cpt_approved']], ['PESO applied', ['peso_applied']], ['PESO approved', ['peso_approved']],
]
export const TYPE_ORDER = ['Franchise', 'Private', 'SPP']
const NCR = ['Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad']
export const teamCity = c => (NCR.includes(c) ? 'Delhi NCR' : c)
const qisOf = d => Number(d.extra?.qis_count) || 0
const localDay = v => (v ? (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : isoDay(new Date(v))) : '')
const day10 = v => String(v || '').slice(0, 10)

export const sumQis = recs => recs.reduce((a, r) => a + r.qis, 0)
/** Sites behind the records; a station energized on two dates is one site. */
export const countSites = recs => new Set(recs.map(r => r.site)).size
export const valueOf = (recs, unit) => (unit === 'sites' ? countSites(recs) : sumQis(recs))

export function buildSummary({ deals, network, stages, cities, team, filters, months: chosen, today = isoDay(new Date()) }) {
  const cur = today.slice(0, 7)
  const keyOf = Object.fromEntries(stages.map(s => [s.id, s.key]))
  const regionOf = Object.fromEntries(cities.map(c => [c.name, c.region]))
  const till = isTill(chosen), months = till ? monthsTillNow(cur) : chosen
  const start = months[0] + '-01'
  const inM = d => !!d && (till ? d <= today : months.includes(d.slice(0, 7)))
  const rec = (d, day) => ({ site: 'd' + d.id, deal: d, city: d.city || 'Not set', type: d.site_type || 'Not set', qis: qisOf(d), day: day || '' })

  const picked = applyFilters(deals, { ...EMPTY_FILTERS, ...filters })
  const rows = picked.filter(d => !isTrackerSite(d))
  const alive = rows.filter(d => d.stage_category !== 'dropped')

  // ---- Energized: tracker + sites energized here that the tracker doesn't have yet (lib/energized.js)
  // Owner, stage, lead/deal and open/closed filters only exist on sites, so they apply through the site linked to a station.
  const bySite = !!(filters.owner?.length || filters.stage?.length || filters.recordType || filters.format)
  const pickedIds = new Set(picked.map(d => d.id))
  const dealOfStation = {}
  for (const d of deals) if (d.extra?.network_point_id) dealOfStation[String(d.extra.network_point_id)] = d
  const byId = Object.fromEntries(deals.map(d => [d.id, d]))
  const energized = energizationEvents(deals, network).map(e => {
    const deal = e.siteId ? byId[e.siteId] : dealOfStation[String(e.stationId)]
    return { site: e.stationId ? 'n' + e.stationId : 'd' + e.siteId, deal, name: e.name, city: e.city || 'Not set', type: e.siteType, qis: e.qis, day: e.date, source: e.source }
  }).filter(e => (bySite ? e.deal && pickedIds.has(e.deal.id)
    : (!filters.city?.length || filters.city.includes(e.city)) && (!filters.region?.length || filters.region.includes(regionOf[e.city])) && (!filters.siteType?.length || filters.siteType.includes(e.type))))

  // ---- Where every open site is now
  const hold = [], awaiting = [], open = []
  for (const d of alive) {
    if (d.stage_category === 'live') continue
    if (d.stage_category === 'hold') hold.push(rec(d))
    else if (isHandedOver(d)) awaiting.push(rec(d))
    else open.push(rec(d))
  }
  const stageRecs = keys => open.filter(r => keys.includes(keyOf[r.deal.stage_id]))

  // ---- Handovers: done only if the site is at Handover Done / Energized now. Otherwise pending, or missed once the expected date passes.
  const hoDay = d => localDay(d.extra?.ho_date || (d.stage_category !== 'live' ? d.stage_entered_at : ''))
  const ho = { done: alive.filter(isHandedOver).map(d => rec(d, hoDay(d))).filter(r => r.day), pending: [], missed: [], nodate: [] }
  for (const r of open) {
    const x = day10(r.deal.extra?.expected_ho)
    ;(!x ? ho.nodate : x < today ? ho.missed : ho.pending).push({ ...r, day: x })
  }
  // ---- Energizations: same three states by expected energization date
  const en = { done: energized.filter(e => e.day), pending: [], missed: [], nodate: [] }
  for (const r of [...open, ...awaiting]) {
    const x = day10(r.deal.extra?.expected_en)
    ;(!x ? en.nodate : x < today ? en.missed : en.pending).push({ ...r, day: x })
  }
  // ---- Created and dropped
  const made = alive.filter(d => !isBulkImport(d)).map(d => rec(d, addedDay(d)))
  const created = { leads: made.filter(r => r.deal.record_type === 'lead'), deals: made.filter(r => r.deal.record_type !== 'lead') }
  const dropped = rows.filter(d => d.stage_category === 'dropped').map(d => rec(d, localDay(d.stage_entered_at)))

  const within = test => ({
    ho: { done: ho.done.filter(test), pending: ho.pending.filter(test), missed: ho.missed.filter(test) },
    en: { done: en.done.filter(test), pending: en.pending.filter(test), missed: en.missed.filter(test) },
    leads: created.leads.filter(test), deals: created.deals.filter(test),
  })
  const period = within(r => inM(r.day))

  // Rows of the period table: one per month, or the weeks of a single month
  const spans = till || months.length > 1
    ? [...(till ? [{ key: 'before', label: `Before ${monthName(months[0])}`, from: '0000', to: start, before: true }] : []), ...months.map(m => ({ key: m, label: monthName(m), from: m + '-01', to: lastDay(m), now: m === cur }))]
    : weeksOf(months[0]).map(w => ({ ...w, now: today >= w.from && today <= w.to }))
  const timeline = spans.map(s => ({ ...s, ...within(r => inM(r.day) && (s.before ? r.day < start : r.day >= s.from && r.day <= s.to)) }))
    .filter(s => !s.before || [s.leads, s.deals, ...Object.values(s.ho), ...Object.values(s.en)].some(v => v.length))

  // ---- City rows
  const targetsOn = !bySite && !filters.siteType?.length
  const shownCity = c => (!filters.city?.length || filters.city.includes(c)) && (!filters.region?.length || filters.region.includes(regionOf[c]))
  const group = recs => recs.reduce((o, r) => { (o[r.city] ||= []).push(r); return o }, {})
  const g = {
    live: group(energized), hold: group(hold), awaiting: group(awaiting), open: group(open),
    ho: Object.fromEntries(['done', 'pending', 'missed'].map(k => [k, group(period.ho[k])])),
    en: Object.fromEntries(['done', 'pending', 'missed'].map(k => [k, group(period.en[k])])),
  }
  const names = new Set([...(targetsOn ? Object.keys(FY_TARGETS).filter(shownCity) : []), ...[g.live, g.hold, g.awaiting, g.open, ...Object.values(g.ho), ...Object.values(g.en)].flatMap(Object.keys)])
  const rank = c => { const i = REGIONS.indexOf(regionOf[c]); return i < 0 ? 9 : i }
  const cityRows = [...names].map(c => {
    const x = {
      city: c, region: regionOf[c] || '', target: targetsOn ? FY_TARGETS[c] || 0 : 0,
      live: g.live[c] || [], hold: g.hold[c] || [], awaiting: g.awaiting[c] || [], open: g.open[c] || [],
      ho: { done: g.ho.done[c] || [], pending: g.ho.pending[c] || [], missed: g.ho.missed[c] || [] },
      en: { done: g.en.done[c] || [], pending: g.en.pending[c] || [], missed: g.en.missed[c] || [] },
    }
    x.short = Math.max(0, x.target - sumQis(x.live))
    x.toFind = Math.max(0, x.short - sumQis(x.awaiting) - sumQis(x.open))
    x.quiet = !x.short && ![x.hold, x.awaiting, x.open, ...Object.values(x.ho), ...Object.values(x.en)].some(v => v.length)
    return x
  }).sort((a, b) => rank(a.city) - rank(b.city) || b.target - a.target || sumQis(b.live) - sumQis(a.live) || a.city.localeCompare(b.city))

  const target = targetsOn ? Object.entries(FY_TARGETS).filter(([c]) => shownCity(c)).reduce((a, [, n]) => a + n, 0) : 0

  // Handover target of the months picked. null = no target for this view (till today, a stage/owner filter, or months without one).
  // PA isn't split into Franchise and Private, so it only counts when both are in view.
  const types = filters.siteType?.length ? filters.siteType : TYPE_ORDER
  const hoTargetOf = (key, on) => {
    const sets = on && !till && !bySite ? months.map(m => HO_TARGETS[m]?.[key]).filter(Boolean) : []
    return sets.length ? sets.flatMap(Object.entries).filter(([c]) => shownCity(c)).reduce((o, [c, n]) => ({ ...o, [c]: (o[c] || 0) + n }), {}) : null
  }
  const hoCity = { pa: hoTargetOf('pa', types.includes('Franchise') && types.includes('Private')), spp: hoTargetOf('spp', types.includes('SPP')) }
  const addUp = o => (o ? Object.values(o).reduce((x, n) => x + n, 0) : null)
  const hoTarget = { pa: addUp(hoCity.pa), spp: addUp(hoCity.spp), months: months.filter(m => HO_TARGETS[m]) }

  // Everything added by hand, by the day it was added, dropped ones included (they are shown apart and never counted)
  const inflow = rows.filter(d => !isBulkImport(d)).map(d => rec(d, addedDay(d)))

  return {
    today, cur, months, till, fyStart: fyStartOf(cur), multi: till || months.length > 1, timeline, period, ho, en, open, hold, awaiting, energized, stageRecs, cityRows, target, targetsOn, hoTarget, hoCity, rowRecs: alive.map(d => rec(d)), inflow,
    siteTypes: filters.siteType?.length ? TYPE_ORDER.filter(t => filters.siteType.includes(t)) : TYPE_ORDER,
    short: Math.max(0, target - sumQis(energized)),
    team: teamRows({ team, regionOf, filters, months, cur, rec, inM, acq: alive.filter(d => ['Franchise', 'Private'].includes(d.site_type)), hoDay, dropped: dropped.filter(r => ['Franchise', 'Private'].includes(r.type)) }),
  }
}

/** The same summary with every list cut down to some site types. City targets aren't set by site type, so they switch off. */
export function onlyTypes(s, types) {
  const cut = v => Array.isArray(v) ? (v[0]?.site !== undefined ? v.filter(r => types.includes(r.type)) : v.map(cut))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cut(x)])) : v
  return { ...cut(s), targetsOn: false }
}

/** Weeks of a month as used across the app: 1–7, 8–14, 15–21, 22–end. */
export const weeksOf = m => [[1, 7], [8, 14], [15, 21], [22, +lastDay(m).slice(8)]].map(([a, b], i) => ({
  key: `${m}-${a}`, label: `W${i + 1} · ${a}–${b} ${monthName(m, { month: 'short' })}`, from: `${m}-${String(a).padStart(2, '0')}`, to: `${m}-${String(b).padStart(2, '0')}`,
}))

/**
 * Acquisition team (Franchise + Private). City team rows count sites by the site's city; people count the sites they own.
 * Zonal heads don't bring in sites: they are only part of the head count, split equally over the cities they cover.
 */
function teamRows({ team, regionOf, filters, months, cur, rec, inM, acq, hoDay, dropped }) {
  const sets = {
    added: acq.filter(d => !isBulkImport(d)).map(d => rec(d, addedDay(d))).filter(r => inM(r.day)),
    ho: acq.filter(isHandedOver).map(d => rec(d, hoDay(d))).filter(r => inM(r.day)),
    en: acq.filter(d => d.stage_category === 'live').map(d => rec(d, day10(d.extra?.energized_on))).filter(r => inM(r.day)),
    dropped: dropped.filter(r => inM(r.day)),
  }
  const pick = test => Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, v.filter(test)]))
  const people = team.filter(t => t.is_active && (t.base_city || t.covers?.length))
  const bases = {}
  for (const t of people) for (const c of t.covers?.length ? t.covers : [t.base_city]) {
    const b = (bases[c] ||= { base: c, n: 0, heads: [], members: [] })
    b.n += t.covers?.length ? 1 / t.covers.length : 1
    if (t.covers?.length) b.heads.push(t.name); else b.members.push(t)
  }
  const regionOfBase = c => (c === 'Delhi NCR' ? 'North' : regionOf[c] || '')
  const citiesOf = c => (c === 'Delhi NCR' ? NCR : [c])
  const ok = b => (!filters.region?.length || filters.region.includes(regionOfBase(b.base))) && (!filters.city?.length || citiesOf(b.base).some(c => filters.city.includes(c)))
    && (!filters.owner?.length || b.members.some(t => filters.owner.includes(t.name)) || b.heads.some(n => filters.owner.includes(n)))
  const teams = Object.values(bases).filter(ok).map(b => ({
    ...b, region: regionOfBase(b.base), ...pick(r => teamCity(r.city) === b.base),
    people: b.members.filter(t => !filters.owner?.length || filters.owner.includes(t.name)).map(t => ({ name: t.name, ...pick(r => r.deal.owner === t.name) })).sort((x, y) => sumQis(y.ho) - sumQis(x.ho) || sumQis(y.added) - sumQis(x.added)),
  }))
  const covered = new Set(teams.map(t => t.base))
  const rest = pick(r => !covered.has(teamCity(r.city)))
  if (Object.values(rest).some(v => v.length)) teams.push({ base: 'Other cities', region: '', n: 0, heads: [], members: [], people: [], ...rest })
  const rank = r => { const i = REGIONS.indexOf(r); return i < 0 ? 9 : i }
  teams.sort((a, b) => rank(a.region) - rank(b.region) || b.n - a.n)
  return { teams, total: { ...sets, n: teams.reduce((a, t) => a + t.n, 0) }, monthsElapsed: Math.max(1, months.filter(m => m <= cur).length) }
}
export { thisMonth }
