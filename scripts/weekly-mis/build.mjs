import { partnerOf, partnerGroup } from '../../src/lib/ceoReport.js'
import fs from 'fs'
import ExcelJS from 'exceljs'
import { buildSummary, sumQis } from '../../src/lib/summary.js'
import { EMPTY_FILTERS } from '../../src/lib/deals.js'
import { addMonths, monthName, TILL } from '../../src/lib/months.js'

const D = JSON.parse(fs.readFileSync(process.argv[2] || 'data.json'))
const stages = D.stages, key = Object.fromEntries(stages.map(x => [x.id, x.key]))
const s = buildSummary({ deals: D.site_overview, network: D.network_points, stages, cities: D.cities, team: D.team_members, filters: EMPTY_FILTERS, months: TILL })
const Q = recs => Math.ceil(recs.reduce((a, r) => a + (Number(r.qis) || 0), 0) - 1e-6)
const today = s.today
const ist = iso => new Date(new Date(iso).getTime() + 330 * 6e4).toISOString().slice(0, 10)
const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const dow = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7 // Mon = 0
const wk0 = addD(today, -dow), wkPrev = addD(wk0, -7), nxt = [addD(wk0, 7), addD(wk0, 13)]
const mStart = today.slice(0, 8) + '01', fyEnd = `${+s.fyStart.slice(0, 4) + 1}-03`, cur = s.cur
const fmt = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const between = (a, b) => r => r.day >= a && r.day <= b
const W = { mtd: between(mStart, today), wk: between(wk0, today), lastwk: between(wkPrev, addD(wk0, -1)), next: between(nxt[0], nxt[1]) }
const LBL = { mtd: `MTD (${fmt(mStart)}–${fmt(today)})`, wk: `This week (${fmt(wk0)}–${fmt(today)})`, lastwk: `Last week (${fmt(wkPrev)}–${fmt(addD(wk0, -1))})`, next: `Next week (${fmt(nxt[0])}–${fmt(nxt[1])})` }

// Stage moves from the history: { site, type, city, qis, stage, day }, dropped sites and bulk imports left out
const sites = Object.fromEntries(D.site_overview.map(x => [x.id, x]))
const IMPORT = ['spp_pipeline', 'qis_tracker', 'payment_tracker']
const moves = D.history.map(h => ({ h, x: sites[h.site_id] })).filter(({ x }) => x && x.stage_category !== 'dropped' && !IMPORT.includes(x.extra?.source))
  .map(({ h, x }) => ({ site: x.id, type: x.site_type, city: x.city, qis: Number(x.extra?.qis_count) || 0, stage: key[h.to], day: ist(h.at) }))
const pool = recs => recs.map(r => ({ site: r.site, type: r.type, city: r.city, qis: r.qis, day: r.day, stage: key[r.deal?.stage_id], lead: r.deal?.record_type === 'lead', iocl: r.type === 'SPP' && partnerGroup(partnerOf(r)) === 'IOCL' }))
const P = { open: pool(s.open), awaiting: pool(s.awaiting), hold: pool(s.hold), hoDone: pool(s.ho.done), enDone: pool(s.en.done), hoDue: pool([...s.ho.pending, ...s.ho.missed]), enDue: pool([...s.en.pending, ...s.en.missed]), hoLate: pool(s.ho.missed), hoNo: pool(s.ho.nodate) }

