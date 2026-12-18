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
  const ws = wb.addWorksheet('Property acquisition', { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } })
  ws.columns = [{ width: 26 }, ...Array(14).fill({ width: 11 })]
  let r = 1
  const put = vals => { const row = ws.getRow(r++); vals.forEach((v, i) => { row.getCell(i + 1).value = v }); return row }
  const title = t => { r++; put([t]).getCell(1).font = { bold: true, size: 12, color: { argb: NAVY } } }
  const table = (head, rows, { total, red = [] } = {}) => {
    const h = put(head)
    h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
    h.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' }; h.height = 44
    rows.forEach((vals, i) => {
      const row = put(vals), isTotal = total && i === rows.length - 1
      row.eachCell({ includeEmpty: true }, (c, j) => {
        if (j > head.length) return
        c.border = { top: LINE, bottom: LINE, left: LINE, right: LINE }
        if (j > 1) { c.alignment = { horizontal: 'right' }; c.numFmt = '#,##0;;–' }
        if (isTotal) { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREY } } }
        if (red.includes(j) && typeof c.value === 'number' && c.value > 0) c.font = { bold: true, color: { argb: 'FFB91C1C' } }
      })
    })
  }
  // Property acquisition = Franchise + Private
  const ACQ = ['Franchise', 'Private'], acq = recs => recs.filter(x => ACQ.includes(x.type))
  const A = { live: acq(s.energized), awaiting: acq(s.awaiting), open: acq(s.open), hold: acq(s.hold), hoDone: acq(s.ho.done), hoDue: acq(n.hoDue), enDone: acq(s.en.done), enDue: acq(n.enDue), hoLate: acq(s.ho.missed), enLate: acq(s.en.missed), hoNo: acq(s.ho.nodate), enNo: acq(s.en.nodate) }
  const open = A.open

  put(['Property acquisition · Franchise + Private']).getCell(1).font = { bold: true, size: 16, color: { argb: NAVY } }
  put([`QIS · ${dmy(n.today)}`]).getCell(1).font = { color: { argb: 'FF64748B' } }

  title('Network today')
  const line = (label, recs) => [label, ...ACQ.map(t => Q(ofType(recs, t))), Q(recs)]
  table(['', ...ACQ, 'Total'], [line('Handed over, not live', A.awaiting), line('Pipeline · deals', open.filter(x => !lead(x))), line('Pipeline · leads', open.filter(lead)), line('On hold', A.hold)])

  title(`Month by month · ${n.fy}`)
  const hoFrom = A.hoDone.map(x => String(x.day).slice(0, 7)).filter(Boolean).sort()[0] || s.cur // handover dates exist from here on
  const months = []
  for (let m = hoFrom; m <= n.fyEnd; m = addMonths(m, 1)) months.push(m)
  const nextFrom = addMonths(n.fyEnd, 1), nextTo = addMonths(n.fyEnd, 12)
  const across = (label, recs, none) => [label, ...months.map(m => Q(inMonth(recs, m))), Q(inMonth(recs, nextFrom, nextTo)), none === undefined ? '' : Q(none), Q(inMonth(recs, months[0], n.fyEnd))]
  table(['', ...months.map(m => monthName(m) + (m === s.cur ? ' ◂' : '')), n.next, 'No date', `Total to Mar`], [
    across('Handed over', A.hoDone),
    across('Handover due', A.hoDue, A.hoNo),
    across('Energisation due', A.enDue, A.enNo),
  ])
  { const row = r - 1; for (let i = 0; i < months.length; i++) if (months[i] < s.cur) [row - 1, row].forEach(rr => { const c = ws.getRow(rr).getCell(i + 2); if (c.value > 0) c.font = { bold: true, color: { argb: 'FFB91C1C' } } }) }

  title('Pipeline by stage')
  const stageRows = [...PIPE_STAGES.map(([l, keys]) => [l, open.filter(x => keys.includes(key[x.deal.stage_id]))]), ['Handover done', A.awaiting], ['On hold', A.hold]].filter(([, x]) => x.length)
  const all = stageRows.flatMap(([, x]) => x)
  table(['Stage', 'Leads', 'Deals', 'Total', 'Sites'], [
    ...stageRows.map(([l, x]) => [l, Q(x.filter(lead)), Q(x.filter(y => !lead(y))), Q(x), countSites(x)]),
    ['Total', Q(all.filter(lead)), Q(all.filter(y => !lead(y))), Q(all), countSites(all)],
  ], { total: true })

  title('By city')
  const names = [...CITY_GROUPS.map(([c]) => c), 'Others']
  const pick = (recs, i) => recs.filter(x => inGroup(x.city, i))
  const late = [...A.hoLate, ...A.enLate]
  table(['City', 'Handed over, not live', 'Pipeline', 'Handover due this month', 'Past committed date'], [
    ...names.map((c, i) => [c, Q(pick(A.awaiting, i)), Q(pick(open, i)), Q(inMonth(pick(A.hoDue, i), s.cur)), Q(pick(late, i))]),
    ['Total', Q(A.awaiting), Q(open), Q(inMonth(A.hoDue, s.cur)), Q(late)],
  ], { total: true, red: [5] })

  // Strategic Partnerships — IOCL / Railways / Others, each opening into its partners (CPOs)
  const sp = wb.addWorksheet('Strategic Partnerships', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }], properties: { outlineProperties: { summaryBelow: false } }, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } })
  const spp = recs => recs.filter(x => x.type === 'SPP')
  const SPP_STAGES = [['Site scouted', ['scouting', 'scouted']], ['CPT approved', ['cpt_approved']], ['PESO applied', ['peso_applied']], ['PESO approved', ['peso_approved']]]
  const sets = { live: spp(s.energized), awaiting: spp(s.awaiting), open: spp(s.open), hold: spp(s.hold), due: inMonth(spp(n.hoDue), s.cur), late: [...spp(s.ho.missed), ...spp(s.en.missed)] }
  const spHead = ['Partner (CPO)', 'Handed over, not live', ...SPP_STAGES.map(([l]) => l), 'Total pipeline', 'On hold', 'Handover due this month', 'Past committed date']
  sp.columns = [{ width: 30 }, ...spHead.slice(1).map(() => ({ width: 13 }))]
  sp.getCell('A1').value = 'Strategic Partnerships · SPP'; sp.getCell('A1').font = { bold: true, size: 14, color: { argb: NAVY } }
  sp.getCell('A2').value = `QIS · ${dmy(n.today)} · + for partners`; sp.getCell('A2').font = { color: { argb: 'FF64748B' } }
  const sh = sp.getRow(4); sh.values = spHead; sh.height = 44
  sh.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
  const spVals = (label, test) => {
    const f = k => sets[k].filter(x => test(partnerOf(x)))
    const o = f('open')
    return [label, Q(f('awaiting')), ...SPP_STAGES.map(([, keys]) => Q(o.filter(x => keys.includes(key[x.deal.stage_id])))), Q(o), Q(f('hold')), Q(f('due')), Q(f('late'))]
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

  // Raw data: every open site
  const ds = wb.addWorksheet('Raw data', { views: [{ state: 'frozen', ySplit: 1 }] })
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
