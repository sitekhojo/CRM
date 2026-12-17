import { useState } from 'react'
import { Modal, Field, useToast } from './ui'
import { useAuth } from '../lib/auth'
import { errMsg } from '../lib/supabase'
import { istDay } from '../lib/visits'
import { fmtDate } from '../lib/format'
import { tickStep } from '../lib/deployment'

/** Confirms a tick, because the deployment team can't change it afterwards. Admins may enter the date it really happened. */
export default function JourneyTick({ site, onClose, onDone }) {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const today = istDay()
  const [on, setOn] = useState(today)
  const [busy, setBusy] = useState(false)
  const step = site.waiting
  const save = async () => {
    setBusy(true)
    try { await tickStep(site.id, step.key, on === today ? null : on); toast(`${step.name} done · ${site.name}`); onDone(); onClose() } catch (e) { toast(errMsg(e), 'error'); setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={`Mark ${step.name} as done?`}
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !on} onClick={save}>{busy ? 'Saving…' : 'Mark as done'}</button></>}>
      <div className="space-y-3 text-sm">
        <p><b>{site.name}</b> · {site.city}</p>
        {isAdmin ? <Field label="Date done"><input type="date" className="input w-auto" min={site.lastOn || undefined} max={today} value={on} onChange={e => setOn(e.target.value)} /></Field> : <p>Date recorded: <b>{fmtDate(today)}</b></p>}
        {step.key === 'energized' && <p>This also moves the site to <b>Energized</b> in the pipeline.</p>}
        {!isAdmin && <p className="text-slate-500">You can't change this afterwards. Only an admin can undo it.</p>}
      </div>
    </Modal>
  )
}
