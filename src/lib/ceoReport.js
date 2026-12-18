// The CEO report: one Excel with a one-page summary and the site list, built from the same numbers as the Dashboard.
import { buildSummary, FY_TARGETS, PIPE_STAGES, sumQis, countSites } from './summary'
import { EMPTY_FILTERS, isTrackerSite } from './deals'
import { addMonths, monthName, TILL } from './months'

const NCR = ['Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad']
const CITY_GROUPS = [['Bengaluru', c => c === 'Bengaluru'], ['Hyderabad', c => c === 'Hyderabad'], ['Chennai', c => c === 'Chennai'], ['Mumbai', c => c === 'Mumbai'], ['Pune', c => c === 'Pune'], ['NCR', c => NCR.includes(c)]]
const inGroup = (c, i) => (i < CITY_GROUPS.length ? CITY_GROUPS[i][1](c) : !CITY_GROUPS.some(([, t]) => t(c)))
const TYPES = ['Franchise', 'Private', 'SPP']
const Q = recs => Math.ceil(sumQis(recs) - 1e-6) // QIS, rounded up as on the Dashboard
const ofType = (recs, t) => recs.filter(r => r.type === t)
const inMonth = (recs, a, b = a) => recs.filter(r => { const m = String(r.day).slice(0, 7); return m >= a && m <= b })
// SPP partner (CPO) of a record: the partner set on the site, else the code in a tracker station name (DEL_IOC_…, HYD_IRS_…)
const CODES = { IOC: 'IOCL', IOCL: 'IOCL', IRS: 'Indian Railway', BMR: 'BMRCL', DMR: 'DMRC', MMMOCL: 'MMMOCL', MMRCL: 'MMRCL', BYP: 'BYPL', BYPL: 'BYPL', BRP: 'BRPL', BRPL: 'BRPL', STQ: 'Statiq', TPS: 'Thunderplus', CJK: 'Charjkaro', GLA: 'Glida', DTL: 'DTL', DTI: 'DTIDC', TPO: 'Tata Power', BESM: 'BESCOM', PPD: 'PPD', ZEN: 'Zenergy', NEX: 'Nexus', MVNG: 'Moeving', EDG: 'EDG', VNEV: 'VNEV', CESL: 'CESL' }
export function partnerOf(r) {
  let a = String(r.deal?.extra?.spp_account || '').trim()
  if (!a) { const code = String(r.name || r.deal?.name || '').split('_')[1]; a = CODES[String(code || '').toUpperCase()] || (/iocl|indian oil/i.test(r.name || '') ? 'IOCL' : 'Not set') }
  if (/^indian railways?$/i.test(a)) a = 'Indian Railway'
  return a
}
export const partnerGroup = p => (/iocl/i.test(p) ? 'IOCL' : /rail/i.test(p) ? 'Railways' : 'Others')

const dmy = d => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '')

/** Every number the report needs, plus the headline lines used in the email. */
export function ceoNumbers({ deals, network, stages, cities, team }) {
  const s = buildSummary({ deals, network, stages, cities, team, filters: EMPTY_FILTERS, months: TILL })
  const key = Object.fromEntries(stages.map(x => [x.id, x.key]))
  const fyEnd = `${+s.fyStart.slice(0, 4) + 1}-03`
  const fy = `FY${s.fyStart.slice(2, 4)}-${fyEnd.slice(2, 4)}`, next = `FY${fyEnd.slice(2, 4)}-${String(+fyEnd.slice(2, 4) + 1).padStart(2, '0')}`
  const target = Object.values(FY_TARGETS).reduce((a, n) => a + n, 0)
  const hoDue = [...s.ho.pending, ...s.ho.missed], enDue = [...s.en.pending, ...s.en.missed]
  const lead = r => r.deal.record_type === 'lead'
  const month = s.cur
  const n = {
    s, key, fy, next, fyEnd, target, hoDue, enDue, lead, stages, today: s.today,
    live: Q(s.energized), hoDoneM: Q(inMonth(s.ho.done, month)), hoDueM: Q(inMonth(hoDue, month)), enDoneM: Q(inMonth(s.en.done, month)), enDueM: Q(inMonth(enDue, month)),
    deals: Q(s.open.filter(r => !lead(r))), leads: Q(s.open.filter(lead)), hoLate: Q(s.ho.missed), enLate: Q(s.en.missed), hoLateSites: countSites(s.ho.missed), awaiting: Q(s.awaiting),
  }
  n.points = [
    `Energized network: ${n.live.toLocaleString('en-IN')} QIS, ${Math.round((100 * n.live) / target)}% of the ${fy} exit target of ${target.toLocaleString('en-IN')} QIS.`,
    `${monthName(month, { month: 'long' })} so far: ${n.hoDoneM} QIS handed over against ${n.hoDoneM + n.hoDueM} planned; ${n.enDoneM} QIS energized against ${n.enDoneM + n.enDueM} planned.`,
    `Handed over, awaiting energisation: ${n.awaiting} QIS. Open pipeline: ${n.deals} QIS in deals and ${n.leads} QIS in leads.`,
    n.hoLate || n.enLate ? `Past committed date: ${n.hoLate} QIS of handovers and ${n.enLate} QIS of energisations.` : 'No handover or energisation is past its committed date.',
  ]
  return n
}

