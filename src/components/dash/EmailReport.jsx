import { useEffect, useState } from 'react'
import { Mail, Download } from 'lucide-react'
import { supabase, errMsg } from '../../lib/supabase'
import { Modal, Field, useToast } from '../ui'
import { ceoNumbers, ceoWorkbook } from '../../lib/ceoReport'

const KEY = 'ceo_report'
const toB64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
const enc = t => `=?UTF-8?B?${btoa(unescape(encodeURIComponent(t)))}?=`
const wrap = b64 => b64.replace(/.{1,76}/g, '$&\r\n')
const list = v => String(v || '').split(/[,;\s]+/).filter(Boolean).join(', ')

/** An unsent email (.eml with X-Unsent: 1): Outlook opens it as a new draft, attachment included, ready to send. */
function draftEml({ to, cc, subject, text, filename, xlsx }) {
  const b = 'sk_' + Math.random().toString(36).slice(2)
  const html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#0f1f33">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</div>`
  return [
    'MIME-Version: 1.0', 'X-Unsent: 1', `To: ${list(to)}`, ...(list(cc) ? [`Cc: ${list(cc)}`] : []), `Subject: ${enc(subject)}`,
    `Content-Type: multipart/mixed; boundary="${b}"`, '',
    `--${b}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', wrap(btoa(unescape(encodeURIComponent(html)))),
    `--${b}`, `Content-Type: ${XLSX}; name="${filename}"`, `Content-Disposition: attachment; filename="${filename}"`, 'Content-Transfer-Encoding: base64', '', wrap(toB64(xlsx)),
    `--${b}--`, '',
  ].join('\r\n')
}

/** Admin button: builds the two-sheet CEO Excel and emails it with a short note. Recipients and note are remembered. */
export default function EmailReport({ data, profile }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [f, setF] = useState({ to: '', cc: '', greeting: 'Hi,', closing: `Regards,\n${profile?.full_name || ''}` })
  const [last, setLast] = useState(null)
  useEffect(() => {
    if (!open) return
    supabase.from('app_settings').select('key,value').in('key', [KEY, 'last_ceo_report']).then(({ data: rows }) => {
      const v = Object.fromEntries((rows || []).map(x => [x.key, x.value]))
      if (v[KEY]) setF(x => ({ ...x, ...v[KEY] }))
      setLast(v.last_ceo_report || null)
    })
  }, [open])
  const n = open ? ceoNumbers(data) : null
  const date = n ? new Date(n.today + 'T12:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''
  const filename = `Indofast network report ${n?.today || ''}.xlsx`
  const subject = `Indofast network report · ${date}`
  const text = n ? `${f.greeting}\n\nPlease find attached the network report as of ${date}.\n\n${n.points.map(p => `• ${p}`).join('\n')}\n\nSheet 1 is a one-page summary; sheet 2 covers Strategic Partnerships by IOCL, Railways and other partners (click + for each partner); sheet 3 lists every open site with its stage, owner and committed dates.\n\n${f.closing}` : ''
  const set = patch => setF(x => ({ ...x, ...patch }))

  const outlook = async () => {
    setBusy('send')
    try {
      const xlsx = await ceoWorkbook(n)
      save(new Blob([draftEml({ to: f.to, cc: f.cc, subject, text, filename, xlsx })], { type: 'message/rfc822' }), `Network report draft ${n.today}.eml`)
      const at = new Date().toISOString()
      await supabase.from('app_settings').upsert([{ key: KEY, value: f, updated_at: at }, { key: 'last_ceo_report', value: { at, to: list(f.to).split(', ') }, updated_at: at }])
      toast('Draft downloaded: open it and it appears in Outlook, ready to send'); setOpen(false)
    } catch (e) { toast(errMsg(e), 'error') } finally { setBusy('') }
  }
  const download = async () => { setBusy('dl'); try { save(new Blob([await ceoWorkbook(n)], { type: XLSX }), filename) } catch (e) { toast(errMsg(e), 'error') } finally { setBusy('') } }

  return <>
    <button className="btn-secondary print:hidden" onClick={() => setOpen(true)} title="Email the CEO report"><Mail className="h-4 w-4" />Email report</button>
    {open && (
      <Modal open wide onClose={() => setOpen(false)} title="Email the network report from Outlook"
        footer={<><button className="btn-secondary mr-auto" disabled={!!busy} onClick={download}><Download className="h-4 w-4" />{busy === 'dl' ? 'Preparing…' : 'Download Excel'}</button>
          <button className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary" disabled={!!busy || !f.to.trim()} onClick={outlook}><Mail className="h-4 w-4" />{busy === 'send' ? 'Preparing…' : 'Open in Outlook'}</button></>}>
        <div className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="To" hint="Separate several with commas"><input className="input" value={f.to} onChange={e => set({ to: e.target.value })} placeholder="ceo@indofast.energy" /></Field>
            <Field label="Cc"><input className="input" value={f.cc} onChange={e => set({ cc: e.target.value })} /></Field>
          </div>
          <Field label="Subject"><input className="input bg-slate-50" value={subject} readOnly /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Greeting"><input className="input" value={f.greeting} onChange={e => set({ greeting: e.target.value })} /></Field>
            <Field label="Sign-off"><textarea className="input" rows={2} value={f.closing} onChange={e => set({ closing: e.target.value })} /></Field>
          </div>
          <div><p className="label">Email preview</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-[13px] text-slate-700">{text}</pre></div>
          <p className="text-xs text-slate-500">Attachment: <b>{filename}</b>: Summary, Strategic Partnerships and Sites. The highlights are worked out fresh each time. <b>Open in Outlook</b> downloads a draft email; open it from your downloads and Outlook shows it ready to send, attachment included.{last && <> Last prepared {new Date(last.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} to {last.to?.join(', ')}.</>}</p>
        </div>
      </Modal>
    )}
  </>
}