const TEAMS = {
  paq: { name: 'Property acquisition', type: t => t === 'Franchise' || t === 'Private', steps: [['Scouting', ['scouting']], ['Site scouted', ['scouted']], ['Feasibility', ['deployment_feasibility']], ['LOI', ['loi_signed']], ['Agreement', ['agreement_signed']]] },
  spp: { name: 'Strategic partnerships (SPP)', type: t => t === 'SPP', steps: [['Site scouted', ['scouting', 'scouted']], ['CPT approved', ['cpt_approved']], ['PESO applied', ['peso_applied']], ['PESO approved', ['peso_approved']]] },
}
// Rows: India first, then the cities in the CEO's order
const NCR = ['Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad']
const MAIN = [['Bangalore', 'Bengaluru'], ['Hyderabad', 'Hyderabad'], ['Chennai', 'Chennai'], ['Mumbai', 'Mumbai'], ['Pune', 'Pune']]
function rowsFor(team) {
  const all = [...Object.values(P).flat(), ...moves].filter(r => team.type(r.type))
  const others = [...new Set(all.map(r => r.city))].filter(c => c && !NCR.includes(c) && !MAIN.some(([, m]) => m === c)).sort()
  return [
    { label: 'India', t: () => true, india: true },
    { label: 'NCR', t: r => NCR.includes(r.city), kids: NCR.map(c => ({ label: c, t: r => r.city === c })) },
    ...MAIN.map(([l, c]) => ({ label: l, t: r => r.city === c })),
    { label: 'Other cities', t: r => others.includes(r.city), kids: others.map(c => ({ label: c, t: r => r.city === c })) },
  ]
}

// Column helpers: each returns (team, rowTest) => number
const of = (list, team, t, extra = () => true) => list.filter(r => team.type(r.type) && t(r) && extra(r))
const stock = keys => (team, t) => Q(of(P.open, team, t, r => keys.includes(r.stage)))
const moved = (keys, win) => (team, t) => Q(of(moves, team, t, r => keys.includes(r.stage) && W[win](r)))
const hoIn = win => (team, t) => Q(of(P.hoDone, team, t, W[win]))
const enIn = win => (team, t) => Q(of(P.enDone, team, t, W[win]))
const hoDueIn = (a, b) => (team, t) => Q(of(P.hoDue, team, t, r => String(r.day) >= a && String(r.day) <= b))
const enDueIn = (a, b) => (team, t) => Q(of(P.enDue, team, t, r => String(r.day) >= a && String(r.day) <= b))
const late = (team, t) => Q(of(P.hoLate, team, t))
const nodate = (team, t) => Q(of(P.hoNo, team, t))
const awaiting = (team, t) => Q(of(P.awaiting, team, t))
const pipe = (team, t) => Q(of(P.open, team, t))
const monthEnd = m => addD(addMonths(m, 1) + '-01', -1)

// ---------- Weekly MIS: two tables ----------
const wb = new ExcelJS.Workbook()
const ws = wb.addWorksheet('Weekly MIS', { views: [{ state: 'frozen', xSplit: 1, showGridLines: false, zoomScale: 90 }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 2, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } } })
const FONT = 'Calibri'
const F = (o = {}) => ({ name: FONT, size: 11, color: { argb: 'FF1F2937' }, ...o })
const fillC = (c, argb) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } } }
const bg = argb => ({ type: 'pattern', pattern: 'solid', bgColor: { argb } })
const B = (argb, style = 'thin') => ({ style, color: { argb } })
const NUM = '#,##0;-#,##0;""'
const curEnd = monthEnd(cur), FYL = `FY${s.fyStart.slice(2, 4)}-${fyEnd.slice(2, 4)}`
const MON = monthName(cur, { month: 'long' })
// Weeks of the month: W1 1–7, W2 8–14, W3 15–21, W4 22–end
const wkOf = d => Math.min(4, Math.floor((+String(d).slice(8, 10) - 1) / 7) + 1)
const thisWk = wkOf(today)
const inWeek = n => x => String(x.day).slice(0, 7) === cur && wkOf(x.day) === n
const awaitPool = s.awaiting.map(r => ({ type: r.type, city: r.city, qis: r.qis, en: String(r.deal?.extra?.expected_en || '').slice(0, 10) }))
const monthsAhead = []; for (let m = cur; m <= fyEnd; m = addMonths(m, 1)) monthsAhead.push(m)
const iocl = x => partnerGroup(partnerOf(x)) === 'IOCL'
const openRaw = s.open // keep deal for lead/deal and partner
const openPool = openRaw.map(r => ({ type: r.type, city: r.city, qis: r.qis, stage: key[r.deal?.stage_id], lead: r.deal?.record_type === 'lead', iocl: r.type === 'SPP' && iocl(r) }))
const scoutKeys = ['scouting', 'scouted']