/** Builds the workbook; returns an ArrayBuffer. */
export async function ceoWorkbook(n) {
  const { default: ExcelJS } = await import('exceljs')
  const { s, key, lead, stages } = n
  const wb = new ExcelJS.Workbook()
  const NAVY = 'FF0F1F33', GREY = 'FFF1F5F9', LINE = { style: 'thin', color: { argb: 'FFCBD5E1' } }
  const ws = wb.addWorksheet('Summary', { views: [{ showGridLines: false }], pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } })
  ws.columns = [{ width: 34 }, ...Array(6).fill({ width: 14 })]
  let r = 1
  const put = (vals, style = {}) => { const row = ws.getRow(r++); vals.forEach((v, i) => { const c = row.getCell(i + 1); c.value = v; Object.assign(c, style) }); return row }
  const title = t => { r++; const row = put([t]); row.getCell(1).font = { bold: true, size: 12, color: { argb: NAVY } }; return row }
  const table = (head, rows, { total, red = [] } = {}) => {
    const h = put(head)
    h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
    h.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' }; h.height = 30
    rows.forEach((vals, i) => {
      const row = put(vals)
      const isTotal = total && i === rows.length - 1
      row.eachCell({ includeEmpty: true }, (c, j) => {
        if (j > head.length) return
        c.border = { top: LINE, bottom: LINE, left: LINE, right: LINE }
        if (j > 1) { c.alignment = { horizontal: 'right' }; c.numFmt = head[j - 1].includes('%') ? '0%' : '#,##0' }
        if (isTotal) { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREY } } }
        if (red.includes(j) && typeof c.value === 'number' && c.value > 0) c.font = { bold: true, color: { argb: 'FFB91C1C' } }
      })
    })
  }

  // Heading and key points
  const head = put(['Indofast · Network report'])
  head.getCell(1).font = { bold: true, size: 16, color: { argb: NAVY } }
  put([`As of ${dmy(n.today)} · all numbers in QIS · dropped sites are never counted`]).getCell(1).font = { italic: true, color: { argb: 'FF64748B' } }
  title('Key points')
  n.points.forEach(p => { const row = put([`•  ${p}`]); ws.mergeCells(row.number, 1, row.number, 7); row.getCell(1).alignment = { wrapText: true, vertical: 'top' }; row.height = 30 })

  // 1. Network today
  title('1. Network today')
  const open = s.open
  const line = (label, recs) => [label, ...TYPES.map(t => Q(ofType(recs, t))), Q(recs)]
  table(['', ...TYPES, 'Total'], [
    line('Energized (live)', s.energized),
    line('Handed over, awaiting energisation', s.awaiting),
    line('Pipeline · deals', open.filter(x => !lead(x))),
    line('Pipeline · leads', open.filter(lead)),
    line('On hold', s.hold),
  ])

  // 2. Month by month plan
  title(`2. Handover and energisation plan, ${n.fy}`)
  const months = []
  for (let m = s.fyStart; m <= n.fyEnd; m = addMonths(m, 1)) months.push(m)
  const hoFrom = s.ho.done.map(x => String(x.day).slice(0, 7)).filter(Boolean).sort()[0] || s.cur // handover dates are only recorded from this month on
  const planRow = (label, a, b) => [label, (b || a) < hoFrom ? '' : Q(inMonth(s.ho.done, a, b)), Q(inMonth(n.hoDue, a, b)), Q(inMonth(s.en.done, a, b)), Q(inMonth(n.enDue, a, b))]
  const rows = months.map(m => planRow(`${monthName(m, { month: 'short', year: 'numeric' })}${m === s.cur ? '  (this month)' : ''}`, m))
  const totalFy = planRow(`Total ${n.fy}`, months[0], n.fyEnd)
  table(['Month', 'Handed over', 'Handover still due', 'Energized', 'Energisation still due'], [
    ...rows,
    planRow(`${n.next} (Apr–Mar)`, addMonths(n.fyEnd, 1), addMonths(n.fyEnd, 12)),
    ['No date committed yet', '', Q(s.ho.nodate), '', Q(s.en.nodate)],
    totalFy,
  ], { total: true, red: [3, 5] })
  put([`"Still due" in a past month, in red, means the committed date has passed and the milestone is not done. Handover dates are recorded from ${monthName(hoFrom, { month: 'short', year: 'numeric' })}.`]).getCell(1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } }

  // 3. Pipeline by stage
  title('3. Open sites by stage')
  const stageRows = [...PIPE_STAGES.map(([l, keys]) => [l, open.filter(x => keys.includes(key[x.deal.stage_id]))]), ['Handover done, awaiting energisation', s.awaiting], ['On hold', s.hold]].filter(([, x]) => x.length)
  const all = stageRows.flatMap(([, x]) => x)
  table(['Stage', 'Leads', 'Deals', 'Total QIS', 'Sites'], [
    ...stageRows.map(([l, x]) => [l, Q(x.filter(lead)), Q(x.filter(y => !lead(y))), Q(x), countSites(x)]),
    ['Total', Q(all.filter(lead)), Q(all.filter(y => !lead(y))), Q(all), countSites(all)],
  ], { total: true })

  // 4. Cities
  title('4. By city')
  const names = [...CITY_GROUPS.map(([c]) => c), 'Other cities']
  const pick = (recs, i) => recs.filter(x => inGroup(x.city, i))
  const tgt = i => Object.entries(FY_TARGETS).filter(([c]) => inGroup(c, i)).reduce((a, [, v]) => a + v, 0)
  const cityRows = names.map((c, i) => {
    const live = Q(pick(s.energized, i)), t = tgt(i)
    return [c, t, live, t ? live / t : '', Q(pick(s.awaiting, i)), Q(pick(open, i)), Q(inMonth(pick(n.hoDue, i), s.cur)), Q(pick(s.ho.missed, i)) + Q(pick(s.en.missed, i))]
  })
  table(['City', `${n.fy} target`, 'Energized', '% of target', 'Handed over, not live', 'Pipeline', 'Handover due this month', 'Past committed date'], [
    ...cityRows,
    ['Total', n.target, n.live, n.live / n.target, n.awaiting, Q(open), n.hoDueM, n.hoLate + n.enLate],
  ], { total: true, red: [8] })
  ws.getColumn(8).width = 14
  for (let i = 2; i <= 8; i++) ws.getColumn(i).width = 14

  // Sheet 2: Strategic Partnerships — IOCL / Railways / Others, each opening into its partners (CPOs)
  const sp = wb.addWorksheet('Strategic Partnerships', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }], properties: { outlineProperties: { summaryBelow: false } }, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } })
  const spp = recs => recs.filter(x => x.type === 'SPP')
  const SPP_STAGES = [['Site scouted', ['scouting', 'scouted']], ['CPT approved', ['cpt_approved']], ['PESO applied', ['peso_applied']], ['PESO approved', ['peso_approved']]]
  const sets = { live: spp(s.energized), awaiting: spp(s.awaiting), open: spp(open), hold: spp(s.hold), due: inMonth(spp(n.hoDue), s.cur), late: [...spp(s.ho.missed), ...spp(s.en.missed)] }
  const spHead = ['Partner (CPO)', 'Energized', 'Handed over, not live', ...SPP_STAGES.map(([l]) => l), 'Total pipeline', 'On hold', 'Handover due this month', 'Past committed date']
  sp.columns = [{ width: 30 }, ...spHead.slice(1).map(() => ({ width: 13 }))]
  sp.getCell('A1').value = 'Strategic Partnerships'; sp.getCell('A1').font = { bold: true, size: 14, color: { argb: NAVY } }
  sp.getCell('A2').value = `As of ${dmy(n.today)} · QIS · click + on the left to see each partner (CPO)`; sp.getCell('A2').font = { italic: true, color: { argb: 'FF64748B' } }
  const sh = sp.getRow(4); sh.values = spHead; sh.height = 30
  sh.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
  const spVals = (label, test) => {
    const f = k => sets[k].filter(x => test(partnerOf(x)))
    const o = f('open')
    return [label, Q(f('live')), Q(f('awaiting')), ...SPP_STAGES.map(([, keys]) => Q(o.filter(x => keys.includes(key[x.deal.stage_id])))), Q(o), Q(f('hold')), Q(f('due')), Q(f('late'))]
  }
  const spRow = (vals, kind) => {
    const row = sp.addRow(vals)
    row.eachCell({ includeEmpty: true }, (c, j) => {
      if (j > spHead.length) return
      c.border = { top: LINE, bottom: LINE, left: LINE, right: LINE }
      if (j > 1) { c.numFmt = '#,##0;;–'; c.alignment = { horizontal: 'right' } }
      if (kind !== 'partner') { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kind === 'total' ? 'FFE2E8F0' : GREY } } }
      if (j === spHead.length && c.value > 0) c.font = { bold: true, color: { argb: 'FFB91C1C' } }
    })
    if (kind === 'partner') { row.outlineLevel = 1; row.hidden = true; row.getCell(1).alignment = { indent: 2 } }
  }
  const partners = [...new Set(Object.values(sets).flat().map(partnerOf))]
  for (const g of ['IOCL', 'Railways', 'Others']) {
    const mine = partners.filter(p => partnerGroup(p) === g)
    const vals = mine.map(p => spVals(p, x => x === p)).sort((a, b) => b.slice(1).reduce((x, y) => x + y, 0) - a.slice(1).reduce((x, y) => x + y, 0))
    spRow(spVals(`${g}  (${mine.length} partner${mine.length === 1 ? '' : 's'})`, x => partnerGroup(x) === g), 'group')
    vals.forEach(v => spRow(v, 'partner'))
  }
  spRow(spVals('Total SPP', () => true), 'total')
  sp.addRow([])
  sp.addRow(['Partner comes from the SPP account set on each site; energized tracker stations use the code in their name (IOC, IRS, BMR, DTL…).']).getCell(1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } }

  // Sheet 3: the sites behind the numbers
  const ds = wb.addWorksheet('Sites', { views: [{ state: 'frozen', ySplit: 1 }] })
  const cols = [['City', 14], ['Region', 9], ['Site', 42], ['Site type', 11], ['Lead / Deal', 11], ['Stage', 22], ['QIS', 7], ['Owner', 16], ['Expected handover', 15], ['Expected energisation', 15], ['Status', 26]]
  ds.columns = cols.map(([h, w]) => ({ header: h, width: w }))
  const hr = ds.getRow(1)
  hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { vertical: 'middle', wrapText: true } }); hr.height = 30
  const ho = d => !!d && ['ho_done'].includes(key[d.stage_id])
  const sites = n.s.open.concat(n.s.awaiting, n.s.hold).map(x => x.deal).filter(d => !isTrackerSite(d))
  const statusOf = d => {
    const eho = String(d.extra?.expected_ho || '').slice(0, 10), een = String(d.extra?.expected_en || '').slice(0, 10)
    if (d.stage_category === 'hold') return 'On hold'
    if (!ho(d) && eho && eho < n.today) return 'Handover date passed'
    if (een && een < n.today) return 'Energisation date passed'
    if (!ho(d) && !eho) return 'No handover date'
    return 'On track'
  }
  const order = Object.fromEntries(stages.map(x => [x.id, x.sort_order]))
  sites.sort((a, b) => String(a.city).localeCompare(String(b.city)) || (order[b.stage_id] || 0) - (order[a.stage_id] || 0) || String(a.name).localeCompare(String(b.name)))
  for (const d of sites) {
    const row = ds.addRow([d.city || '', d.region || '', d.name, d.site_type || '', d.record_type === 'lead' ? 'Lead' : 'Deal', d.stage_name, Number(d.extra?.qis_count) || 0,
      d.owner || '', d.extra?.expected_ho ? new Date(String(d.extra.expected_ho).slice(0, 10)) : '', d.extra?.expected_en ? new Date(String(d.extra.expected_en).slice(0, 10)) : '', statusOf(d)])
    row.getCell(9).numFmt = row.getCell(10).numFmt = 'dd-mmm-yy'
    if (/passed/.test(row.getCell(11).value)) row.getCell(11).font = { bold: true, color: { argb: 'FFB91C1C' } }
  }
  ds.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }
  return wb.xlsx.writeBuffer()
}
