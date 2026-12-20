import { useEffect, useState } from 'react'
import { ArrowRight, Leaf, LockKeyhole, Mail, ShieldCheck, ShoppingBag, Store, Eye, EyeOff } from 'lucide-react'

export default function AuthScreen({ onAuthenticated }) {
  const [role, setRole] = useState('customer')
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ full_name: '', email: '', password: '', invite_code: '', store_name: '', store_type: 'general', currency: 'INR', logo_url: '', store_slug: '' })
  const [stores, setStores] = useState([])
  const [staffSetup, setStaffSetup] = useState('create')
  useEffect(() => { fetch('/api/stores').then((r) => r.ok ? r.json() : []).then(setStores).catch(() => {}) }, [])
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [suggestedRole, setSuggestedRole] = useState('')
  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value })
  const authenticate = async (event, guest = false) => {
    event?.preventDefault()
    setBusy(true); setError(''); setSuggestedRole('')
    try {
      const response = await fetch('/api/auth/' + (guest ? 'guest' : mode), {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, role, store_slug: role === 'staff' && staffSetup === 'create' ? '' : form.store_slug }),
      })
      const result = await response.json()
      if (!response.ok) {
        if (result.suggested_role) setSuggestedRole(result.suggested_role)
        throw new Error(result.detail || 'Could not sign in.')
      }
      if (result.access_token) localStorage.setItem('freshstock-access-token', result.access_token)
      onAuthenticated(result.user)
    } catch (cause) { setError(cause.message || 'Service unavailable.') } finally { setBusy(false) }
  }
  return <main className="grid min-h-screen bg-canvas text-main lg:grid-cols-[1.05fr_.95fr]">
    <section className="market-hero relative hidden min-h-screen flex-col justify-between overflow-hidden p-12 text-white lg:flex xl:p-20">
      <div className="flex items-center gap-3"><span className="brand-mark grid h-12 w-12 place-items-center rounded-2xl"><Leaf size={23}/></span><strong className="text-xl">Freshstock AI</strong></div>
      <div className="max-w-xl py-20"><p className="mb-5 text-xs font-semibold uppercase tracking-[.2em] text-rose-200">Freshstock marketplace</p><h1 className="text-5xl font-semibold leading-[1.08] tracking-tight xl:text-6xl">Fresh choices. Smarter stock.</h1><p className="mt-6 max-w-lg text-base leading-7 text-white/85">Shop grocery and pharmacy essentials or manage inventory with expiry intelligence.</p></div>
      <p className="flex items-center gap-2 text-xs text-white/80"><ShieldCheck size={16}/> Separate staff and shopper portals</p>
    </section>
    <section className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-12 xl:px-20">
      <div className="market-hero mb-6 rounded-2xl p-5 text-white lg:hidden"><div className="relative flex items-center gap-3"><span className="brand-mark grid h-9 w-9 place-items-center rounded-xl"><Leaf size={18}/></span><strong>Freshstock AI</strong></div><p className="relative mt-3 text-xs text-white/85">Fresh choices and smarter inventory.</p></div>
      <div className="mx-auto w-full max-w-[440px]">
        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-forest dark:text-accent">Freshstock portal</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight">{mode === 'login' ? 'Welcome back' : 'Create an account'}</h2>
        <p className="mt-2 text-sm text-muted">Choose your portal to continue.</p>
        <div className="my-6 grid grid-cols-2 gap-3">{['customer', 'staff'].map((item) => <button key={item} type="button" aria-pressed={role === item} onClick={() => { setRole(item); setError('') }} className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left text-xs font-semibold transition ${role === item ? 'border-forest bg-forest/10 text-forest dark:text-accent' : 'border-line text-muted'}`}>{item === 'staff' ? <Store size={21}/> : <ShoppingBag size={21}/>} {item === 'staff' ? 'Staff / Salesman' : 'Customer / Shopper'}</button>)}</div>
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-line bg-subtle p-1">{['login', 'register'].map((item) => <button key={item} type="button" onClick={() => { setMode(item); setError('') }} className={`rounded-lg py-2.5 text-xs font-semibold ${mode === item ? 'bg-panel text-main shadow-sm' : 'text-muted'}`}>{item === 'login' ? 'Sign in' : 'Create account'}</button>)}</div>
        <form onSubmit={authenticate} className="space-y-4">
          {mode === 'register' && <label className="block text-xs font-semibold">Full name<input required value={form.full_name} onChange={change('full_name')} className="control mt-1.5 h-11 w-full px-3"/></label>}
          <label className="block text-xs font-semibold">Email<span className="relative mt-1.5 block"><Mail className="absolute left-3 top-3 text-muted" size={16}/><input type="email" required autoComplete="email" value={form.email} onChange={change('email')} className="control h-11 w-full pl-10 pr-3"/></span></label>
          {mode === 'register' && role === 'staff' && <>
            <div className="grid grid-cols-2 gap-2">{['create','join'].map((v) => <button key={v} type="button" onClick={() => { setStaffSetup(v); setForm({ ...form, store_slug: '' }) }} className={`rounded-xl border p-2.5 text-xs font-semibold ${staffSetup === v ? 'border-forest bg-forest/10 text-forest dark:text-accent' : 'border-line text-muted'}`}>{v === 'create' ? 'Create store' : 'Join store'}</button>)}</div>
            {staffSetup === 'create' && <>
              <label className="block text-xs font-semibold">Company / store name<input required maxLength={120} value={form.store_name} onChange={change('store_name')} className="control mt-1.5 h-11 w-full px-3"/></label>
              <div className="grid grid-cols-2 gap-3"><label className="text-xs font-semibold">Store type<select value={form.store_type} onChange={change('store_type')} className="control mt-1.5 h-11 w-full px-3">{['general','grocery','pharmacy','bakery'].map((t) => <option key={t} value={t}>{t[0].toUpperCase()+t.slice(1)}</option>)}</select></label>
              <label className="text-xs font-semibold">Currency<select value={form.currency} onChange={change('currency')} className="control mt-1.5 h-11 w-full px-3">{['INR','USD','EUR','GBP','JPY','AED'].map((c) => <option key={c}>{c}</option>)}</select></label></div>
              <label className="block text-xs font-semibold">Logo URL (optional)<input type="url" value={form.logo_url} onChange={change('logo_url')} className="control mt-1.5 h-11 w-full px-3"/></label>
            </>}
          </>}
          {mode === 'register' && (role === 'customer' || staffSetup === 'join') && <label className="block text-xs font-semibold">Store<select required={role === 'staff'} value={form.store_slug} onChange={change('store_slug')} className="control mt-1.5 h-11 w-full px-3"><option value="">{role === 'staff' ? 'Choose a store' : 'Main Store (default)'}</option>{stores.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>}
          {mode === 'register' && role === 'staff' && <label className="block text-xs font-semibold">{staffSetup === 'create' ? 'Store creation code' : 'Store invitation code'}<input required value={form.invite_code} onChange={change('invite_code')} className="control mt-1.5 h-11 w-full px-3"/>{window.__FRESHSTOCK_LOCAL_MODE__ && staffSetup === 'create' && <span className="mt-1 block text-muted">Demo code: demo-access</span>}</label>}
          <label className="block text-xs font-semibold">Password<span className="relative mt-1.5 block"><LockKeyhole className="absolute left-3 top-3 text-muted" size={16}/><input required minLength={mode === 'register' ? 10 : 1} type={visible ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={form.password} onChange={change('password')} className="control h-11 w-full pl-10 pr-10"/><button type="button" aria-label="Toggle password visibility" onClick={() => setVisible(!visible)} className="absolute right-3 top-3 text-muted">{visible ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span>{mode === 'register' && <span className="mt-1 block text-muted">At least 10 characters</span>}</label>
          {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">{error}</p>}
          {suggestedRole && <button type="button" onClick={() => { setRole(suggestedRole); setMode('login'); setError(''); setSuggestedRole('') }} className="text-xs font-semibold text-forest underline dark:text-accent">Switch to {suggestedRole === 'staff' ? 'Staff' : 'Customer'} sign in</button>}
          {mode === 'register' && error.includes('already has an account') && <button type="button" onClick={() => { setMode('login'); setError('') }} className="text-xs font-semibold text-forest underline dark:text-accent">Go to sign in</button>}
          <button disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest text-sm font-semibold text-white disabled:opacity-60">{mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={16}/></button>
        </form>
        {window.__FRESHSTOCK_LOCAL_MODE__ && role === 'customer' && <button type="button" disabled={busy} onClick={() => authenticate(null, true)} className="mt-3 h-11 w-full rounded-xl border border-line text-sm font-semibold text-forest dark:text-accent">Continue as Guest Shopper</button>}
      </div>
    </section>
  </main>
}
