import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/supabase'
import { useDeals, EMPTY_FILTERS, fetchNetworkPoints } from '../lib/deals'
import { useConfig } from '../lib/config'
import { useSessionState } from '../lib/session'
import { buildSummary, countSites, sumQis, PIPE_STAGES } from '../lib/summary'
import { isTill, monthsLabel, thisMonth, TILL } from '../lib/months'
import { exportWorkbook, DEAL_COLUMNS } from '../lib/excel'
import { fmtDate, fmtNum, INTENTS, SITE_FORMATS } from '../lib/format'
import DealFilters from '../components/DealFilters'
import MonthPicker from '../components/MonthPicker'
import FranchisePayments from '../components/FranchisePayments'
import { PlanTable, TypeSplit, SiteTypeChip } from '../components/Forecast'
import { PageLoader, Modal, useToast } from '../components/ui'
import { DashCtx, Num, PlusBox, Section, Switch, Tile } from '../components/dash/bits'
import { TargetTable, MonthsTable, PipelineTables } from '../components/dash/CeoTables'
import PeriodTable from '../components/dash/PeriodTable'
import AgeingTable from '../components/dash/AgeingTable'
import TeamTable from '../components/dash/TeamTable'

/** One page, one picture: tiles, then months, cities, ageing, money and team. Every number opens its sites. */
export default function Dashboard() {
  const { deals, loading, reload } = useDeals()
  const { stages = [], team = [], cities = [], ready } = useConfig()
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [network, setNetwork] = useState(null)
  const [filters, setFilters] = useSessionState('dash:filters', EMPTY_FILTERS)
  const [months, setMonths] = useSessionState('dash:months', () => [thisMonth()])
  const [unit, setUnit] = useSessionState('dash:unit', 'qis')
  const [weeks, setWeeks] = useSessionState('dash:weeks', false)
  const [list, setList] = useState(null) // { title, recs }
  const [exporting, setExporting] = useState(false)
  useEffect(() => { fetchNetworkPoints().then(setNetwork).catch(() => setNetwork([])) }, [])

  const s = useMemo(() => (deals && ready && network ? { ...buildSummary({ deals, network, stages, cities, team, filters, months }), stageKey: Object.fromEntries(stages.map(x => [x.id, x.key])) } : null),
    [deals, ready, network, stages, cities, team, filters, months])
  if (loading || !s) return <PageLoader />

  const label = monthsLabel(months), till = isTill(months), multi = s.multi
  const { period: p } = s
  const open = (title, recs) => setList({ title, recs })
  // Dates missed before the months shown still need action, so they're one click away when this month is ticked
  const earlier = k => (!till && months.includes(s.cur) ? s[k].missed.filter(r => r.day < months[0]) : [])
  const extra = k => {
    const old = earlier(k), none = s[k].nodate
    return (old.length > 0 || none.length > 0) && <>{old.length > 0 && <span className="mr-3"><Num recs={old} title={`Expected ${k === 'ho' ? 'handover' : 'energization'} date missed before ${monthsLabel([months[0]])}`} className="font-semibold text-red-600" /> missed earlier</span>}
      {none.length > 0 && <span><Num recs={none} title={`No expected ${k === 'ho' ? 'handover' : 'energization'} date`} className="font-semibold text-slate-700" /> with no date</span>}</>
  }
  const live = sumQis(s.energized)

  return (
    <DashCtx.Provider value={{ unit, open }}>
      <div className="mx-auto max-w-[1500px] space-y-4 p-4 sm:p-6 print:p-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-xl font-extrabold text-navy-900">Dashboard</h1>
          <Switch value={unit} onChange={setUnit} options={[['qis', 'QIS'], ['sites', 'Sites']]} />
          <button className="btn-secondary print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</button>
          {isAdmin && <button className="btn-secondary print:hidden" disabled={exporting} title="Everything on this page, for the filters and months selected" onClick={async () => {
            setExporting(true)
            try { await exportDashboard(s, filters, label); toast('Excel downloaded') } catch (e) { toast(errMsg(e), 'error') } finally { setExporting(false) }
          }}><Download className="h-4 w-4" />{exporting ? 'Preparing…' : 'Excel'}</button>}
        </div>
        <DealFilters prefix={<>
          <button type="button" aria-pressed={till} onClick={() => setMonths(till ? [thisMonth()] : TILL)} title="Everything up to today" className={`input w-auto whitespace-nowrap font-semibold ${till ? '!border-navy-900 !bg-navy-900 !text-white' : ''}`}>Till today</button>
          <MonthPicker value={till ? [] : months} onChange={setMonths} emptyLabel="Pick months" />
        </>} value={filters} onChange={setFilters} show={['region', 'city', 'owner', 'type', 'stage', 'siteType', 'format']} />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Energized till today" recs={s.energized} tone="text-emerald-700" sub={s.target && unit === 'qis' ? `${Math.round((100 * live) / s.target)}% of ${fmtNum(s.target)} FY target` : null} />
          {s.target > 0 && unit === 'qis' ? <Tile label="Short of FY target" value={fmtNum(s.short)} tone="text-amber-700" sub="target − energized" /> : <Tile label="On hold" recs={s.hold} tone="text-amber-700" />}
          <Tile label="Handed over, not live" recs={s.awaiting} sub={<Link to="/app/deployment" className="font-semibold text-brand-700 hover:underline">Track in Deployment</Link>} />
          <Tile label="Open pipeline" recs={s.open} sub={s.target > 0 && unit === 'qis' && s.hold.length > 0 ? <><Num recs={s.hold} title="On hold" className="font-semibold text-amber-700" /> more on hold</> : null} />
        </div>

        {multi ? (
          <Section title="Month by month" note={<><span className="mr-4">Handover: {extra('ho') || 'all dated'}</span><span>Energization: {extra('en') || 'all dated'}</span></>}><PeriodTable s={s} label={label} /></Section>
        ) : (
          <Section title={label} right={<button type="button" aria-expanded={weeks} onClick={() => setWeeks(x => !x)} className="flex items-center text-xs font-semibold text-slate-600 hover:text-slate-900"><PlusBox open={weeks} />Week by week</button>}>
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
        )}

        <TargetTable s={s} />
        <MonthsTable s={s} />
        <PipelineTables s={s} />
        <TeamTable s={s} label={label} />
        <AgeingTable s={s} />
        <Section title="Franchise payments" right={<Link to="/app/acquisition?tab=payments" className="text-xs font-semibold text-brand-700 hover:underline">Open in Acquisition Desk</Link>}>
          <div className="p-4"><FranchisePayments filters={filters} months={months} compact /></div>
        </Section>
      </div>
      <SitesModal list={list} onClose={() => setList(null)} deals={deals} reload={reload} />
    </DashCtx.Provider>
  )
}

