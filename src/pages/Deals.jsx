import { useMemo, useState, useEffect, useCallback } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Table2, Columns3, Download, Upload, Rows3, Plus, Handshake, ArrowUpDown } from 'lucide-react'
import { useDeals, applyFilters, EMPTY_FILTERS, isHandedOver } from '../lib/deals'
import { useAuth } from '../lib/auth'
import { useConfig, stagesFor } from '../lib/config'
import DealFilters from '../components/DealFilters'
import { SingleSelect } from '../components/MultiSelect'
import MonthPicker from '../components/MonthPicker'
import { useSessionState } from '../lib/session'
import { StageBadge, PageLoader, Empty, Pill, useToast } from '../components/ui'
import { fmtNum, fmtDate, fmtINR, daysInt, stageAgeTone, AGE_TONES, POWER_FEASIBILITY, RECORD_TYPES, INTENTS, SITE_FORMATS, tabLabel } from '../lib/format'
import { exportRows, DEAL_COLUMNS } from '../lib/excel'
import BulkAddModal from '../components/BulkAddModal'
import StageCell from '../components/StageCell'
import TypeCell from '../components/TypeCell'
import OwnerCell from '../components/OwnerCell'
import DateCell from '../components/DateCell'
import IntentCell from '../components/IntentCell'
import SppTypeCell from '../components/SppTypeCell'
import { sppTypeOf } from '../lib/spp'
import EditCell from '../components/EditCell'
import { ZONES } from '../lib/zones'
import { useTargets, matchSite, PRIORITIES, monthLabel } from '../lib/acquisition'
import { CHECKS, CHECK_TYPES, CHECK_COLUMNS, checkState, checkValues, fetchChecks, inCheckState } from '../lib/checks'
import { CheckCell, CheckSummary, CheckTick, confirmUndo } from '../components/SiteChecks'
import { errMsg } from '../lib/supabase'
import { useColumns, ColumnPicker, useHScroll, ScrollButtons, EdgeArrows } from '../components/TableTools'

const late = d => !!d && d < new Date().toISOString().slice(0, 10)

/** Franchise and Private have their own column choice. The first time, it starts from the choice already saved plus the new check columns. */
const CHECK_COLS_KEY = 'dealsColumns_checks_v1'
function seedCheckColumns() {
  try {
    if (localStorage.getItem(CHECK_COLS_KEY)) return
    const old = JSON.parse(localStorage.getItem('dealsColumns_v4') || 'null')
    if (Array.isArray(old)) localStorage.setItem(CHECK_COLS_KEY, JSON.stringify([...old, ...CHECKS.map(c => c.key)]))
  } catch { /* ignore */ }
}

/** The SPP list has its own column choice too: the one already saved, with SPP type added right after Stage. */
const SPP_COLS_KEY = 'dealsColumns_spp_v1'
function seedSppColumns() {
  try {
    if (localStorage.getItem(SPP_COLS_KEY)) return
    const old = JSON.parse(localStorage.getItem('dealsColumns_v4') || 'null')
    if (!Array.isArray(old)) return
    const at = old.indexOf('stage')
    localStorage.setItem(SPP_COLS_KEY, JSON.stringify(at < 0 ? [...old, 'spp_type'] : [...old.slice(0, at + 1), 'spp_type', ...old.slice(at + 1)]))
  } catch { /* ignore */ }
}

/** Filters are remembered per tab; a list opened from a link keeps its own copy, so the tab's own filters stay as they were. */
export default function Deals(props) {
  const { pathname, search } = useLocation()
  return <DealsList key={pathname + search} memory={`list:${pathname}${search}`} {...props} />
}