const PAL = { mtd: ['FF1F4E79', 'FFDCE6F2', 'FF5B8DC9'], chg: ['FF9A6700', 'FFF7EBC8', 'FFE0A526'], nxt: ['FF5B3A8E', 'FFE6DFF2', 'FF8E6CC4'] }
// Rows: the CEO's benchmark cities; his December targets split between SPP and property acquisition by his own Dec-26 SPP / PA pipeline
// Bangalore / Hyderabad / Chennai: December exit split 50:50 between SPP and PA, less QIS handed over before 1 Dec and not yet energised
// (Bangalore exit 157 -> PA 79 - 57 = 22, SPP 78 - 0 = 78; Hyderabad 132 -> PA 66 - 30 = 36, SPP 66 - 25 = 41; Chennai 0)
const LABEL = { Bengaluru: 'Bangalore' }
const FIVE = ['Delhi', 'Gurugram', 'Noida', 'Mumbai', 'Pune', 'Bengaluru', 'Hyderabad', 'Chennai']
const CITY = [['India', x => FIVE.includes(x.city)], ...FIVE.map(c => [LABEL[c] || c, x => x.city === c])]
const CEO_TGT = { acq: { Pune: 26, Delhi: 66, Gurugram: 24, Noida: 9, Mumbai: 17, Bengaluru: 22, Hyderabad: 36, Chennai: 0 }, spp: { Pune: 6, Delhi: 161, Gurugram: 4, Noida: 2, Mumbai: 55, Bengaluru: 78, Hyderabad: 41, Chennai: 0 } }
// Periods: MTD, last full week (Mon–Sun), the week before it (for the arrows), and next week
const lastWk = [addD(wk0, -7), addD(wk0, -1)], prevWk = [addD(wk0, -14), addD(wk0, -8)], thisWkR = [wk0, addD(wk0, 6)]
const isMonday = dow === 0
const chgR = isMonday ? lastWk : [wk0, today], chgPrev = isMonday ? prevWk : lastWk
const nxtR = isMonday ? thisWkR : nxt
const inR = ([a, b2]) => x => String(x.day) >= a && String(x.day) <= b2
const mtdR = [mStart, today]
ws.getColumn(1).width = 15
const t1 = ws.getCell('A1'); t1.value = 'Weekly MIS'; t1.font = F({ bold: true, size: 20, color: { argb: 'FF1F4E79' } })
const t2 = ws.getCell('A2'); t2.value = `As of ${fmt(today)} ${today.slice(0, 4)} · all figures in QIS`; t2.font = F({ size: 10, color: { argb: 'FF6B7280' } })
let r = 4
const L = c => ws.getColumn(c).letter

