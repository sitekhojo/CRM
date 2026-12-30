import { useEffect, useState } from 'react'
import { Plus, Upload, Trash2, Save, Download } from 'lucide-react'
import { supabase, errMsg, fetchAll } from '../lib/supabase'
import { useConfig, DEFAULT_RULES, REGIONS, leadLabel } from '../lib/config'
import { useToast, Field, StageBadge } from '../components/ui'
import { readSheet, normaliseRow, toNum, downloadTemplate, exportRows, exportWorkbook, DEAL_COLUMNS } from '../lib/excel'
import { NETWORK_TYPES } from './Planning'
import { useAuth } from '../lib/auth'
import { runFullBackup, fetchLastBackup, daysSince } from '../lib/backup'
import { SITE_TYPES, normaliseSiteType } from '../lib/format'
import { ZONES, ZONE_KEYS, parseZoneFile, uploadZones } from '../lib/zones'
import { fetchDeals } from '../lib/deals'

const TABS = [['stages', 'Pipeline stages'], ['team', 'Team & regions'], ['cities', 'Cities'], ['drops', 'Drop reasons'], ['rules', 'Feasibility rules'], ['network', 'Network data'], ['zones', 'Zones'], ['backup', 'Backup & export'], ['animations', 'Animations']]

export default function Settings() {
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'stages')
  return (
    <div className="p-4 sm:p-6">
      <h1 className="mb-4 text-xl font-extrabold text-navy-900">Settings</h1>
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap border-b-2 px-2 py-2 text-sm font-semibold ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>)}
      </div>
      {tab === 'stages' && <Stages />}
      {tab === 'team' && <Team />}
      {tab === 'cities' && <Cities />}
      {tab === 'drops' && <SimpleList table="drop_reasons" col="label" title="Drop reasons" />}
      {tab === 'rules' && <Rules />}
      {tab === 'network' && <Network />}
      {tab === 'zones' && <Zones />}
      {tab === 'backup' && <Backup />}
      {tab === 'animations' && <Animations />}
    </div>
  )
}

function useSave() {
  const toast = useToast(); const { reload } = useConfig()
  return async (promise, msg = 'Saved') => {
    const { error } = await promise
    if (error) { toast(errMsg(error), 'error'); return false }
    toast(msg); reload(); return true
  }
}

/** One switch for the playful bits (the camel, its grass and its button), for when the screen is being presented. */
function Animations() {
  const { animations } = useConfig()
  const save = useSave()
  const [busy, setBusy] = useState(false)
  const set = async on => {
    setBusy(true)
    await save(supabase.from('app_settings').upsert({ key: 'animations', value: on, updated_at: new Date().toISOString() }), on ? 'Animations are on' : 'Animations are off')
    setBusy(false)
  }
  return (
    <div className="card max-w-xl p-4">
      <div className="flex items-center gap-4">
        <div className="flex-1">
          <p className="font-semibold text-slate-900">Show animations</p>
          <p className="mt-0.5 text-sm text-slate-500">Turn off before presenting. The camel, its grass and its button all disappear for every admin login. A screen that is already open elsewhere needs a refresh.</p>
        </div>
        <button type="button" role="switch" aria-checked={!!animations} aria-label="Show animations" disabled={busy} onClick={() => set(!animations)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${animations ? 'bg-brand-500' : 'bg-slate-300'}`}>
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${animations ? 'translate-x-5' : ''}`} />
        </button>
      </div>
    </div>
  )
}

