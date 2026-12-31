import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/supabase'
import { useDeals, EMPTY_FILTERS, fetchNetworkPoints } from '../lib/deals'
import { useConfig } from '../lib/config'
import { useSessionState } from '../lib/session'
import { buildSummary, countSites, sumQis, valueOf, PIPE_STAGES } from '../lib/summary'
import { isTill, monthsLabel, thisMonth, TILL } from '../lib/months'
import { exportWorkbook, DEAL_COLUMNS } from '../lib/excel'
import { fmtDate, fmtNum, INTENTS, SITE_FORMATS } from '../lib/format'
import DealFilters from '../components/DealFilters'
import MonthPicker from '../components/MonthPicker'
import FranchisePayments from '../components/FranchisePayments'
import { PlanTable, TypeSplit, SiteTypeChip } from '../components/Forecast'
import { PageLoader, Modal, useToast } from '../components/ui'
import MultiSelect from '../components/MultiSelect'
import { X } from 'lucide-react'
import { DashCtx, Num, Section, Switch } from '../components/dash/bits'
import { PipelineTables } from '../components/dash/CeoTables'
import CityProgress from '../components/dash/CityProgress'
import MomSection from '../components/dash/MomSection'
import EmailReport from '../components/dash/EmailReport'
import { Snapshot, MonthTiles } from '../components/dash/TopTiles'
import CreatedTable from '../components/dash/CreatedTable'
import TeamTable from '../components/dash/TeamTable'

/** One page, one picture: tiles, then months, cities, ageing, money and team. Every number opens its sites. */
export default function Dashboard() {
  const { deals, loading, reload } = useDeals()
  const { stages = [], team = [], cities = [], hoTargets, ready, reload: reloadConfig } = useConfig()
  const { isAdmin, profile } = useAuth()
  const toast = useToast()
  const [network, setNetwork] = useState(null)
  const [filters, setFilters] = useSessionState('dash:filters:v2', EMPTY_FILTERS)
  const [months, setMonths] = useSessionState('dash:months', () => [thisMonth()])
  const [unit, setUnit] = useSessionState('dash:unit', 'qis')
  const [list, setList] = useState(null) // { title, recs, sum? }  sum = { parts: [{ k, h, recs }], unit } for a number that adds up several columns
  const [exporting, setExporting] = useState(false)
  useEffect(() => { fetchNetworkPoints().then(setNetwork).catch(() => setNetwork([])) }, [])

  // Owner and open/closed aren't offered on the Dashboard; drop any left over from before
  const f = useMemo(() => ({ ...filters, owner: [], format: '' }), [filters])
  const all = useMemo(() => (deals && ready && network ? buildSummary({ deals, network, stages, cities, team, filters: EMPTY_FILTERS, months: TILL }) : null), [deals, ready, network, stages, cities, team])
  const s = useMemo(() => (deals && ready && network ? { ...buildSummary({ deals, network, stages, cities, team, filters: f, months, hoTargets }), stageKey: Object.fromEntries(stages.map(x => [x.id, x.key])), stageName: Object.fromEntries(stages.map(x => [String(x.id), x.name])) } : null),
    [deals, ready, network, stages, cities, team, f, months, hoTargets])
  // City progress and the MoM tables have their own Franchise / Private / SPP ticks, so they get every site type whatever the filter above says
  const sMom = useMemo(() => (!s ? null : !f.siteType?.length ? s : { ...buildSummary({ deals, network, stages, cities, team, filters: { ...f, siteType: [] }, months, hoTargets }), stageKey: s.stageKey, stageName: s.stageName }),
    [s, f, deals, network, stages, cities, team, months, hoTargets])
  if (loading || !s || !all) return <PageLoader />

  const label = monthsLabel(months), till = isTill(months)
  const open = (title, recs, sum) => setList({ title, recs, sum })

  return (
    <DashCtx.Provider value={{ unit, open, reload }}>
      <div className="mx-auto max-w-[1500px] space-y-4 p-4 sm:p-6 print:p-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-xl font-extrabold text-navy-900">Dashboard</h1>
          <Switch value={unit} onChange={setUnit} options={[['qis', 'QIS'], ['sites', 'Sites']]} />
          <button className="btn-secondary print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</button>
          {isAdmin && <EmailReport data={{ deals, network, stages, cities, team }} profile={profile} />}
          {isAdmin && <button className="btn-secondary print:hidden" disabled={exporting} title="Everything on this page, for the filters and months selected" onClick={async () => {
            setExporting(true)
            try { await exportDashboard(s, f, label); toast('Excel downloaded') } catch (e) { toast(errMsg(e), 'error') } finally { setExporting(false) }
          }}><Download className="h-4 w-4" />{exporting ? 'Preparing…' : 'Excel'}</button>}
        </div>
        <Snapshot all={all} />
        <DealFilters prefix={<>
          <button type="button" aria-pressed={till} onClick={() => setMonths(till ? [thisMonth()] : TILL)} title="Everything up to today" className={`input w-auto whitespace-nowrap font-semibold ${till ? '!border-navy-900 !bg-navy-900 !text-white' : ''}`}>Till today</button>
          <MonthPicker value={till ? [] : months} onChange={setMonths} emptyLabel="Pick months" />
        </>} value={filters} onChange={setFilters} show={['region', 'city', 'type', 'stage', 'siteType']} compact />

        <MonthTiles s={s} label={label} months={months} till={till} />
        <CityProgress s={sMom} deals={deals} canEdit={isAdmin} onTargets={reloadConfig} />
        <MomSection s={sMom} canEdit={isAdmin} onTargets={reloadConfig} />
        <PipelineTables s={s} />
        <TeamTable s={s} label={label} />
        <CreatedTable s={s} />
        <Section title="Franchise payments" right={<Link to="/app/acquisition?tab=payments" className="text-xs font-semibold text-brand-700 hover:underline">Open in Acquisition Desk</Link>}>
          <div className="p-4"><FranchisePayments filters={f} months={months} compact /></div>
        </Section>
      </div>
      <SitesModal list={list} onClose={() => setList(null)} deals={deals} reload={reload} cities={cities} />
    </DashCtx.Provider>
  )
}

