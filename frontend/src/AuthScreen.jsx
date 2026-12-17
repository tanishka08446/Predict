import { useState } from 'react'
import { Activity, ArrowRight, Boxes, CheckCircle2, Eye, EyeOff, Leaf, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Sparkles, Thermometer } from 'lucide-react'

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'login' ? { email, password } : { full_name: fullName, email, password, invite_code: inviteCode }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not sign in. Try again.')
      if (result.access_token) localStorage.setItem('freshstock-access-token', result.access_token)
      onAuthenticated(result.user)
    } catch (cause) {
      setError(cause.message || 'The service is unavailable. Check the connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const changeMode = (nextMode) => {
    setMode(nextMode)
    setError('')
  }

  return <main className="grid min-h-screen bg-canvas text-main lg:grid-cols-[minmax(0,1.05fr)_minmax(430px,.95fr)]">
    <section className="relative hidden min-h-screen overflow-hidden bg-slate-950 px-12 py-10 text-white lg:flex lg:flex-col xl:px-20">
      <div className="pointer-events-none absolute -left-24 top-1/4 h-96 w-96 rounded-full bg-emerald-500/20 blur-[110px]" />
      <div className="pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-teal-500/10 blur-[110px]" />
      <div className="relative flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-700 shadow-lg shadow-emerald-900/40"><Leaf size={21} /></span><span><strong className="block text-[17px] tracking-tight">Freshstock <span className="text-emerald-300">AI</span></strong><small className="text-[9px] font-semibold uppercase tracking-[.2em] text-slate-400">Inventory intelligence</small></span></div>
      <div className="relative my-auto max-w-xl py-14"><p className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.14em] text-emerald-200"><Sparkles size={13} />Smarter stock, less waste</p><h1 className="max-w-lg text-5xl font-semibold leading-[1.08] tracking-[-.055em] xl:text-6xl">Know what to sell before it expires.</h1><p className="mt-6 max-w-lg text-sm leading-7 text-slate-300">Track every batch, predict sell-through, and keep cold storage in range with one clear view of your store.</p>
        <div className="mt-12 grid grid-cols-2 gap-3"><div className="rounded-2xl border border-white/10 bg-white/[.055] p-4 backdrop-blur"><span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300"><Boxes size={17} /></span><p className="mt-4 text-xs font-semibold">FEFO inventory</p><p className="mt-1 text-[10px] text-slate-400">Prioritize stock by AI expiry</p></div><div className="rounded-2xl border border-white/10 bg-white/[.055] p-4 backdrop-blur"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-400/10 text-sky-300"><Thermometer size={17} /></span><p className="mt-4 text-xs font-semibold">Live cold chain</p><p className="mt-1 text-[10px] text-slate-400">Recalculate risk as temps change</p></div></div>
      </div>
      <div className="relative flex items-center gap-2 text-[10px] text-slate-400"><ShieldCheck size={14} className="text-emerald-300" />Protected team access · signed expiring credentials</div>
    </section>

    <section className="flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:px-12 xl:px-20">
      <div className="flex items-center gap-2.5 lg:hidden"><span className="grid h-9 w-9 place-items-center rounded-xl bg-forest text-white"><Leaf size={17} /></span><strong className="text-sm">Freshstock <span className="text-forest dark:text-emerald-300">AI</span></strong></div>
      <div className="mx-auto my-auto w-full max-w-[430px] py-10">
        <div className="mb-8"><div className="mb-5 hidden h-11 w-11 place-items-center rounded-2xl bg-forest/10 text-forest dark:text-emerald-300 lg:grid"><Activity size={20} /></div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-forest dark:text-emerald-300">Store #04 — Main Hub</p><h2 className="mt-2 text-[27px] font-semibold tracking-[-.045em] text-main">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2><p className="mt-2 text-xs leading-relaxed text-muted">{mode === 'login' ? 'Sign in to see live inventory and expiry forecasts.' : 'Join your store workspace to manage inventory together.'}</p></div>

        <div className="mb-6 grid grid-cols-2 rounded-xl border border-line bg-subtle p-1"><button type="button" onClick={() => changeMode('login')} className={`rounded-lg py-2.5 text-xs font-semibold transition ${mode === 'login' ? 'bg-panel text-main shadow-sm' : 'text-muted hover:text-main'}`}>Sign in</button><button type="button" onClick={() => changeMode('register')} className={`rounded-lg py-2.5 text-xs font-semibold transition ${mode === 'register' ? 'bg-panel text-main shadow-sm' : 'text-muted hover:text-main'}`}>Create account</button></div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && <label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Full name</span><input autoComplete="name" required minLength={2} maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your name" className="control h-11 w-full px-3.5 text-xs" /></label>}
          <label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Work email</span><span className="relative block"><Mail size={15} className="absolute left-3.5 top-3.5 text-muted" /><input autoComplete="email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@store.com" className="control h-11 w-full pl-10 pr-3.5 text-xs" /></span></label>
          {mode === 'register' && <><label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Workspace invite code</span><input autoComplete="off" required minLength={4} maxLength={128} value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} placeholder="Ask your store admin for the code" className="control h-11 w-full px-3.5 text-xs" /></label>{window.__FRESHSTOCK_LOCAL_MODE__ && <p className="-mt-2 text-[9px] text-muted">Browser demo: enter any 4 or more characters; your account stays on this device.</p>}</>}
          <label className="block space-y-1.5"><span className="text-[10px] font-semibold text-main">Password</span><span className="relative block"><LockKeyhole size={15} className="absolute left-3.5 top-3.5 text-muted" /><input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} type={showPassword ? 'text' : 'password'} required minLength={mode === 'register' ? 10 : 1} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === 'register' ? 'At least 10 characters' : 'Enter your password'} className="control h-11 w-full pl-10 pr-11 text-xs" /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-2.5 grid h-6 w-6 place-items-center text-muted hover:text-main">{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button></span>{mode === 'register' && <span className="block text-[9px] text-muted">Use 10 or more characters for your password.</span>}</label>
          {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 px-3.5 py-3 text-[11px] leading-relaxed text-red-700 dark:text-red-300">{error}</div>}
          <button type="submit" disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest text-xs font-semibold text-white shadow-lg shadow-forest/15 transition hover:bg-forest-dark disabled:cursor-wait disabled:opacity-70">{busy ? <><LoaderCircle size={15} className="animate-spin" />{mode === 'login' ? 'Signing in…' : 'Creating account…'}</> : <>{mode === 'login' ? 'Sign in to workspace' : 'Create account'}<ArrowRight size={15} /></>}</button>
        </form>
        <div className="mt-6 flex items-start gap-2 rounded-xl border border-line bg-subtle/70 p-3.5 text-[10px] leading-relaxed text-muted"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-300" /><p>When connected to the shared store server, signed-in teammates see the same inventory from their devices.</p></div>
      </div>
      <p className="text-center text-[9px] text-muted">Freshstock AI · Inventory &amp; Expiry Intelligence</p>
    </section>
  </main>
}