/** One team: a banner, then three blocks (MTD / change since last week / next week target) over the same columns. */
// MTD splits Handover and Energised into Target and Achieved
const splitCols = base => base.flatMap(c => (c.k === 'ho' || c.k === 'en') ? [{ ...c, sg: c.h, h: 'Achieved', ach: true, w: 10 }, { ...c, sg: c.h, h: 'Target', k: c.k + 'T', tgt: true, w: 10 }] : [c])
function teamTable(name, baseCols, blocks) {
  const widest = baseCols
  widest.forEach((col, i) => { ws.getColumn(i + 2).width = Math.max(ws.getColumn(i + 2).width || 0, col.w || 12) })
  const last = widest.length + 1
  // helper columns (hidden) hold the week-before values for the change arrows
  const helper0 = 40
  const ra = ws.getRow(r); ra.getCell(1).value = name
  for (let k = 1; k <= last; k++) { const x = ra.getCell(k); fillC(x, 'FF111827'); x.font = F({ bold: true, size: 13, color: { argb: 'FFFFFFFF' } }); x.alignment = { vertical: 'middle', indent: 1 } }
  ra.height = 26; if (r > 5) ws.getRow(r - 1).addPageBreak(); r++
  for (const bk of blocks) {
    const [p0, p1, p2] = PAL[bk.key]
    const cols = bk.split ? splitCols(baseCols) : bk.cols ? bk.cols(baseCols) : bk.only ? baseCols.filter(bk.only) : baseCols
    const bw = cols.length + 1
    // block title + column headers on one coloured row each
    const blockTop = r
    const rt = ws.getRow(r); rt.getCell(1).value = bk.title
    for (let k = 1; k <= bw; k++) { const x = rt.getCell(k); fillC(x, p0); x.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); x.alignment = { vertical: 'middle', indent: 1, wrapText: true } }
    ws.mergeCells(r, 1, r, bw); rt.height = bk.title.length > bw * 11 ? 32 : 20; r++
    if (cols.some(c => c.grp)) {
      const rg = ws.getRow(r)
      let i = 0
      while (i < cols.length) {
        let j = i; while (j + 1 < cols.length && cols[j + 1].grp === cols[i].grp) j++
        const x = rg.getCell(i + 2); x.value = cols[i].grp || ''
        if (j > i) ws.mergeCells(r, i + 2, r, j + 2)
        for (let q = i; q <= j; q++) { const y = rg.getCell(q + 2); fillC(y, cols[i].grp ? (cols[i].grp === 'IOCL' ? 'FF0F6E62' : 'FF8A3557') : p1); y.font = F({ bold: true, size: 10, color: { argb: 'FFFFFFFF' } }); y.alignment = { horizontal: 'center', vertical: 'middle' } }
        i = j + 1
      }
      fillC(rg.getCell(1), p1); rg.height = 18; r++
    }
    let sgRow = null
    if (cols.some(c => c.sg)) {
      sgRow = r
      const rs = ws.getRow(r)
      let i = 0
      while (i < cols.length) {
        let j = i; while (cols[i].sg && j + 1 < cols.length && cols[j + 1].sg === cols[i].sg && cols[j + 1].grp === cols[i].grp) j++
        if (cols[i].sg) { rs.getCell(i + 2).value = cols[i].sg; if (j > i) ws.mergeCells(r, i + 2, r, j + 2) }
        for (let q = i; q <= j; q++) { const y = rs.getCell(q + 2); fillC(y, p1); y.font = F({ bold: true, size: 10, color: { argb: p0 } }); y.alignment = { horizontal: 'center', vertical: 'middle' }; if (cols[i].sg) y.border = { bottom: B(p0) } }
        i = j + 1
      }
      fillC(rs.getCell(1), p1); rs.height = 18; r++
    }
    const rh = ws.getRow(r); rh.getCell(1).value = 'City'
    cols.forEach((col, i) => { rh.getCell(i + 2).value = col.h })
    for (let k = 1; k <= bw; k++) { const x = rh.getCell(k); fillC(x, p1); x.font = F({ bold: true, size: 10, color: { argb: p0 } }); x.alignment = { horizontal: k === 1 ? 'left' : 'center', vertical: 'middle', wrapText: true, indent: k === 1 ? 1 : 0 }; x.border = { bottom: B(p0, 'medium') } }
    rh.height = 32; r++
    const first = r
    const rows = CITY
    rows.forEach(([nm, t], i) => {
      const row = ws.getRow(r), india = nm === 'India'
      row.getCell(1).value = india ? 'Total' : nm
      cols.forEach((col, ci) => {
        const x = row.getCell(ci + 2), v = bk.v(col, t)
        const pv = bk.prev ? bk.prev(col, t) || 0 : 0
        const tg = col.ach ? bk.v({ ...col, k: col.k + 'T' }, t) || 0 : 0
        x.value = v === null ? null : v || (pv > 0 || tg > 0 ? 0 : null); x.numFmt = bk.prev || tg > 0 ? '#,##0' : NUM
        if (col.k === 'ctgt' || col.k === 'net') fillC(x, col.k === 'ctgt' ? 'FFFFF4D6' : 'FFEEF2F7')
        if (col.ach && tg > 0) x._tg = tg
        if (col.tgt) { x.font = F({ bold: india, size: india ? 12 : 11, color: { argb: 'FF6B7280' } }) }
        x.alignment = { horizontal: 'center', vertical: 'middle' }
        x.font = F({ bold: india || col.k === 'ctgt', size: india ? 12 : 11 })
        if (v === null) fillC(x, india ? 'FFEDEDED' : 'FFF5F5F5') // not tracked for this block
        if (bk.prev) { const h = ws.getRow(r).getCell(helper0 + ci); h.value = bk.prev(col, t) || 0 }
      })
      for (let k = 1; k <= bw; k++) {
        const x = row.getCell(k)
        if (k === 1) { x.font = F({ bold: true, size: india ? 12 : 11, color: { argb: india ? 'FF111827' : 'FF374151' } }); x.alignment = { vertical: 'middle', indent: india ? 1 : 2 } }
        if (india) { if (!x.fill) fillC(x, 'FFF1F5F9'); x.border = { bottom: B('FF111827') } }
        else { if (i % 2 === 0 && !x.fill) fillC(x, 'FFFAFAFA'); x.border = { bottom: B('FFE5E7EB') } }
      }
      row.height = india ? 22 : 19
      r++
    })
    const lastRow = r - 1
    cols.forEach((col, ci) => {
      const c = ci + 2, ref = `${L(c)}${first}:${L(c)}${lastRow}`, refCities = `${L(c)}${first + 1}:${L(c)}${lastRow}`
      if (col.ach) {
        for (let rr = first; rr <= lastRow; rr++) {
          const tg = ws.getRow(rr).getCell(c)._tg
          if (!tg) continue
          const A = `${L(c)}${rr}`
          ws.addConditionalFormatting({ ref: A, rules: [
            { type: 'expression', formulae: [`N(${A})>=${tg}`], style: { fill: bg('FF63BE7B'), font: { color: { argb: 'FFFFFFFF' }, bold: true } }, priority: 1 },
            { type: 'expression', formulae: [`N(${A})>=${tg}/2`], style: { fill: bg('FFFFD966'), font: { color: { argb: 'FF7F6000' }, bold: true } }, priority: 2 },
            { type: 'expression', formulae: [`N(${A})>0`], style: { fill: bg('FFF4B183'), font: { color: { argb: 'FF833C0B' }, bold: true } }, priority: 3 },
            { type: 'expression', formulae: ['TRUE'], style: { fill: bg('FFF8696B'), font: { color: { argb: 'FFFFFFFF' }, bold: true } }, priority: 4 },
          ] })
        }
      } else if (col.tgt) {
      } else if (bk.key === 'mtd' && col.k !== 'net' && lastRow > first) ws.addConditionalFormatting({ ref: refCities, rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'max' }], color: { argb: p2 } }] })
      if (bk.key === 'chg') {
        // green if up on the week before, red if down, amber if level
        const H = L(helper0 + ci)
        for (let rr = first; rr <= lastRow; rr++) ws.addConditionalFormatting({ ref: `${L(c)}${rr}`, rules: [
          { type: 'expression', formulae: [`N(${L(c)}${rr})>${H}${rr}`], style: { fill: bg('FFC6EFCE'), font: { color: { argb: 'FF006100' }, bold: true } }, priority: 1 },
          { type: 'expression', formulae: [`AND(N(${L(c)}${rr})<${H}${rr})`], style: { fill: bg('FFFFC7CE'), font: { color: { argb: 'FF9C0006' }, bold: true } }, priority: 2 },
          { type: 'expression', formulae: [`AND(N(${L(c)}${rr})=${H}${rr},${H}${rr}>0)`], style: { fill: bg('FFFFEB9C'), font: { color: { argb: 'FF9C5700' } } }, priority: 3 },
        ] })
      }
      if (bk.key === 'nxt') ws.addConditionalFormatting({ ref: refCities, rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'max' }], color: { argb: p2 } }] })
    })
    {
      const GRID = B('FFBFC5CE'), HEAD = B('FFFFFFFF'), FRAME = B('FF1F2937', 'medium')
      const headTop = blockTop + 1
      for (let rr = headTop; rr <= lastRow; rr++) for (let k = 1; k <= bw; k++) {
        const x = ws.getRow(rr).getCell(k), head = rr < first
        x.border = { top: head ? HEAD : GRID, bottom: head ? HEAD : GRID, left: head ? HEAD : GRID, right: head ? HEAD : GRID }
        if (rr === first - 1) x.border.bottom = B(p0, 'medium')           // under the column headers
        if (rr === first) { x.border.bottom = B('FF1F2937'); x.border.top = B(p0, 'medium') } // India row
        if (k === 1) x.border.right = B('FF9CA3AF')                       // after the city names
      }
      for (let rr = blockTop; rr <= lastRow; rr++) {                    // frame round the block
        const a0 = ws.getRow(rr).getCell(1), a1 = ws.getRow(rr).getCell(bw)
        a0.border = { ...(a0.border || {}), left: FRAME }; a1.border = { ...(a1.border || {}), right: FRAME }
      }
      for (let k = 1; k <= bw; k++) {
        const t = ws.getRow(blockTop).getCell(k), b2 = ws.getRow(lastRow).getCell(k)
        t.border = { ...(t.border || {}), top: FRAME }; b2.border = { ...(b2.border || {}), bottom: FRAME }
      }
      for (let rr = first; rr <= lastRow; rr++) { const x = ws.getRow(rr).getCell(1); x.alignment = { vertical: 'middle', indent: rr === first ? 1 : 2 } }
      // IOCL / Non-IOCL halves get a frame line between them
      for (let i = 1; i < cols.length; i++) if (cols[i].grp && cols[i].grp !== cols[i - 1].grp) for (let rr = headTop; rr <= lastRow; rr++) { const x = ws.getRow(rr).getCell(i + 2); x.border = { ...(x.border || {}), left: FRAME } }
    }
    if (sgRow) {
      const box = B('FF1F2937', 'medium')
      let i = 0
      while (i < cols.length) {
        if (!cols[i].sg) { i++; continue }
        let j = i; while (j + 1 < cols.length && cols[j + 1].sg === cols[i].sg && cols[j + 1].grp === cols[i].grp) j++
        for (let rr = sgRow; rr <= lastRow; rr++) {
          const a0 = ws.getRow(rr).getCell(i + 2), a1 = ws.getRow(rr).getCell(j + 2)
          a0.border = { ...(a0.border || {}), left: box }; a1.border = { ...(a1.border || {}), right: box }
          if (rr === sgRow) for (let q = i; q <= j; q++) { const x = ws.getRow(rr).getCell(q + 2); x.border = { ...(x.border || {}), top: box } }
          if (rr === lastRow) for (let q = i; q <= j; q++) { const x = ws.getRow(rr).getCell(q + 2); x.border = { ...(x.border || {}), bottom: box } }
        }
        i = j + 1
      }
    }
    r += 1
  }
  for (let k = helper0; k < helper0 + widest.length; k++) ws.getColumn(k).hidden = true
  r += 1
}

