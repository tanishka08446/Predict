import { useState } from 'react'

export default function StoreSettings({ user, onUserChanged }) {
  const [details, setDetails] = useState(user.store || { name: '', store_type: 'general', currency: 'INR', logo_url: '', address: '', opening_hours: '', pickup_instructions: '', contact_phone: '' })
  const [slug, setSlug] = useState('')
  const [code, setCode] = useState('')
  const [newName, setNewName] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const field = (key) => (e) => setDetails({ ...details, [key]: e.target.value })
  const refresh = async () => {
    const response = await fetch('/api/auth/me', { credentials: 'include' })
    if (response.ok) onUserChanged((await response.json()).user)
  }
  const request = async (path, body, method = 'POST') => {
    setBusy(true); setNotice('')
    try {
      const response = await fetch('/api/' + path, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not update store details.')
      if (path === 'store/invite') setNotice('Invitation for ' + data.store_slug + ': ' + data.invite_code)
      else if (path === 'store/settings') { setDetails(data); await refresh(); setNotice('Store details saved.') }
      else { onUserChanged(data.user); setNotice('Store selected.') }
    } catch (cause) { setNotice(cause.message) } finally { setBusy(false) }
  }
  return <div className="mt-5 space-y-4 rounded-xl border border-[#C6A77D] bg-[#F4F3EF] p-4 text-[#2C2E2B]">
    <form onSubmit={(e) => { e.preventDefault(); request('store/settings', details, 'PATCH') }} className="space-y-3">
      <h3 className="text-sm font-semibold">Company details</h3>
      <label className="block text-xs font-semibold">Store name<input required maxLength={120} value={details.name} onChange={field('name')} className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-3"/></label>
      <div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold">Type<select value={details.store_type} onChange={field('store_type')} className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-2">{['general','grocery','pharmacy','bakery'].map((v) => <option key={v}>{v}</option>)}</select></label>
      <label className="text-xs font-semibold">Currency<select value={details.currency} onChange={field('currency')} className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-2">{['INR','USD','EUR','GBP','JPY','AED'].map((v) => <option key={v}>{v}</option>)}</select></label></div>
      <label className="block text-xs font-semibold">Logo URL (optional)<input type="url" value={details.logo_url || ''} onChange={field('logo_url')} className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-3"/></label>
      <label className="block text-xs font-semibold">Store address<input maxLength={255} value={details.address || ''} onChange={field('address')} placeholder="Street, area, city" className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-3"/></label>
      <label className="block text-xs font-semibold">Opening hours<input maxLength={255} value={details.opening_hours || ''} onChange={field('opening_hours')} placeholder="Mon–Sat · 9:00 AM–8:00 PM" className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-3"/></label>
      <label className="block text-xs font-semibold">Contact / WhatsApp<input type="tel" maxLength={32} value={details.contact_phone || ''} onChange={field('contact_phone')} placeholder="+91…" className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-3"/></label>
      <label className="block text-xs font-semibold">Pickup instructions<textarea rows={3} value={details.pickup_instructions || ''} onChange={field('pickup_instructions')} placeholder="Where customers should go and what to bring" className="mt-1 w-full rounded-lg border border-[#C6A77D] bg-white px-3 py-2"/></label>
      <button disabled={busy} className="rounded-lg bg-[#3F6A3B] px-4 py-2 text-xs font-semibold text-white">Save details</button>
    </form>
    <div className="border-t border-[#C6A77D] pt-3"><label className="block text-xs font-semibold">Active store<select value={user.store?.slug || ''} onChange={(e) => request('store/select', { slug: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-[#C6A77D] bg-white px-2">{(user.stores || []).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
      <button disabled={busy} onClick={() => request('store/invite', {})} className="mt-3 rounded-lg border border-[#C6A77D] px-3 py-2 text-xs font-semibold">Generate staff invitation</button></div>
    <form onSubmit={(e) => { e.preventDefault(); request('store/join', { slug, invite_code: code }) }} className="space-y-2 border-t border-[#C6A77D] pt-3">
      <p className="text-xs font-semibold">Join another store</p><input required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Store slug" className="h-9 w-full rounded-lg border border-[#C6A77D] bg-white px-3 text-xs"/>
      <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invitation code" className="h-9 w-full rounded-lg border border-[#C6A77D] bg-white px-3 text-xs"/>
      <button disabled={busy} className="rounded-lg border border-[#C6A77D] px-3 py-2 text-xs font-semibold">Join store</button>
    </form>
    <details className="border-t border-[#C6A77D] pt-3"><summary className="cursor-pointer text-xs font-semibold">Create another store</summary>
      <form onSubmit={(e) => { e.preventDefault(); request('store/create', { name: newName, store_type: 'general', currency: details.currency }) }} className="mt-2 space-y-2">
        <input required placeholder="New store name" value={newName} onChange={(e) => setNewName(e.target.value)} className="h-9 w-full rounded-lg border border-[#C6A77D] bg-white px-3 text-xs"/>
        <button disabled={busy} className="rounded-lg bg-[#3F6A3B] px-3 py-2 text-xs font-semibold text-white">Create store</button>
      </form>
    </details>
    {notice && <p role="status" className="break-all text-xs">{notice}</p>}
  </div>
}