/** The sites behind a number. Open sites can be edited in place; energized ones show the energization date and source. */
const NO_F = { q: '', region: [], city: [], owner: [], stage: [] }
function SitesModal({ list, onClose, deals, reload, cities = [] }) {
  const [type, setType] = useState('')
  const [f, setF] = useState(NO_F)
  const [part, setPart] = useState('')
  useEffect(() => { setType(''); setF(NO_F); setPart('') }, [list])
  if (!list) return null
  const regionOf = Object.fromEntries(cities.map(c => [c.name, c.region]))
  const byId = Object.fromEntries(deals.map(d => [d.id, d]))
  const dealOf = r => (r.deal ? byId[r.deal.id] || r.deal : null) // latest values after an edit
  const regionOfRec = r => dealOf(r)?.region || regionOf[r.city] || 'Not set'
  const ownerOf = r => dealOf(r)?.owner || 'Not set'
  const stageOf = r => dealOf(r)?.stage_name || (r.source ? 'Energized' : 'Not set')
  const opts = get => [...new Set(list.recs.map(get))].sort().map(v => ({ value: v, label: v }))
  const q = f.q.trim().toLowerCase()
  const match = r => (!f.region.length || f.region.includes(regionOfRec(r))) && (!f.city.length || f.city.includes(r.city)) && (!f.owner.length || f.owner.includes(ownerOf(r))) && (!f.stage.length || f.stage.includes(stageOf(r)))
    && (!q || [r.name, dealOf(r)?.name, dealOf(r)?.site_code, r.city, ownerOf(r)].some(v => v && String(v).toLowerCase().includes(q)))
  // A total that adds up several columns: the same total here, split by column. Clicking a column lists only its sites.
  const parts = (list.sum?.parts || []).map(p => ({ ...p, recs: p.recs.filter(r => match(r) && (!type || r.type === type)) }))
  // It lists a site under every column that counts it, so the rows add up to the number clicked
  const groups = list.sum ? list.sum.parts.filter(p => !part || p.k === part).map(p => ({ h: p.h, recs: p.recs.filter(match) })) : null
  const base = list.sum ? list.sum.parts.flatMap(p => p.recs) : list.recs
  const kept = groups ? groups.flatMap(g => g.recs) : list.recs.filter(match)
  const count = xs => (groups ? xs.length : countSites(xs))
  const ofType = d => !type || (d.site_type || 'Not set') === type
  const events = list.recs.some(r => r.source)
  const recs = kept.filter(r => !type || r.type === type)
  const rows = events ? [] : kept.map(dealOf)
  const types = [...new Set(kept.map(r => r.type))]
  const any = f.q || f.region.length || f.city.length || f.owner.length || f.stage.length
  const set = patch => setF(x => ({ ...x, ...patch }))
  return (
    <Modal open onClose={onClose} wide="xl" title={`${list.title} · ${fmtNum(sumQis(recs))} QIS · ${count(recs)} sites`} footer={<button className="btn-primary" onClick={onClose}>Close</button>}>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 [&_.input]:!min-w-0 [&_.input]:!py-1.5 [&_.input]:!text-sm">
        <input className="input w-48" placeholder="Search site, ID, owner" value={f.q} onChange={e => set({ q: e.target.value })} />
        <MultiSelect allLabel="All regions" noun="regions" value={f.region} onChange={region => set({ region })} options={opts(regionOfRec)} />
        <MultiSelect allLabel="All cities" noun="cities" value={f.city} onChange={city => set({ city })} options={opts(r => r.city)} />
        <MultiSelect allLabel="All owners" noun="owners" value={f.owner} onChange={owner => set({ owner })} options={opts(ownerOf)} />
        <MultiSelect allLabel="All stages" noun="stages" value={f.stage} onChange={stage => set({ stage })} options={opts(stageOf)} />
        {any ? <button className="btn-ghost !px-2 !py-1.5 text-sm" onClick={() => setF(NO_F)}><X className="h-4 w-4" />Clear</button> : null}
        {any ? <span className="text-xs text-slate-500">{count(kept)} of {count(base)} sites</span> : null}
      </div>
      {parts.length > 0 && <SumStrip parts={parts} unit={list.sum.unit} value={part} onChange={setPart} />}
      {!events ? <>
        <TypeSplit rows={rows} value={type} onChange={setType} />
        <div className="max-h-[62vh] overflow-auto"><PlanTable rows={rows.filter(ofType)} groups={groups?.map(g => ({ h: g.h, rows: g.recs.map(dealOf).filter(ofType) }))} onChanged={reload} /></div>
      </> : <>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">{types.length > 1 && ['', ...types].map(t => {
          const xs = kept.filter(r => !t || r.type === t)
          return <button key={t} onClick={() => setType(t)} className={`rounded-lg border px-2.5 py-1 ${type === t ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 hover:bg-slate-50'}`}>{t || 'All'} <b>{fmtNum(sumQis(xs))}</b> QIS · {countSites(xs)} sites</button>
        })}</div>
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white"><tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-600">{['Site', 'City', 'Type', 'QIS', 'Energized on', 'Source'].map(h => <th key={h} className={`px-2 py-2 ${h === 'QIS' ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{[...recs].sort((a, b) => String(b.day).localeCompare(String(a.day)) || b.qis - a.qis).map((r, i) => (
              <tr key={i}><td className="px-2 py-1.5 font-semibold">{r.deal ? <Link to={`/app/deals/${r.deal.id}`} className="text-brand-700 hover:underline">{r.name}</Link> : r.name}</td><td className="px-2">{r.city}</td><td className="px-2"><SiteTypeChip t={r.type} /></td><td className="px-2 text-right font-semibold">{fmtNum(r.qis)}</td><td className="whitespace-nowrap px-2">{r.day ? fmtDate(r.day) : '—'}</td><td className="px-2 text-slate-500">{r.source}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </>}
    </Modal>
  )
}

/** The total clicked on, and the columns it adds up: "202 = Under disn 84 + ...". A site in two columns is in the total twice. */
function SumStrip({ parts, unit, value, onChange }) {
  const val = recs => valueOf(recs, unit), all = parts.flatMap(p => p.recs), word = unit === 'sites' ? '' : ' QIS'
  const btn = on => `rounded-lg border px-2.5 py-1 ${on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white hover:bg-slate-50'}`
  return (
    <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange('')} className={btn(!value)}>Total <b>{fmtNum(parts.reduce((a, p) => a + val(p.recs), 0))}</b>{word}</button>
        {parts.map((p, i) => <Fragment key={p.k}><span className="text-slate-500">{i ? '+' : '='}</span><button type="button" aria-pressed={value === p.k} onClick={() => onChange(value === p.k ? '' : p.k)} className={btn(value === p.k)}>{p.h} <b>{fmtNum(val(p.recs))}</b></button></Fragment>)}
      </div>
      <p className="mt-1 text-xs text-slate-600">{countSites(all)} different sites. A site that moved through two stages is counted and listed under both.</p>
    </div>
  )
}

// ---------- Excel: the same records as on screen ----------
async function exportDashboard(s, filters, label) {
  const up = recs => Math.ceil(sumQis(recs) - 1e-6)
  const list = xs => (xs?.length ? xs.join(', ') : 'All')
  const stageName = s.stageName
  const flows = r => ({ ho_done: up(r.ho.done), ho_pend: up(r.ho.pending), ho_miss: up(r.ho.missed), en_done: up(r.en.done), en_pend: up(r.en.pending), en_miss: up(r.en.missed) })
  const flowCols = [['ho_done', 'Handover done'], ['ho_pend', 'Handover pending'], ['ho_miss', 'Handover missed'], ['en_done', 'Energization done'], ['en_pend', 'Energization pending'], ['en_miss', 'Energization missed']]
  const inStage = (recs, keys) => recs.filter(r => keys.includes(s.stageKey[r.deal.stage_id]))
  const sites = recs => recs.map(r => r.deal).map(r => ({ ...r, ...(r.extra || {}), intent: INTENTS[r.extra?.intent]?.label ?? null, site_format: SITE_FORMATS[r.extra?.site_format] ?? null }))
  const sheet = (name, recs) => ({ name, rows: sites(recs), columns: DEAL_COLUMNS })
  await exportWorkbook([
    { name: 'Filters', columns: [['k', 'Filter'], ['v', 'Selected']], rows: [['Months', label], ['Regions', list(filters.region)], ['Cities', list(filters.city)], ['Owners', list(filters.owner)], ['Site types', list(filters.siteType)],
      ['Leads / deals', filters.recordType || 'All'], ['Stages', list((filters.stage || []).map(id => stageName[String(id)] || id))], ['Open / closed', filters.format || 'All'], ['Unit', 'QIS, rounded up'], ['Downloaded at', new Date().toLocaleString('en-IN')]].map(([k, v]) => ({ k, v })) },
    { name: 'City summary', columns: [['city', 'City'], ['target', 'FY target'], ['live', 'Energized'], ['short', 'Short'], ['find', 'To find'], ...flowCols, ['open', 'Open pipeline'], ...PIPE_STAGES.map(([l]) => [l, l]), ['awaiting', 'Handed over, not live'], ['hold', 'On hold']],
      rows: s.cityRows.map(r => ({ city: r.city, target: s.targetsOn ? r.target : '', live: up(r.live), short: s.targetsOn ? r.short : '', find: s.targetsOn ? Math.ceil(r.toFind - 1e-6) : '', ...flows(r), open: up(r.open), ...Object.fromEntries(PIPE_STAGES.map(([l, k]) => [l, up(inStage(r.open, k))])), awaiting: up(r.awaiting), hold: up(r.hold) })) },
    { name: s.multi ? 'Month by month' : 'Week by week', columns: [['label', 'Period'], ...flowCols, ['leads', 'Leads added'], ['deals', 'Deals added']], rows: s.timeline.map(r => ({ label: r.label, ...flows(r), leads: up(r.leads), deals: up(r.deals) })) },
    { name: 'Team', columns: [['base', 'Team'], ['person', 'Person'], ['n', 'People'], ['added', 'Added'], ['ho', 'Handed over'], ['en', 'Energized'], ['dropped', 'Dropped']],
      rows: s.team.teams.flatMap(t => [{ base: t.base, n: Math.round(t.n * 10) / 10, added: up(t.added), ho: up(t.ho), en: up(t.en), dropped: up(t.dropped) }, ...t.people.map(x => ({ base: t.base, person: x.name, added: up(x.added), ho: up(x.ho), en: up(x.en), dropped: up(x.dropped) }))]) },
    sheet('Handed over', s.period.ho.done), sheet('HO pending', s.period.ho.pending), sheet('HO missed', s.period.ho.missed), sheet('No HO date', s.ho.nodate),
    { name: 'Energized', columns: [['name', 'Site'], ['city', 'City'], ['type', 'Site type'], ['qis', 'QIS'], ['day', 'Energized on'], ['source', 'Source']], rows: s.period.en.done.map(({ name, city, type, qis, day, source }) => ({ name, city, type, qis, day, source })) },
    sheet('EN pending', s.period.en.pending), sheet('EN missed', s.period.en.missed), sheet('Open pipeline', s.open), sheet('HO not live', s.awaiting), sheet('On hold', s.hold),
  ], `sitekhojo-dashboard-${s.today}`)
}
