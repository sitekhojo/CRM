import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { fetchBoard, fetchSteps, withJourney } from '../lib/deployment'
import { fmtDate } from '../lib/format'

/** Deployment progress on the site page, for sites at Handover Done or Energized. */
export default function JourneyCard({ siteId }) {
  const [x, setX] = useState(null)
  useEffect(() => { let on = true; Promise.all([fetchSteps(), fetchBoard(siteId)]).then(([s, b]) => on && setX(b[0] ? withJourney(b[0], s) : null)).catch(() => {}); return () => { on = false } }, [siteId])
  if (!x) return null
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Deployment · {x.sinceHo ?? '—'} days {x.energized ? 'from handover to energized' : 'since handover'}</h3><Link to="/app/deployment" className="text-xs font-semibold text-brand-700 hover:underline">Open Deployment</Link></div>
      <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {x.journey.map(j => <li key={j.key} className="flex items-center justify-between gap-3 border-b border-slate-50 py-1"><span className={j.state === 'done' ? 'inline-flex items-center gap-1 font-semibold text-emerald-700' : j.state === 'next' ? 'font-semibold text-slate-900' : 'text-slate-400'}>{j.state === 'done' && <Check className="h-3.5 w-3.5" />}{j.name}</span>
          <span className="text-xs text-slate-500">{j.state === 'done' ? `${fmtDate(j.on)}${j.took !== null ? ` · ${j.took} days` : ''}` : j.state === 'next' ? `waiting ${x.inStep ?? 0} days` : j.state === 'none' ? 'not recorded' : ''}</span></li>)}
      </ol>
    </div>
  )
}