const ACQ = t => t === 'Franchise' || t === 'Private', SPPt = t => t === 'SPP'
const created = D.site_overview.filter(x => x.stage_category !== 'dropped' && !IMPORT.includes(x.extra?.source)).map(x => ({ type: x.site_type, city: x.city, qis: Number(x.extra?.qis_count) || 0, day: ist(x.created_at), iocl: x.site_type === 'SPP' && partnerGroup(partnerOf({ deal: x, name: x.name })) === 'IOCL' }))
const ioclSite = Object.fromEntries(D.site_overview.map(x => [x.id, partnerGroup(partnerOf({ deal: x, name: x.name })) === 'IOCL']))
let SIDE = null
const sideOk = x => (SIDE === 'iocl' ? (x.iocl ?? ioclSite[x.site]) : SIDE === 'non' ? !(x.iocl ?? ioclSite[x.site]) : true)
const sumIn = (list, type, t, rng, f = () => true) => Q(list.filter(x => type(x.type) && t(x) && inR(rng)(x) && f(x) && sideOk(x)))
const flow = (type, col, t, rng) => {
  SIDE = col.side || null
  if (col.k === 'new') return sumIn(created, type, t, rng)
  if (col.k === 'hoT' || col.k === 'hoAllT' || col.k === 'ctgt') return Object.entries(CEO_TGT[type === SPPt ? 'spp' : 'acq']).reduce((a, [c, n]) => a + (t({ city: c }) ? n : 0), 0)
  if (col.k === 'net') return Q(pool(s.energized).filter(x => type(x.type) && t(x)))
  if (col.k === 'hoAll') { SIDE = null; return sumIn(P.hoDone, type, t, rng) }
  if (col.k === 'hoT__old') return sumIn(P.hoDone, type, t, [mStart, curEnd]) + sumIn(P.hoDue, type, t, [mStart, curEnd])
  if (col.k === 'enT') return sumIn(P.enDone, type, t, [mStart, curEnd]) + sumIn(P.enDue, type, t, [mStart, curEnd])
  if (col.k === 'ho') return sumIn(P.hoDone, type, t, rng)
  if (col.k === 'en') return sumIn(P.enDone, type, t, rng)
  return sumIn(moves, type, t, rng, x => col.stages.includes(x.stage))
}
const runRate = (type, col, t) => { SIDE = col.side || null; const w = [1, 2, 3].map(i => sumIn(created, type, t, [addD(wk0, -7 * i), addD(wk0, -7 * i + 6)])); return Math.round((w[0] + w[1] + w[2]) / 3) }
// next week: Handover split into date passed (this month, not done) | this week | rest of the month, so done + these = month target
const flowCols = base => base.filter(c => !['net', 'ctgt', 'hoAll'].includes(c.k))
const mtdCols = base => base.map(c => c.mtdAch ? { ...c, ach: true } : c)
const nxtCols = base => base.filter(c => c.k === 'new' || c.k === 'ho').flatMap(c => c.k === 'ho' ? [{ ...c, sg: 'Handover', h: 'Date passed', k: 'hoLate', w: 10 }, { ...c, sg: 'Handover', h: `${fmt(nxtR[0])} – ${fmt(nxtR[1])}`, w: 11 }, { ...c, sg: 'Handover', h: `After ${fmt(nxtR[1])}`, k: 'hoRest', w: 10 }] : [c])
const due = (type, col, t, rng) => col.k === 'hoLate' ? (SIDE = col.side || null, sumIn(P.hoDue, type, t, [mStart, addD(nxtR[0], -1)])) : col.k === 'hoRest' ? (SIDE = col.side || null, sumIn(P.hoDue, type, t, [addD(nxtR[1], 1), curEnd])) : col.k === 'new' ? undefined : (SIDE = col.side || null, 0) || col.k === 'ho' ? sumIn(P.hoDue, type, t, rng) : col.k === 'en' ? sumIn(P.enDue, type, t, rng) : null
const blocksFor = type => [
  { key: 'mtd', cols: mtdCols, title: `MTD · ${fmt(mtdR[0])} – ${fmt(mtdR[1])}   (target = CEO's ${MON} benchmark · handover green met · yellow half · orange started · red nil)`, v: (col, t) => flow(type, col, t, mtdR) },
  { key: 'chg', cols: flowCols, title: `Last week · ${fmt(chgR[0])} – ${fmt(chgR[1])}   (green = up, red = down vs the week before)`, v: (col, t) => flow(type, col, t, chgR), prev: (col, t) => flow(type, col, t, chgPrev) },
  { key: 'nxt', cols: nxtCols, title: `Next week · ${fmt(nxtR[0])} – ${fmt(nxtR[1])}   (handovers by committed date)`, v: (col, t) => due(type, col, t, nxtR) },
]
teamTable('Property acquisition', [
  { h: 'Live network', k: 'net' },
  { h: `${MON} target`, k: 'ctgt', tgt: true },
  { h: 'Scouted', k: 'new' },
  { h: 'Under feasibility', stages: ['deployment_feasibility'] },
  { h: 'LOI / Agreement', stages: ['loi_signed', 'agreement_signed'] },
  { h: 'Handover', k: 'ho', mtdAch: true },
  { h: 'Energised', k: 'en' },
], blocksFor(ACQ))
teamTable('Strategic partnerships (SPP)', [
  { h: 'Live network', k: 'net', w: 11 },
  { h: `${MON} target`, k: 'ctgt', tgt: true, w: 11 },
  { h: 'Handover (all SPP)', k: 'hoAll', mtdAch: true, w: 12 },
  { grp: 'IOCL', side: 'iocl', h: 'Scouted', k: 'new', w: 11 },
  { grp: 'IOCL', side: 'iocl', h: 'PESO applied', stages: ['peso_applied'], w: 11 },
  { grp: 'IOCL', side: 'iocl', h: 'PESO approved', stages: ['peso_approved'], w: 11 },
  { grp: 'IOCL', side: 'iocl', h: 'Handover', k: 'ho', w: 11 },
  { grp: 'IOCL', side: 'iocl', h: 'Energised', k: 'en', w: 11 },
  { grp: 'Non-IOCL', side: 'non', h: 'Scouted', k: 'new', w: 11 },
  { grp: 'Non-IOCL', side: 'non', h: 'Handover', k: 'ho', w: 11 },
  { grp: 'Non-IOCL', side: 'non', h: 'Energised', k: 'en', w: 11 },
], blocksFor(SPPt))