/** The sites behind a number. Open sites can be edited in place; energized ones show the energization date and source. */
function SitesModal({ list, onClose, deals, reload }) {
  const [type, setType] = useState('')
  useEffect(() => { setType('') }, [list])
  if (!list) return null
  const events = list.recs.some(r => r.source)
  const recs = list.recs.filter(r => !type || r.type === type)
  const byId = Object.fromEntries(deals.map(d => [d.id, d]))
  const rows = events ? [] : list.recs.map(r => byId[r.deal.id] || r.deal) // latest values after an edit
  const types = [...new Set(list.recs.map(r => r.type))]
  return (
    <Modal open onClose={onClose} wide="xl" title={`${list.title} · ${fmtNum(sumQis(recs))} QIS · ${countSites(recs)} sites`} footer={<button className="btn-primary" onClick={onClose}>Close</button>}>
      {!events ? <>
        <TypeSplit rows={rows} value={type} onChange={setType} />
        <div className="max-h-[62vh] overflow-auto"><PlanTable rows={rows.filter(r => !type || (r.site_type || 'Not set') === type)} onChanged={reload} /></div>
      </> : <>
        <div className="mb-3 flex flex-wrap gap-2 text-sm">{types.length > 1 && ['', ...types].map(t => {
          const xs = list.recs.filter(r => !t || r.type === t)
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

// ---------- Excel: the same records as on screen ----------
async function exportDashboard(s, filters, label) {
  const up = recs => Math.ceil(sumQis(recs) - 1e-6)
  const list = xs => (xs?.length ? xs.join(', ') : 'All')
  const stageName = Object.fromEntries(s.ageStages.map(x => [String(x.id), x.name]))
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
