// Who the partner is on a Strategic Partnerships (SPP) site, and which group it falls in.
// SPP partner (CPO) of a record: the partner set on the site, else the code in a tracker station name (DEL_IOC_…, HYD_IRS_…)
const CODES = { IOC: 'IOCL', IOCL: 'IOCL', IRS: 'Indian Railway', BMR: 'BMRCL', DMR: 'DMRC', MMMOCL: 'MMMOCL', MMRCL: 'MMRCL', BYP: 'BYPL', BYPL: 'BYPL', BRP: 'BRPL', BRPL: 'BRPL', STQ: 'Statiq', TPS: 'Thunderplus', CJK: 'Charjkaro', GLA: 'Glida', DTL: 'DTL', DTI: 'DTIDC', TPO: 'Tata Power', BESM: 'BESCOM', PPD: 'PPD', ZEN: 'Zenergy', NEX: 'Nexus', MVNG: 'Moeving', EDG: 'EDG', VNEV: 'VNEV', CESL: 'CESL' }
export function partnerOf(r) {
  let a = String(r.deal?.extra?.spp_account || '').trim()
  if (!a) { const code = String(r.name || r.deal?.name || '').split('_')[1]; a = CODES[String(code || '').toUpperCase()] || (/iocl|indian oil/i.test(r.name || '') ? 'IOCL' : 'Not set') }
  if (/^indian railways?$/i.test(a)) a = 'Indian Railway'
  return a
}
export const partnerGroup = p => (/iocl/i.test(p) ? 'IOCL' : /rail/i.test(p) ? 'Railways' : 'Others')

/** SPP type shown on the SPP list: IOCL / Railways / CPO (private charging operators) / Others (metro, bus, discoms and the rest). */
export const SPP_TYPES = {
  IOCL: { label: 'IOCL', cls: 'bg-orange-100 text-orange-800' },
  Railways: { label: 'Railways', cls: 'bg-sky-100 text-sky-800' },
  CPO: { label: 'CPO', cls: 'bg-emerald-100 text-emerald-800' },
  Others: { label: 'Others', cls: 'bg-slate-100 text-slate-600' },
}
const CPO = /statiq|thunder ?plus|charjkaro|glida|earth ?tron|kwiknext|bounce|sustainer|fourmative|go gati|tata power|zenergy|moeving|vnev|chargze|spider ev|green ev|krishna charging|atomz/i

/** A type picked by hand (extra.spp_group) wins; otherwise it is worked out from the partner. Only IOCL sites go through PESO. */
export function sppTypeOf(d) {
  if (d?.site_type !== 'SPP') return null
  const x = d.extra || {}
  if (SPP_TYPES[x.spp_group]) return x.spp_group
  const p = partnerOf({ deal: d, name: d.name }), g = partnerGroup(p)
  if (g !== 'Others') return g
  if (x.original_site_type === 'IOCL' || /^peso/i.test(d.stage_name || '')) return 'IOCL'
  return CPO.test(p === 'Not set' ? d.name || '' : p) ? 'CPO' : 'Others'
}