function DealsList({ fixedType, fixedSiteType, memory }) {
  const { deals, loading, reload } = useDeals()
  const { stages = [] } = useConfig()
  const { user, isAdmin } = useAuth()
  const [params] = useSearchParams()
  const list = k => (params.get(k) ? params.get(k).split(',') : [])
  const [filters, setFilters] = useSessionState(memory, () => ({
    ...EMPTY_FILTERS, q: params.get('q') || '', stage: list('stage'), city: list('city'), siteType: fixedSiteType ? [fixedSiteType] : list('siteType'), region: list('region'), owner: list('owner'),
    recordType: fixedType || params.get('type') || '', age: params.get('age') || '', from: params.get('from') || '', to: params.get('to') || '',
    ho: params.get('ho') || '', en: params.get('en') || '', openOnly: params.get('open') === '1', inPipe: params.get('inp') || '', pipeAt: params.get('at') || '', exit: params.get('exit') || '', worked: params.get('worked') || '', eho: params.get('eho') || '', een: params.get('een') || '', iocl: params.get('iocl') || '', cat: list('cat'),
  }))
  const fromCard = params.get('card')
  const [view, setView] = useState(() => localStorage.getItem('dealsView') || 'table')
  const [sort, setSort] = useSessionState(memory + ':sort', { key: 'created_at', dir: 'desc' })
  const [importOpen, setImportOpen] = useState(false)
  const nav = useNavigate()
  const { targets } = useTargets()
  const stop = e => e.stopPropagation()
  const toast = useToast()
  const hasChecks = !fixedSiteType || CHECK_TYPES.includes(fixedSiteType) // every list except SPP
  const isSpp = fixedSiteType === 'SPP'
  const [checks, setChecks] = useState(null)
  const [checksError, setChecksError] = useState(null)
  const [checkFilter, setCheckFilter] = useSessionState(memory + ':check', '')
  const [tick, setTick] = useState(null)
  const loadChecks = useCallback(() => { if (hasChecks) fetchChecks().then(c => { setChecks(c); setChecksError(null) }).catch(setChecksError) }, [hasChecks])
  useEffect(() => { loadChecks() }, [loadChecks])
  const COLS = [
    { key: 'id', label: 'ID', sort: 'site_code', td: 'font-mono text-xs text-slate-500', cell: d => d.site_code, locked: true },
    { key: 'type', label: 'Lead / Deal', sort: 'record_type', click: true, cell: d => <TypeCell deal={d} onChanged={reload} /> },
    { key: 'intent', label: 'Intent', sort: 'intent_sort', click: true, cell: d => <IntentCell deal={d} onChanged={reload} /> },
    { key: 'site', label: 'Site', sort: 'name', td: 'max-w-[260px]', locked: true, cell: d => <><div className="truncate font-semibold text-slate-900">{d.name}</div><div className="truncate text-xs text-slate-500">{[d.site_type, SITE_FORMATS[d.extra?.site_format], d.address].filter(Boolean).join(' · ') || '—'}{d.latitude === null && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-700">No location</span>}</div>{d.target && <div className="mt-0.5 truncate text-[11px] text-slate-600" title={`Priority location · month of acquisition ${d.target_month_label}`}><span className={`mr-1 rounded px-1 font-bold ${PRIORITIES[d.target.priority]?.cls}`}>{d.target.priority}</span>{d.target.name}</div>}</> },
    { key: 'zone', label: 'Zone', sort: 'zone', cell: d => (d.zone ? <span title={d.zone_name || ''} className={`rounded px-1.5 py-0.5 text-xs font-bold ${ZONES[d.zone]?.cls}`}>{d.zone}</span> : <span className="text-xs text-slate-300">—</span>) },
    { key: 'stage', label: 'Stage', sort: 'stage_order', click: true, cell: d => <StageCell deal={d} onChanged={reload} /> },
    ...(isSpp ? [{ key: 'spp_type', label: 'SPP type', sort: 'spp_group', click: true, cell: d => <SppTypeCell deal={d} onChanged={reload} /> }] : []),
    { key: 'qis', label: 'QIS', sort: 'qis', td: 'font-semibold', cell: d => fmtNum(d.qis) },
    { key: 'exp_ho', label: 'Expected HO', sort: 'exp_ho', td: 'whitespace-nowrap', click: true, cell: d => (isHandedOver(d) ? <span className="text-xs text-slate-400" title="Already handed over">Done</span> : <EditCell deal={d} field="expected_ho" label="Expected HO" onChanged={reload} className={late(d.extra?.expected_ho) ? 'font-semibold text-red-600' : ''} />) },
    { key: 'exp_en', label: 'Expected energisation', sort: 'exp_en', td: 'whitespace-nowrap', click: true, cell: d => (d.stage_category === 'live' ? <span className="text-xs text-slate-400" title="Already energized">Live</span> : <EditCell deal={d} field="expected_en" label="Expected energisation" onChanged={reload} className={late(d.extra?.expected_en) ? 'font-semibold text-red-600' : ''} />) },
    { key: 'days', label: 'Days in stage', sort: 'days_in_stage', td: 'whitespace-nowrap', cell: d => { const t = stageAgeTone(d.days_in_stage, d.stage_category); return <span title={t.label} className={`inline-block min-w-[2.5rem] rounded-md px-2 py-1 text-center text-sm font-bold ${t.cls}`}>{daysInt(d.days_in_stage) ?? '—'}</span> } },
    { key: 'city', label: 'City', sort: 'city', cell: d => <>{d.city}{d.region && <div className="text-[10px] text-slate-400">{d.region}</div>}</> },
    { key: 'site_type', label: 'Site type', sort: 'site_type', hidden: true, cell: d => d.site_type || '—' },
    { key: 'rent', label: 'Rent', sort: 'rent_expectation', cell: d => fmtINR(d.rent_expectation) },
    { key: 'power', label: 'Power', cell: d => <Pill className={POWER_FEASIBILITY[d.power_feasibility]?.cls}>{POWER_FEASIBILITY[d.power_feasibility]?.label}</Pill> },
    { key: 'ho', label: 'HO date', sort: 'ho_sort', td: 'whitespace-nowrap', click: true, cell: d => <DateCell deal={d} field="ho_date" label="Handover date" onChanged={reload} /> },
    { key: 'en', label: 'Energized', sort: 'en_sort', td: 'whitespace-nowrap', click: true, cell: d => <DateCell deal={d} field="energized_on" label="Energization date" onChanged={reload} /> },
    { key: 'owner', label: 'Owner', sort: 'owner', td: 'whitespace-nowrap', click: true, cell: d => <OwnerCell deal={d} onChanged={reload} /> },
    { key: 'landlord', label: 'Landlord', sort: 'landlord_name', hidden: true, cell: d => <>{d.landlord_name || '—'}{d.landlord_phone && <div className="text-[11px] text-slate-400">{d.landlord_phone}</div>}</> },
    { key: 'area', label: 'Area (sq ft)', sort: 'area_sqft', hidden: true, cell: d => d.area_sqft ?? '—' },
    { key: 'remarks', label: 'Remarks', hidden: true, td: 'max-w-[240px]', cell: d => <div className="truncate text-xs text-slate-600" title={d.remarks || ''}>{d.remarks || '—'}</div> },
    { key: 'comments', label: 'Comments', sort: 'comment_count', hidden: true, cell: d => d.comment_count || '—' },
    { key: 'created', label: 'Created', sort: 'created_at', td: 'whitespace-nowrap text-slate-500', cell: d => fmtDate(d.created_at) },
    ...(hasChecks ? CHECKS.map(c => ({ key: c.key, label: c.label, sort: `${c.key}_days`, click: true, cell: d => (!CHECK_TYPES.includes(d.site_type) ? <span className="text-xs text-slate-300" title="Only for Franchise and Private sites">—</span> : checks ? <CheckCell deal={d} check={c} onTick={setTick} onUndo={(x, k) => confirmUndo(x, k, toast, loadChecks)} /> : <span className="text-xs text-slate-400">{checksError ? "Couldn't load" : '…'}</span>) })) : []),
    { key: 'updated', label: 'Last updated', sort: 'updated_at', hidden: true, td: 'whitespace-nowrap text-slate-500', cell: d => fmtDate(d.updated_at) },
  ]
  if (hasChecks) seedCheckColumns()
  if (isSpp) seedSppColumns()
  const cols = useColumns(hasChecks ? CHECK_COLS_KEY : isSpp ? SPP_COLS_KEY : 'dealsColumns_v4', COLS)
  const hs = useHScroll()

  useEffect(() => { try { localStorage.setItem('dealsView', view) } catch { /* ignore */ } }, [view])

  const allRows = useMemo(() => {
    if (!deals) return []
    const r = applyFilters(deals, filters, user?.id).map(d => { const t = matchSite(d, targets); return { ...d, spp_group: sppTypeOf(d), qis: d.extra?.qis_count ?? null, ho_sort: d.extra?.ho_date ?? null, intent_sort: { hot: 1, warm: 2, cold: 3 }[d.extra?.intent] ?? null, en_sort: d.extra?.energized_on ?? null, exp_ho: d.extra?.expected_ho ?? null, exp_en: d.extra?.expected_en ?? null, target: t, target_priority: t?.priority || null, target_name: t?.name || null, target_month_label: t ? monthLabel(t.target_month) : null } })
      .map(d => { if (!hasChecks) return d; const c = Object.fromEntries(CHECKS.map(({ key }) => [key, checkState(checks?.[d.id]?.[key])])); return { ...d, checks: c, ...Object.fromEntries(CHECKS.map(({ key }) => [`${key}_days`, c[key].days])) } })
    const { key, dir } = sort
    return [...r].sort((a, b) => {
      const x = a[key], y = b[key]
      if (x === y) return 0
      if (x === null || x === undefined) return 1
      if (y === null || y === undefined) return -1
      return (x > y ? 1 : -1) * (dir === 'asc' ? 1 : -1)
    })
  }, [deals, filters, sort, user, targets, hasChecks, checks])
  const rows = useMemo(() => {
    if (!hasChecks || !checks || !checkFilter) return allRows
    const [key, state] = checkFilter.split(':')
    return allRows.filter(d => inCheckState(d, key, state))
  }, [allRows, hasChecks, checks, checkFilter])

  if (loading) return <PageLoader />

  const exportColumns = hasChecks ? [...DEAL_COLUMNS, ...CHECK_COLUMNS] : isSpp ? [...DEAL_COLUMNS, ['spp_group', 'SPP type']] : DEAL_COLUMNS

  const SortTh = ({ k, children, className = '' }) => (
    <th className={`th cursor-pointer select-none hover:text-slate-800 ${className}`} onClick={() => setSort(s => ({ key: k, dir: s.key === k && s.dir === 'desc' ? 'asc' : 'desc' }))}>
      <span className="inline-flex items-center gap-1">{children}<ArrowUpDown className={`h-3 w-3 ${sort.key === k ? 'text-brand-600' : 'text-slate-300'}`} /></span>
    </th>
  )

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-navy-900">{fixedSiteType ? tabLabel(fixedSiteType) : fixedType === 'lead' ? 'Leads' : fixedType === 'deal' ? 'Deals' : 'Leads & Deals'}</h1>
          <p className="text-sm text-slate-500">{rows.filter(r => r.stage_category !== 'dropped').length} of {deals.filter(d => (!fixedType || (d.record_type || 'deal') === fixedType) && (!fixedSiteType || d.site_type === fixedSiteType)).filter(d => d.stage_category !== 'dropped').length} {fixedType ? `${fixedType}s` : 'sites'}{fixedSiteType && <> · leads <b className="text-slate-700">{fmtNum(rows.filter(r => r.stage_category !== 'dropped' && r.record_type === 'lead').reduce((a, r) => a + (Number(r.qis) || 0), 0))} QIS</b> · deals <b className="text-slate-700">{fmtNum(rows.filter(r => r.stage_category !== 'dropped' && r.record_type !== 'lead').reduce((a, r) => a + (Number(r.qis) || 0), 0))} QIS</b></>} · <b className="text-slate-700">{fmtNum(rows.filter(r => r.stage_category !== 'dropped').reduce((a, r) => a + (Number(r.qis) || 0), 0))} QIS</b>{rows.some(r => r.stage_category === 'dropped') && <span className="text-slate-400"> · {rows.filter(r => r.stage_category === 'dropped').length} dropped shown, not counted</span>}</p>
        </div>
        <div className="flex-1" />
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
          {[['table', Table2, 'Table'], ['board', Columns3, 'Board']].map(([v, Icon, l]) => (
            <button key={v} onClick={() => setView(v)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold ${view === v ? 'bg-navy-900 text-white' : 'text-slate-600'}`}><Icon className="h-4 w-4" />{l}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {isAdmin && <button className="btn-secondary" disabled={hasChecks && !checks} onClick={() => exportRows(flatten(rows), exportColumns, `sitekhojo-deals-${new Date().toISOString().slice(0, 10)}`)}><Download className="h-4 w-4" />Excel</button>}
          {isAdmin && <button className="btn-secondary" disabled={hasChecks && !checks} onClick={() => exportRows(flatten(rows), exportColumns, `sitekhojo-deals-${new Date().toISOString().slice(0, 10)}`, 'csv')}>CSV</button>}
          <button className="btn-secondary" onClick={() => setImportOpen(true)}><Rows3 className="h-4 w-4" />Bulk add</button>
          {fixedSiteType && <Link className="btn-primary" to={`/app/deals/new?type=lead&site=${fixedSiteType}`}><Plus className="h-4 w-4" />Add {fixedSiteType === 'SPP' ? 'SPP' : fixedSiteType.toLowerCase()} site</Link>}
        </div>
      </div>

      {fromCard && (
        <div className="mb-3 flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
          {params.get('src') === 'ceo' ? 'From CEO View' : 'From dashboard'}: <b>{fromCard}</b>
          {filters.eho && <> · expected handover {filters.eho.replace(',', ' → ')}</>}
          {filters.een && <> · {filters.een === 'none' ? 'no expected energization date' : filters.een.startsWith('out,') ? `no expected energization date between ${filters.een.split(',')[1]} and ${filters.een.split(',')[2]}` : `expected energization ${filters.een.replace(',', ' → ')}`}</>}
          {filters.iocl && <> · {filters.iocl === '1' ? 'IOCL' : 'non-IOCL'}</>}
          {filters.from && <> · added {filters.from} → {filters.to || 'today'}</>}
          {filters.inPipe && <> · {filters.inPipe === ',' ? 'open pipeline (excl. dropped & energized)' : `in pipeline ${filters.inPipe.replace(',', ' → ')}`}</>}
          {filters.ho && <> · handed over {filters.ho.replace(',', ' → ')}</>}
          {filters.en && <> · energized {filters.en.replace(',', ' → ')}</>}
          {filters.openOnly && <> · excluding dropped</>}
          {filters.pipeAt && <> · in pipeline at end of {filters.pipeAt}</>}
          {filters.worked && <> · in pipeline at some point {filters.worked.replace(',', ' → ')}</>}
          {filters.exit && <> · {filters.exit.startsWith('ho') ? 'handed over' : 'dropped'} {filters.exit.split(',').slice(1).join(' → ')}</>}
          <button className="ml-auto font-semibold underline" onClick={() => setFilters({ ...EMPTY_FILTERS, recordType: fixedType || '', siteType: fixedSiteType ? [fixedSiteType] : [] })}>Show all</button>
        </div>
      )}
      {filters.age && (
        <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Showing sites pending <b>{filters.age.replace('-', '–').replace(/–$/, '+')} days</b> in their current stage
          <button className="ml-auto font-semibold underline" onClick={() => setFilters({ ...filters, age: '' })}>Clear</button>
        </div>
      )}
      <div className="mb-4">
        <DealFilters value={filters} onChange={f => setFilters({ ...f, recordType: fixedType || f.recordType, siteType: fixedSiteType ? [fixedSiteType] : f.siteType })} show={['q', 'region', 'city', 'owner', ...(fixedType ? [] : ['type']), 'stage', ...(isSpp ? ['sppType'] : []), 'zone', ...(fixedSiteType ? [] : ['siteType']), 'format']} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MonthPicker allTime value={filters.months} onChange={months => setFilters(f => ({ ...f, months }))} />
          {filters.months.length > 0 && (
            <SingleSelect value={filters.monthMode} allValue="added" onChange={monthMode => setFilters(f => ({ ...f, monthMode }))}
              options={[{ value: 'added', label: 'Added in these months' }, { value: 'pipe', label: 'In pipeline by these months' }]} />
          )}
        </div>
      </div>

      {hasChecks && checks && <CheckSummary rows={allRows} value={checkFilter} onChange={setCheckFilter} />}
      {checksError && <div className="mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Couldn't load EB, tech and document ticks: {errMsg(checksError)}<button className="ml-auto font-semibold underline" onClick={loadChecks}>Try again</button></div>}

      {deals.length === 0 ? (
        <div className="card"><Empty icon={Handshake} title="No leads or deals yet">
          <Link to="/app/deals/new" className="btn-primary mt-3"><Plus className="h-4 w-4" />Create your first deal</Link></Empty></div>
      ) : view === 'table' ? (
        <>
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="font-semibold text-slate-600">Days in stage:</span>
          {[...AGE_TONES.map(t => [t.cls, `${t.label} days`]), ['bg-slate-100 text-slate-500', 'Dropped / Energized']].map(([c, l]) => (
            <span key={l} className={`rounded-md px-2 py-0.5 font-semibold ${c}`}>{l}</span>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <ScrollButtons edge={hs.edge} by={hs.by} />
            <ColumnPicker columns={COLS} visible={cols.visible} setVisible={cols.setVisible} reset={cols.reset} />
          </div>
        </div>
        <div className="card relative">
          <EdgeArrows edge={hs.edge} by={hs.by} />
        <div ref={hs.ref} className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50">
              <tr>
                {cols.shown.map(c => (c.sort ? <SortTh key={c.key} k={c.sort}>{c.label}</SortTh> : <th key={c.key} className="th">{c.label}</th>))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(d => (
                <tr key={d.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/app/deals/${d.id}`)}>
                  {cols.shown.map(c => <td key={c.key} className={`td ${c.td || ''}`} onClick={c.click ? stop : undefined}>{c.cell(d)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          {rows.length === 0 && <Empty title="No deals match these filters" />}
        </div>
        </>
      ) : (
        <Board rows={rows} stages={stagesFor(stages, filters.siteType)} />
      )}
      {tick && <CheckTick tick={tick} onClose={() => setTick(null)} onDone={loadChecks} />}
      <BulkAddModal open={importOpen} onClose={() => setImportOpen(false)} onDone={reload} type={fixedType === 'deal' ? 'deal' : fixedSiteType || fixedType === 'lead' ? 'lead' : 'deal'} siteType={fixedSiteType || ''} deals={deals} />
    </div>
  )
}

const flatten = rows => rows.map(r => ({ ...r, ...(r.extra || {}), ...checkValues(r), intent: INTENTS[r.extra?.intent]?.label ?? r.extra?.intent ?? null, site_format: SITE_FORMATS[r.extra?.site_format] ?? null }))

function Board({ rows, stages }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
      <div className="flex gap-3">
        {stages.map(s => {
          const items = rows.filter(r => r.stage_id === s.id)
          return (
            <div key={s.id} className="flex w-72 shrink-0 flex-col rounded-xl bg-slate-100">
              <div className="flex items-center gap-2 border-t-4 px-3 py-2.5" style={{ borderColor: s.color, borderTopLeftRadius: 12, borderTopRightRadius: 12 }}>
                <span className="text-sm font-bold text-slate-800">{s.name}</span>
                <span className="rounded-full bg-white px-2 text-xs font-bold text-slate-500">{items.length}</span>
                {items.some(r => r.qis) && <span className="text-xs text-slate-500">{fmtNum(items.reduce((a, r) => a + (r.qis || 0), 0))} QIS{s.category === 'dropped' ? ' · not in totals' : ''}</span>}
              </div>
              <div className="flex max-h-[calc(100vh-280px)] flex-col gap-2 overflow-y-auto p-2">
                {items.map(d => (
                  <Link key={d.id} to={`/app/deals/${d.id}`} className={`block rounded-lg border bg-white p-3 shadow-sm transition hover:shadow-md border-slate-200`}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold leading-snug text-slate-900">{d.name}</span>
                      <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-slate-400">{d.site_code}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <Pill className={RECORD_TYPES[d.record_type || 'deal'].cls}>{RECORD_TYPES[d.record_type || 'deal'].label}</Pill>
                      <span className="truncate">{d.city}{d.site_type ? ` · ${d.site_type}` : ''}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-slate-600">{d.qis ? <b>{fmtNum(d.qis)} QIS · </b> : ''}{d.owner || '—'}</span>
                      <span title="Days in stage" className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${stageAgeTone(d.days_in_stage, d.stage_category).cls}`}>{daysInt(d.days_in_stage) ?? '—'}</span>
                    </div>
                  </Link>
                ))}
                {items.length === 0 && <p className="py-4 text-center text-xs text-slate-400">No deals</p>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