// ---------- Raw data ----------
{
  const rd = wb.addWorksheet('Raw data', { views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }] })
  const H = [['Team', 12], ['City', 13], ['Site', 44], ['Site ID', 10], ['Site type', 10], ['IOCL / Non-IOCL', 13], ['Lead / Deal', 10], ['Stage', 22], ['QIS', 7], ['Owner', 16], ['Added on', 12], ['Handover date', 13], ['Expected handover', 14], ['Expected energisation', 14], ['Energised on', 13]]
  rd.columns = H.map(([h, w]) => ({ header: h, width: w }))
  const hr = rd.getRow(1); hr.height = 30
  hr.eachCell(c => { fillC(c, 'FF1F4E79'); c.font = F({ bold: true, color: { argb: 'FFFFFFFF' } }); c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true } })
  const order = Object.fromEntries(stages.map(x => [x.id, x.sort_order]))
  const dt = v => (v ? new Date(String(v).slice(0, 10) + 'T00:00:00Z') : null)
  const list = D.site_overview.filter(x => x.stage_category !== 'dropped' && !['qis_tracker', 'payment_tracker'].includes(x.extra?.source) && ['Franchise', 'Private', 'SPP'].includes(x.site_type))
    .map(x => ({ x, team: x.site_type === 'SPP' ? 'SPP' : 'Property acq.' }))
    .sort((a, b) => a.team.localeCompare(b.team) || String(a.x.city).localeCompare(String(b.x.city)) || (order[b.x.stage_id] || 0) - (order[a.x.stage_id] || 0) || String(a.x.name).localeCompare(String(b.x.name)))
  list.forEach(({ x, team }, i) => {
    const e = x.extra || {}
    const row = rd.addRow([team, x.city || '', x.name, x.site_code, x.site_type, x.site_type === 'SPP' ? (partnerGroup(partnerOf({ deal: x, name: x.name })) === 'IOCL' ? 'IOCL' : 'Non-IOCL') : '', x.record_type === 'lead' ? 'Lead' : 'Deal',
      x.stage_name, Number(e.qis_count) || 0, x.owner || '', dt(ist(x.created_at)), dt(e.ho_date), dt(e.expected_ho), dt(e.expected_en), dt(e.energized_on)])
    for (const k of [11, 12, 13, 14, 15]) row.getCell(k).numFmt = 'dd-mmm-yy'
    row.getCell(9).numFmt = '0.#'
    row.eachCell({ includeEmpty: true }, (c, k) => { if (k <= H.length) { c.font = F({ size: 10 }); c.border = { bottom: B('FFE5E7EB') }; if (i % 2) fillC(c, 'FFF8FAFC') } })
  })
  rd.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: H.length } }
}

// Excel wants <outlinePr> before <pageSetUpPr>; also guard number formats
const buf = Buffer.from(await wb.xlsx.writeBuffer())
const { default: JSZip } = await import('jszip')
const zip = await JSZip.loadAsync(buf)
for (const f of Object.keys(zip.files).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))) {
  const x = await zip.file(f).async('string')
  zip.file(f, x.replace(/<sheetPr>(<pageSetUpPr[^>]*\/>)(<outlinePr[^>]*\/>)<\/sheetPr>/, '<sheetPr>$2$1</sheetPr>'))
}
fs.writeFileSync(process.argv[3] || 'Weekly MIS.xlsx', await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
console.log('ok', today, wk0, nxt, mStart)
