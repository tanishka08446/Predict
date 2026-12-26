import { useEffect, useState } from 'react'
import { AlertTriangle, Bell, Check, Clock3, Download, ExternalLink, LoaderCircle, Mail, MessageCircle, PackageCheck, Printer, RefreshCw, ShieldAlert, X } from 'lucide-react'
import { useCurrency } from './context/CurrencyContext.jsx'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
const displayDate = (value) => value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : '—'
function tagDocument(tags, formatCurrency) {
  const cards = tags.map((tag) => `<article class="tag"><div class="brand">FRESHSTOCK <span>FLASH SALE</span></div><h2>${escapeHtml(tag.product_name)}</h2><p class="sku">${escapeHtml(tag.sku)} · Batch #${escapeHtml(tag.batch_id)}</p><div class="discount">${escapeHtml(tag.discount_percent)}% OFF</div><div class="prices"><s>${escapeHtml(formatCurrency(tag.original_price))}</s><strong>${escapeHtml(formatCurrency(tag.sale_price))}</strong></div><p class="expiry">Use by ${escapeHtml(displayDate(tag.predicted_expiry))} · ${escapeHtml(tag.quantity)} units in stock</p><p class="message">${escapeHtml(tag.tag_text)}</p></article>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Freshstock flash-sale tags</title><style>
    *{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#183326;margin:24px;background:#f2f6f3}.sheet{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;max-width:900px;margin:auto}.tag{background:white;border:2px dashed #58a678;border-radius:14px;padding:18px;break-inside:avoid}.brand{font-size:10px;font-weight:800;letter-spacing:2px;color:#34784f}.brand span{float:right;color:#bd6a0b}.tag h2{margin:18px 0 4px;font-size:20px}.sku,.expiry,.message{color:#64746a;font-size:11px}.discount{margin-top:14px;color:#b83228;font-weight:900;font-size:32px}.prices{display:flex;align-items:center;gap:10px;margin-top:4px}.prices s{color:#87938b}.prices strong{font-size:19px}.expiry{margin-top:14px}.message{border-top:1px solid #e3ebe5;padding-top:10px}.empty{grid-column:1/-1;text-align:center;padding:50px;color:#64746a}@media print{body{margin:0;background:white}.sheet{max-width:none;gap:10mm;padding:10mm}.tag{min-height:75mm}}</style></head><body><main class="sheet">${cards || '<p class="empty">No discount tags were generated.</p>'}</main></body></html>`
}

function downloadTags(tags, formatCurrency) {
  const url = URL.createObjectURL(new Blob([tagDocument(tags, formatCurrency)], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'freshstock-flash-sale-tags.html'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printTags(tags, formatCurrency) {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return false
  printWindow.document.open()
  printWindow.document.write(tagDocument(tags, formatCurrency))
  printWindow.document.close()
  window.setTimeout(() => { printWindow.focus(); printWindow.print() }, 300)
  return true
}

export default function AlertCenter({ onClose, staffEmail }) {
  const { formatCurrency } = useCurrency()
  const [alerts, setAlerts] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [emailDelivery, setEmailDelivery] = useState(null)

  const trigger = async (sendEmail = false) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/trigger-alerts', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ send_email: sendEmail }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not generate alerts.')
      setAlerts(data)
      if (sendEmail) setEmailDelivery(data.email_delivery || { sent: false, reason: 'browser_demo' })
    } catch (cause) {
      setError(cause.message || 'Could not generate alerts. Check that the inventory API is running.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { trigger() }, [])

  const gmailDraftUrl = (() => {
    if (!alerts || !staffEmail) return ''
    const lines = ['Freshstock inventory action required', '', 'NEAR-EXPIRY STOCK']
    const batches = alerts.near_expiry_batches || []
    const reorders = alerts.reorder_alerts || []
    lines.push(...(batches.length ? batches.slice(0, 20).map((item) =>
      `${item.status} — ${item.product_name} (SKU ${item.sku}), batch #${item.batch_id}: ${item.quantity} units; predicted expiry ${item.predicted_expiry}.`
    ) : ['No at-risk or critical batches found.']))
    if (batches.length > 20) lines.push(`Plus ${batches.length - 20} more batches. Review the dashboard.`)
    lines.push('', 'LOW-STOCK REORDER REVIEW')
    lines.push(...(reorders.length ? reorders.slice(0, 10).map((item) =>
      `${item.product_name} (SKU ${item.sku}): ${item.on_hand_units} on hand; suggested order ${item.recommended_reorder_units} units.`
    ) : ['No products are below their reorder point.']))
    if (reorders.length > 10) lines.push(`Plus ${reorders.length - 10} more reorder items.`)
    lines.push('', 'Action required: review the inventory dashboard.')
    const params = new URLSearchParams({ view: 'cm', fs: '1', to: staffEmail, su: 'Freshstock inventory action required', body: lines.join('\n') })
    return `https://mail.google.com/mail/?${params}`
  })()

  const handlePrint = () => {
    if (!alerts?.discount_tags?.length) return
    if (!printTags(alerts.discount_tags, formatCurrency)) setNotice('Allow pop-ups for this local dashboard to print tags.')
  }

  return <div className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <aside role="dialog" aria-modal="true" aria-labelledby="alert-center-title" className="absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col border-l border-line bg-canvas shadow-2xl">
      <header className="flex items-center justify-between border-b border-line bg-panel px-5 py-4 sm:px-6"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300"><Bell size={18} /></span><div><h2 id="alert-center-title" className="text-sm font-semibold text-main">Alert Center</h2><p className="mt-0.5 text-[10px] text-muted">Flash-sale actions and reorder alerts</p></div></div><div className="flex items-center gap-2"><button type="button" aria-label="Refresh alerts" onClick={() => trigger()} disabled={busy} className="icon-button"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} /></button><button type="button" aria-label="Close Alert Center" onClick={onClose} className="icon-button"><X size={16} /></button></div></header>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/15 bg-sky-500/5 px-3.5 py-3 text-[10px] leading-relaxed text-muted"><ShieldAlert size={15} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-300" /><p>WhatsApp and supplier messages are previews. Staff email sends through Django when an email provider is configured. Customer pickup confirmations are emailed automatically from the connected Django backend.</p></div>
        {busy && <div role="status" className="flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-5 text-xs text-muted"><LoaderCircle size={15} className="animate-spin text-forest" />Scanning batches and preparing alert actions…</div>}
        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-700 dark:text-red-300"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button className="ml-auto font-semibold underline" onClick={() => trigger()}>Retry</button></div>}
        {alerts && <>
          <section className="grid grid-cols-3 gap-2"><div className="panel p-3"><p className="text-[9px] font-medium text-muted">At risk</p><p className="mt-1 text-xl font-semibold text-main">{alerts.summary.at_risk_batches}</p><p className="text-[9px] text-muted">batches</p></div><div className="panel p-3"><p className="text-[9px] font-medium text-muted">Sale tags</p><p className="mt-1 text-xl font-semibold text-main">{alerts.summary.discount_tags}</p><p className="text-[9px] text-muted">ready to print</p></div><div className="panel p-3"><p className="text-[9px] font-medium text-muted">Reorders</p><p className="mt-1 text-xl font-semibold text-main">{alerts.summary.supplier_reorders}</p><p className="text-[9px] text-muted">supplier alerts</p></div></section>

          <section className="panel overflow-hidden"><div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3"><div><h3 className="text-xs font-semibold text-main">Flash-sale discount tags</h3><p className="mt-0.5 text-[9px] text-muted">Print or download ready-to-use shelf tags</p></div><div className="flex gap-1.5"><button onClick={handlePrint} disabled={!alerts.discount_tags.length} className="control inline-flex h-8 items-center gap-1.5 px-2.5 text-[9px] font-semibold disabled:opacity-50"><Printer size={12} />Print</button><button onClick={() => downloadTags(alerts.discount_tags, formatCurrency)} disabled={!alerts.discount_tags.length} className="control inline-flex h-8 items-center gap-1.5 px-2.5 text-[9px] font-semibold disabled:opacity-50"><Download size={12} />Download</button></div></div><div className="divide-y divide-line">{alerts.discount_tags.length ? alerts.discount_tags.map((tag) => <div key={tag.tag_id} className="flex items-center gap-3 px-4 py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tag.status === 'CRITICAL' ? 'bg-red-500/10 text-red-600 dark:text-red-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}><PackageCheck size={15} /></span><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold text-main">{tag.product_name}</p><p className="mt-0.5 text-[9px] text-muted">{tag.discount_percent}% off · Batch #{tag.batch_id} · expires {displayDate(tag.predicted_expiry)}</p></div><strong className="text-xs text-forest dark:text-accent">{formatCurrency(tag.sale_price)}</strong></div>) : <p className="px-4 py-5 text-center text-[10px] text-muted">No sale tags needed right now.</p>}</div></section>

          {gmailDraftUrl && <div className="rounded-xl border border-line bg-panel p-3"><a href={gmailDraftUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs font-semibold text-forest dark:text-accent"><Mail size={14}/>Open Gmail draft</a><p className="mt-1 text-[10px] text-muted">Review and send manually from Gmail. Automatic delivery requires the connected Django email service.</p></div>}

          <section><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-semibold text-main">Staff email alert</h3><p className="mt-0.5 text-[9px] text-muted">Serious stock and reorder summary to store staff email addresses</p></div><button type="button" disabled={busy} onClick={() => trigger(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-2 text-[9px] font-semibold text-white disabled:opacity-60"><Mail size={12}/>{busy ? 'Sending…' : 'Send email alert'}</button></div>
            {emailDelivery && <p role="status" className={`mb-2 rounded-lg p-3 text-[10px] ${emailDelivery.sent ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'}`}>{emailDelivery.sent ? `Alert email sent to ${emailDelivery.recipient_count} staff address${emailDelivery.recipient_count === 1 ? '' : 'es'}.` : emailDelivery.reason === 'gmail_not_configured' ? 'Email was not sent: configure an email provider in the Django backend first.' : emailDelivery.reason === 'email_not_configured' ? 'Email was not sent: configure the email sender on the backend.' : emailDelivery.reason === 'email_api_error' ? 'The email provider rejected or could not complete the request. Check the provider dashboard.' : emailDelivery.reason === 'browser_demo' ? 'Email was not sent: browser demo mode has no email server. Connect Django with Gmail SMTP enabled.' : emailDelivery.reason === 'no_recipient' ? 'Email was not sent: no staff email addresses are registered for this store.' : emailDelivery.reason === 'smtp_error' ? 'Email could not be delivered. Check the Gmail SMTP settings and app password on the backend.' : 'No email was sent.'}</p>}
            <div className="space-y-2">{alerts.notifications.map((item) => <details key={item.id} className="panel group"><summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${item.kind === 'near_expiry' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300' : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'}`}>{item.kind === 'near_expiry' ? <Clock3 size={15} /> : <PackageCheck size={15} />}</span><span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-semibold text-main">{item.subject}</span><span className="mt-0.5 block text-[9px] text-muted">{item.recipient_label} · {item.channels.join(' + ')}</span></span><ExternalLink size={13} className="shrink-0 text-muted transition group-open:rotate-45" /></summary><div className="space-y-2 border-t border-line px-3.5 py-3"><div className="flex items-center gap-2 text-[9px] font-semibold text-muted"><MessageCircle size={12} className="text-emerald-600" />WhatsApp preview</div><pre className="whitespace-pre-wrap rounded-lg bg-subtle p-3 font-sans text-[10px] leading-relaxed text-main">{item.whatsapp.text}</pre><div className="flex items-center gap-2 pt-1 text-[9px] font-semibold text-muted"><Mail size={12} className="text-sky-600" />Email preview · {Array.isArray(item.email.to) ? item.email.to.join(', ') || 'no staff addresses yet' : item.email.to}</div><div className="rounded-lg bg-subtle p-3"><p className="text-[10px] font-semibold text-main">{item.email.subject}</p><p className="mt-1 whitespace-pre-wrap text-[10px] leading-relaxed text-muted">{item.email.body}</p></div></div></details>)}</div>
            <div className="space-y-2">{alerts.notifications.map((item) => <details key={item.id} className="panel group"><summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${item.kind === 'near_expiry' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300' : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'}`}>{item.kind === 'near_expiry' ? <Clock3 size={15} /> : <PackageCheck size={15} />}</span><span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-semibold text-main">{item.subject}</span><span className="mt-0.5 block text-[9px] text-muted">{item.recipient_label} · {item.channels.join(' + ')}</span></span><ExternalLink size={13} className="shrink-0 text-muted transition group-open:rotate-45" /></summary><div className="space-y-2 border-t border-line px-3.5 py-3"><div className="flex items-center gap-2 text-[9px] font-semibold text-muted"><MessageCircle size={12} className="text-emerald-600" />WhatsApp preview</div><pre className="whitespace-pre-wrap rounded-lg bg-subtle p-3 font-sans text-[10px] leading-relaxed text-main">{item.whatsapp.text}</pre><div className="flex items-center gap-2 pt-1 text-[9px] font-semibold text-muted"><Mail size={12} className="text-sky-600" />Email preview</div><div className="rounded-lg bg-subtle p-3"><p className="text-[10px] font-semibold text-main">{item.email.subject}</p><p className="mt-1 whitespace-pre-wrap text-[10px] leading-relaxed text-muted">{item.email.body}</p></div></div></details>)}</div>
          </section>

          <section className="panel overflow-hidden"><div className="border-b border-line px-4 py-3"><h3 className="text-xs font-semibold text-main">Low-stock reorder queue</h3><p className="mt-0.5 text-[9px] text-muted">Based on a 14-day average-sales threshold</p></div>{alerts.reorder_alerts.length ? <div className="divide-y divide-line">{alerts.reorder_alerts.map((item) => <div key={item.product_id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-[10px] font-semibold text-main">{item.product_name}</p><p className="mt-0.5 text-[9px] text-muted">{item.sku} · {item.on_hand_units} on hand / {item.reorder_threshold} reorder point</p></div><span className="shrink-0 rounded-lg bg-sky-500/10 px-2.5 py-1.5 text-[9px] font-semibold text-sky-700 dark:text-sky-300">Order {item.recommended_reorder_units}</span></div>)}</div> : <p className="px-4 py-5 text-center text-[10px] text-muted">No products are below their reorder point.</p>}</section>
          <p className="flex items-center justify-center gap-1.5 pb-2 text-[9px] text-muted"><Clock3 size={11} />Generated {new Date(alerts.triggered_at).toLocaleString()}</p>
          {notice && <p role="status" className="rounded-lg bg-amber-500/10 p-2 text-center text-[10px] text-amber-700 dark:text-amber-300">{notice}</p>}
        </>}
      </div>
    </aside>
  </div>
}