function Stages() {
  const { stages = [] } = useConfig()
  const save = useSave()
  const [rows, setRows] = useState(stages)
  const [showRetired, setShowRetired] = useState(false)
  useEffect(() => setRows(stages), [stages])
  const retired = rows.filter(s => !s.is_active).length
  const set = (i, k, v) => setRows(r => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const persist = async () => {
    for (const s of rows) {
      const { id, ...rest } = s
      const ok = await save(supabase.from('stages').update({ ...rest, site_types: rest.site_types?.length ? rest.site_types : null, sla_days: rest.sla_days === '' || rest.sla_days === null ? null : Number(rest.sla_days), sort_order: Number(rest.sort_order) }).eq('id', id), 'Stages saved')
      if (!ok) return
    }
  }
  const add = () => save(supabase.from('stages').insert({ key: 'stage_' + Date.now(), name: 'New stage', sort_order: Math.max(0, ...stages.map(s => s.sort_order)) + 1, color: '#64748b', sla_days: 7 }), 'Stage added')

  return (
    <div className="card overflow-x-auto p-4">
      <p className="mb-3 text-sm text-slate-500">Order, rename and colour each stage. <b>Admin only</b> = only admins can move a deal into that stage. <b>Applies to</b> = which site types use this stage (none ticked = all). Deactivate instead of deleting stages that have history.</p>
      <table className="min-w-full text-sm">
        <thead><tr><th className="th">Order</th><th className="th">Name</th><th className="th">Colour</th><th className="th">Type</th><th className="th">Applies to</th><th className="th">Admin only</th><th className="th">Active</th><th className="th">Preview</th></tr></thead>
        <tbody>
          {rows.map((s, i) => (!s.is_active && !showRetired) ? null : (
            <tr key={s.id} className={`border-t border-slate-100 ${s.is_active ? '' : 'opacity-50'}`}>
              <td className="td"><input className="input w-16 py-1" type="number" value={s.sort_order} onChange={e => set(i, 'sort_order', e.target.value)} /></td>
              <td className="td"><input className="input w-52 py-1" value={s.name} onChange={e => set(i, 'name', e.target.value)} /></td>
              <td className="td"><input type="color" className="h-8 w-12 cursor-pointer rounded border border-slate-300" value={s.color} onChange={e => set(i, 'color', e.target.value)} /></td>
              <td className="td"><select className="input w-auto py-1" value={s.category} onChange={e => set(i, 'category', e.target.value)}>
                <option value="active">Pipeline</option><option value="approved">Post-agreement</option><option value="live">Energized (final)</option><option value="hold">Hold</option><option value="dropped">Dropped</option></select></td>
              <td className="td">
                <div className="flex flex-wrap gap-x-2 gap-y-1">
                  {SITE_TYPES.map(t => (
                    <label key={t} className="flex items-center gap-1 text-xs">
                      <input type="checkbox" className="accent-brand-600" checked={!!s.site_types?.includes(t)}
                        onChange={e => set(i, 'site_types', e.target.checked ? [...(s.site_types || []), t] : (s.site_types || []).filter(x => x !== t))} />{t}
                    </label>
                  ))}
                </div>
                {!s.site_types?.length && <span className="text-[11px] text-slate-400">All site types</span>}
              </td>
              <td className="td text-center"><input type="checkbox" className="accent-brand-600" checked={s.admin_only} onChange={e => set(i, 'admin_only', e.target.checked)} /></td>
              <td className="td text-center"><input type="checkbox" className="accent-brand-600" checked={s.is_active} onChange={e => set(i, 'is_active', e.target.checked)} /></td>
              <td className="td"><StageBadge name={s.name} color={s.color} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex gap-2"><button className="btn-primary" onClick={persist}><Save className="h-4 w-4" />Save stages</button><button className="btn-secondary" onClick={add}><Plus className="h-4 w-4" />Add stage</button>
        {retired > 0 && <button className="btn-ghost" onClick={() => setShowRetired(v => !v)}>{showRetired ? 'Hide' : 'Show'} {retired} retired stages</button>}</div>
    </div>
  )
}

function Team() {
  const { team = [] } = useConfig()
  const save = useSave()
  const [n, setN] = useState(''); const [r, setR] = useState('North')
  return (
    <div className="card max-w-3xl p-4">
      <p className="mb-3 text-sm text-slate-500">Site owners. Everyone shares one login, so ownership is by name. The <b>zonal head</b> (or lead) is the default owner for their region's cities (set per city in the Cities tab).</p>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); if (await save(supabase.from('team_members').insert({ name: n.trim(), region: r }), 'Added')) setN('') }}>
        <input className="input w-56" required placeholder="Name" value={n} onChange={e => setN(e.target.value)} />
        <select className="input w-36" value={r} onChange={e => setR(e.target.value)}>{REGIONS.map(x => <option key={x}>{x}</option>)}</select>
        <button className="btn-primary"><Plus className="h-4 w-4" />Add member</button>
      </form>
      <div className="grid gap-4 sm:grid-cols-2">
        {REGIONS.map(reg => (
          <div key={reg} className="rounded-lg border border-slate-200 p-3">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{reg}</h4>
            <ul className="divide-y divide-slate-100">
              {team.filter(t => t.region === reg).map(t => (
                <li key={t.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className={`mr-auto ${t.is_active ? 'font-medium' : 'text-slate-400 line-through'}`}>{t.name}{t.is_lead && <span className="ml-1 rounded bg-brand-50 px-1 text-[10px] font-semibold text-brand-700">{leadLabel(t.region)}</span>}</span>
                  <select className="input w-24 py-0.5 text-xs" value={t.region} onChange={e => save(supabase.from('team_members').update({ region: e.target.value }).eq('id', t.id), 'Moved')}>{REGIONS.map(x => <option key={x}>{x}</option>)}</select>
                  <button className="btn-ghost py-0.5 text-xs" onClick={() => save(supabase.from('team_members').update({ is_lead: !t.is_lead }).eq('id', t.id))}>{t.is_lead ? `Unset ${leadLabel(t.region).toLowerCase()}` : `Make ${leadLabel(t.region).toLowerCase()}`}</button>
                  <button className="btn-ghost py-0.5 text-xs" onClick={() => save(supabase.from('team_members').update({ is_active: !t.is_active }).eq('id', t.id))}>{t.is_active ? 'Hide' : 'Restore'}</button>
                </li>
              ))}
              {!team.some(t => t.region === reg) && <li className="py-1.5 text-xs text-slate-400">No one yet</li>}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

function Cities() {
  const { cities = [], team = [] } = useConfig()
  const save = useSave()
  const [v, setV] = useState(''); const [st, setSt] = useState(''); const [rg, setRg] = useState('North')
  const [showHidden, setShowHidden] = useState(false)
  const list = cities.filter(c => showHidden || c.is_active).sort((a, b) => (REGIONS.indexOf(a.region) + 1 || 99) - (REGIONS.indexOf(b.region) + 1 || 99) || a.name.localeCompare(b.name))
  return (
    <div className="card max-w-3xl p-4">
      <p className="mb-3 text-sm text-slate-500">Cities we operate in. Each city has a region and a default owner — new sites in that city are assigned to them automatically.</p>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); if (await save(supabase.from('cities').insert({ name: v.trim(), state: st || null, region: rg, owner: team.find(t => t.region === rg && t.is_lead)?.name || null }), 'Added')) { setV(''); setSt('') } }}>
        <input className="input w-44" required placeholder="New city" value={v} onChange={e => setV(e.target.value)} />
        <input className="input w-40" placeholder="State" value={st} onChange={e => setSt(e.target.value)} />
        <select className="input w-32" value={rg} onChange={e => setRg(e.target.value)}>{REGIONS.map(x => <option key={x}>{x}</option>)}</select>
        <button className="btn-primary"><Plus className="h-4 w-4" />Add</button>
      </form>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-slate-100 text-left"><th className="th">City</th><th className="th">Region</th><th className="th">Default owner</th><th className="th" /></tr></thead>
        <tbody>
          {list.map(c => (
            <tr key={c.id} className="border-b border-slate-50">
              <td className={`td ${c.is_active ? 'font-medium' : 'text-slate-400 line-through'}`}>{c.name}{c.state && <span className="text-xs text-slate-400"> · {c.state}</span>}</td>
              <td className="td"><select className="input w-28 py-1" value={c.region || ''} onChange={e => save(supabase.from('cities').update({ region: e.target.value || null }).eq('id', c.id))}><option value="">—</option>{REGIONS.map(x => <option key={x}>{x}</option>)}</select></td>
              <td className="td"><select className="input w-44 py-1" value={c.owner || ''} onChange={e => save(supabase.from('cities').update({ owner: e.target.value || null }).eq('id', c.id), 'Default owner updated')}>
                <option value="">None</option>
                {team.filter(t => t.is_active && (!c.region || t.region === c.region) || t.name === c.owner).map(t => <option key={t.id}>{t.name}</option>)}
              </select></td>
              <td className="td text-right"><button className="btn-ghost py-1 text-xs" onClick={() => save(supabase.from('cities').update({ is_active: !c.is_active }).eq('id', c.id))}>{c.is_active ? 'Hide' : 'Restore'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="mt-3 flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={showHidden} onChange={e => setShowHidden(e.target.checked)} /> Show hidden cities</label>
      <p className="mt-2 text-xs text-slate-400">Changing a default owner only affects new sites. To move existing sites, filter Leads &amp; Deals by city and change the Owner column.</p>
    </div>
  )
}

function SimpleList({ table, col, extra, title }) {
  const cfg = useConfig()
  const items = table === 'cities' ? cfg.cities : cfg.dropReasons
  const save = useSave()
  const [v, setV] = useState(''); const [x, setX] = useState('')
  return (
    <div className="card max-w-2xl p-4">
      <form className="mb-4 flex gap-2" onSubmit={async e => { e.preventDefault(); if (await save(supabase.from(table).insert({ [col]: v.trim(), ...(extra ? { [extra]: x || null } : {}) }), 'Added')) { setV(''); setX('') } }}>
        <input className="input" required placeholder={`New ${title.toLowerCase().replace(/s$/, '')}`} value={v} onChange={e => setV(e.target.value)} />
        {extra && <input className="input w-48" placeholder="State" value={x} onChange={e => setX(e.target.value)} />}
        <button className="btn-primary"><Plus className="h-4 w-4" />Add</button>
      </form>
      <ul className="divide-y divide-slate-100">
        {items.map(i => (
          <li key={i.id} className="flex items-center justify-between py-2 text-sm">
            <span className={i.is_active ? '' : 'text-slate-400 line-through'}>{i[col]}{extra && i[extra] ? <span className="text-slate-400"> · {i[extra]}</span> : ''}</span>
            <button className="btn-ghost py-1 text-xs" onClick={() => save(supabase.from(table).update({ is_active: !i.is_active }).eq('id', i.id))}>{i.is_active ? 'Hide' : 'Restore'}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const RULE_FIELDS = [
  ['min_distance_own_station_m', 'Minimum distance from own station (m)', 'Closer than this = cannibalisation → Not feasible'],
  ['ideal_max_distance_own_station_m', 'Max distance to stay connected to network (m)', 'Further than this = isolated site → warning'],
  ['competitor_radius_m', 'Competitor check radius (m)', ''],
  ['max_competitors_in_radius', 'Max competitors allowed in that radius', 'More than this → warning'],
  ['demand_radius_m', 'Demand hotspot radius (m)', ''],
  ['min_demand_points', 'Min demand hotspots in that radius', 'Fewer → warning'],
  ['restricted_radius_m', 'Restricted zone buffer (m)', 'Inside → Not feasible'],
  ['duplicate_radius_m', 'Duplicate deal radius (m)', 'Another deal this close → warning'],
  ['search_radius_m', 'Search / display radius (m)', 'Area shown around the point'],
]

function Rules() {
  const { rules } = useConfig()
  const save = useSave()
  const [r, setR] = useState(rules)
  useEffect(() => setR(rules), [rules])
  return (
    <div className="card max-w-3xl p-4">
      <p className="mb-4 text-sm text-slate-500">These rules drive the Network Planning verdict. <b>Not feasible</b> if any hard rule fails; <b>Needs review</b> if two or more warnings.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {RULE_FIELDS.map(([k, l, h]) => (
          <Field key={k} label={l} hint={h}><input className="input" type="number" min="0" value={r?.[k] ?? ''} onChange={e => setR({ ...r, [k]: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <button className="btn-primary" onClick={() => save(supabase.from('app_settings').upsert({ key: 'feasibility_rules', value: r, updated_at: new Date().toISOString() }), 'Rules saved')}><Save className="h-4 w-4" />Save rules</button>
        <button className="btn-secondary" onClick={() => setR(DEFAULT_RULES)}>Reset to defaults</button>
      </div>
    </div>
  )
}

const NET_FIELDS = [['point_type', 'Type'], ['name', 'Name'], ['city', 'City'], ['site_type', 'Site type'], ['latitude', 'Latitude'], ['longitude', 'Longitude'], ['weight', 'Weight'], ['notes', 'Notes']]

function Network() {
  const toast = useToast()
  const [points, setPoints] = useState(null)
  const [type, setType] = useState('own_station')
  const [busy, setBusy] = useState(false)
  const load = () => fetchAll(() => supabase.from('network_points').select('*').order('id')).then(setPoints)
  useEffect(() => { load() }, [])

  const importFile = async file => {
    setBusy(true)
    try {
      const raw = await readSheet(file)
      const typeBy = Object.fromEntries(Object.entries(NETWORK_TYPES).flatMap(([k, t]) => [[k, k], [t.label.toLowerCase(), k]]))
      const rows = []; const bad = []
      raw.forEach((x, i) => {
        const o = normaliseRow(x, NET_FIELDS)
        const t = typeBy[String(o.point_type || type).toLowerCase()] || type
        const lat = toNum(o.latitude), lng = toNum(o.longitude)
        if (!o.name || lat === null || lng === null) return bad.push(i + 2)
        rows.push({ point_type: t, name: String(o.name), city: o.city || null, site_type: normaliseSiteType(o.site_type), latitude: lat, longitude: lng, weight: toNum(o.weight) ?? 1, notes: o.notes || null })
      })
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase.from('network_points').insert(rows.slice(i, i + 500))
        if (error) throw error
      }
      toast(`Imported ${rows.length} points${bad.length ? `, skipped rows ${bad.slice(0, 10).join(', ')}` : ''}`)
      load()
    } catch (e) { toast(errMsg(e), 'error') }
    setBusy(false)
  }

  const clearType = async t => {
    if (!window.confirm(`Delete ALL "${NETWORK_TYPES[t].label}" points?`)) return
    const { error } = await supabase.from('network_points').delete().eq('point_type', t)
    if (error) return toast(errMsg(error), 'error')
    toast('Deleted'); load()
  }

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <p className="mb-3 text-sm text-slate-500">Upload the reference layers used by Network Planning: your existing stations, competitor stations, demand hotspots (fleet hubs, markets, EV clusters) and restricted zones. Deals in the <b>Energized</b> stage are automatically treated as own stations.</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Default type (if file has no Type column)">
            <select className="input w-auto" value={type} onChange={e => setType(e.target.value)}>{Object.entries(NETWORK_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select>
          </Field>
          <label className={`btn-primary cursor-pointer ${busy ? 'opacity-50' : ''}`}><Upload className="h-4 w-4" />{busy ? 'Importing…' : 'Upload Excel / CSV'}
            <input type="file" accept=".xlsx,.csv" className="hidden" disabled={busy} onChange={e => { e.target.files[0] && importFile(e.target.files[0]); e.target.value = '' }} /></label>
          <button className="btn-secondary" onClick={() => downloadTemplate(NET_FIELDS, 'sitekhojo-network-template')}><Download className="h-4 w-4" />Template</button>
          {points?.length > 0 && <button className="btn-secondary" onClick={() => exportRows(points, NET_FIELDS, 'sitekhojo-network-points')}><Download className="h-4 w-4" />Export</button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">Columns: Type (own_station / competitor / demand_hotspot / restricted), Name, City, Site type (Franchise / Private / SPP; IOCL / Metro / Railways count as SPP), Latitude, Longitude, Weight = no. of QIS (optional), Notes (optional).</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(NETWORK_TYPES).map(([k, t]) => {
          const n = points?.filter(p => p.point_type === k).length ?? '…'
          return (
            <div key={k} className="card p-4">
              <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: t.color }} /><span className="text-sm font-semibold">{t.label}</span></div>
              <p className="mt-1 text-2xl font-bold">{n}</p>
              {n > 0 && <button className="mt-1 flex items-center gap-1 text-xs text-red-600 hover:underline" onClick={() => clearType(k)}><Trash2 className="h-3 w-3" />Delete all</button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Backup() {
  const toast = useToast()
  const { profile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(null)
  useEffect(() => { fetchLastBackup().then(setLast) }, [])
  const run = async () => {
    setBusy(true)
    try {
      const c = await runFullBackup(profile?.full_name)
      setLast({ at: new Date().toISOString(), by: profile?.full_name })
      toast(`Backup downloaded · ${c.sites} leads/deals, ${c.payments} payments, ${c.visits} visits`)
    } catch (e) { toast(errMsg(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="card max-w-3xl space-y-4 p-5">
      <div>
        <h3 className="text-base font-bold text-slate-900">Full backup</h3>
        <p className="mt-1 text-sm text-slate-500">One Excel workbook with everything in SiteKhojo: every lead and deal (all fields, including dropped and energized), the full stage history with who changed what and when, comments, franchise payments (FF / SD / IC with UTRs), field visits, the QIS-tracker network, priority locations, team, cities, stages, drop reasons, users, login activity and settings. Take one at least once a week — the <b>Export all</b> button at the top of every page does the same thing.</p>
      </div>
      <button className="btn-primary" onClick={run} disabled={busy}><Download className="h-4 w-4" />{busy ? 'Preparing backup…' : 'Download full backup (.xlsx)'}</button>
      <p className="text-xs text-slate-500">{last?.at ? <>Last backup: <b>{new Date(last.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</b>{last.by ? ` by ${last.by}` : ''} ({daysSince(last.at) === 0 ? 'today' : `${daysSince(last.at)} days ago`})</> : 'No backup taken yet.'}</p>
      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        Other exports: <b>Leads</b> / <b>Deals</b> lists (Excel or CSV of the current filters), <b>Acquisition Desk</b> forecast and pipeline list, <b>Network data</b> tab, and the <b>Priority locations</b> list. Every export includes the record ID, so a backup can be re-imported or matched later.
      </div>
    </div>
  )
}

function Zones() {
  const toast = useToast()
  const [zones, setZones] = useState(null)
  const [sites, setSites] = useState(null)
  const [busy, setBusy] = useState(null)
  const load = async () => {
    try {
      setZones(await fetchAll(() => supabase.from('zones').select('id,city,zone,version,uploaded_at').order('id')))
      setSites(await fetchDeals())
    } catch (e) { setZones([]); toast(errMsg(e), 'error') }
  }
  useEffect(() => { load() }, []) // eslint-disable-line
  const onFile = async e => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setBusy('Reading file…')
    try {
      const rows = parseZoneFile(await file.text())
      if (!rows.length) throw new Error('No zones found in this file. Upload the network map (.html) or a GeoJSON file.')
      const version = (file.name.match(/V\d+(\.\d+)*/i) || [file.name.replace(/\.[^.]+$/, '')])[0]
      if (!window.confirm(`Replace all zones with ${rows.length} zones from ${file.name}?`)) return setBusy(null)
      await uploadZones(rows, version, (n, t) => setBusy(`Uploading ${n} of ${t} zones…`))
      toast(`${rows.length} zones uploaded · every site is re-tagged automatically`)
      await load()
    } catch (err) { toast(errMsg(err), 'error') } finally { setBusy(null) }
  }
  const live = (sites || []).filter(d => d.stage_category !== 'dropped')
  const cities = [...new Set((zones || []).map(z => z.city).filter(Boolean))].sort()
  const count = (xs, k) => xs.filter(x => x.zone === k).length
  const meta = zones?.[0]
  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex-1">
            <h3 className="font-bold text-navy-900">Network-plan zones</h3>
            <p className="text-sm text-slate-500">Upload the Indofast network map (.html) or a GeoJSON of zones. Every site is tagged Z0 / Z1 / Z2 / ZN from its location, including sites added later. Uploading a new version replaces the old zones.</p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {ZONE_KEYS.map(k => <span key={k} className="flex items-center gap-1"><span className={`rounded px-1.5 py-0.5 font-bold ${ZONES[k].cls}`}>{k}</span>{ZONES[k].desc}</span>)}
            </div>
          </div>
          <label className={`btn-primary cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <Upload className="h-4 w-4" />{busy || 'Upload map / GeoJSON'}
            <input type="file" accept=".html,.htm,.geojson,.json" className="hidden" onChange={onFile} />
          </label>
        </div>
        {meta && <p className="mt-3 text-xs text-slate-500">Current: <b>{meta.version || 'unnamed'}</b> · {zones.length} zones · uploaded {new Date(meta.uploaded_at).toLocaleString('en-IN')}</p>}
      </div>
      {zones && zones.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card overflow-hidden">
            <p className="border-b border-slate-100 px-4 py-2 text-sm font-bold">Sites by zone <span className="font-normal text-slate-500">(dropped excluded)</span></p>
            <table className="min-w-full text-sm"><tbody className="divide-y divide-slate-100">
              {[...ZONE_KEYS, null].map(k => (
                <tr key={k || 'none'}><td className="px-4 py-1.5">{k ? <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${ZONES[k].cls}`}>{k}</span> : <span className="text-slate-500">{'No zone (no location or outside the map)'}</span>}</td>
                  <td className="px-4 py-1.5 text-right font-semibold">{live.filter(d => (d.zone || null) === k).length}</td></tr>
              ))}
            </tbody></table>
          </div>
          <div className="card overflow-hidden">
            <p className="border-b border-slate-100 px-4 py-2 text-sm font-bold">Zones in the map, by city</p>
            <div className="max-h-80 overflow-y-auto">
              <table className="min-w-full text-right text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500"><tr><th className="px-4 py-1.5 text-left">City</th>{ZONE_KEYS.map(k => <th key={k} className="px-3 py-1.5">{k}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {cities.map(c => { const xs = zones.filter(z => z.city === c); return <tr key={c}><td className="px-4 py-1 text-left">{c}</td>{ZONE_KEYS.map(k => <td key={k} className="px-3 py-1">{count(xs, k) || '·'}</td>)}</tr> })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
