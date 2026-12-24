import { ArrowRight, Braces, BrainCircuit, Database, ExternalLink, GitBranch, Layers3, ScanLine, ShieldCheck, Thermometer } from 'lucide-react'

const stack = [
  ['React + Vite', 'Staff and shopper screens'],
  ['Django REST Framework', 'Authenticated JSON API'],
  ['Django ORM', 'Store-scoped database models'],
  ['SQLite / PostgreSQL / MySQL', 'Local or hosted persistence'],
]

export default function ProjectCore({ backendLive, telemetry, adminUrl }) {
  const vision = telemetry?.vision_model || (backendLive ? 'OpenAI / Gemini Vision with OCR fallback' : 'Browser OCR and image label parsing')
  const forecastEngine = backendLive ? 'Django · scikit-learn' : 'Browser demo · local forecast'
  return <section id="project-core" className="project-core panel scroll-mt-24 overflow-hidden">
    <header className="border-b border-line bg-gradient-to-r from-[#f4efe2] via-[#eef3e6] to-[#f4eaf2] px-5 py-5 dark:from-[#37302c] dark:via-[#29392c] dark:to-[#382c39] sm:px-6">
      <p className="text-[9px] font-bold uppercase tracking-[.18em] text-forest dark:text-accent">Core project architecture</p>
      <h2 className="mt-1 text-xl font-semibold tracking-tight text-main sm:text-2xl">Django runs the store. AI supports inventory decisions.</h2>
      <p className="mt-2 max-w-3xl text-xs leading-relaxed text-muted">Freshstock combines a Python backend and a React interface. The same backend powers store data, access rules, forecasting, and the admin workspace.</p>
    </header>
    <div className="grid gap-4 p-4 sm:p-5 xl:grid-cols-2">
      <article className="rounded-2xl border border-line bg-subtle/45 p-4 sm:p-5">
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><Layers3 size={19}/></span><div><h3 className="text-base font-semibold text-main">Django + REST Framework</h3><p className="mt-1 text-[11px] leading-relaxed text-muted">Django owns the business data and permissions. DRF exposes the same inventory and pickup actions as readable JSON endpoints.</p></div></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">{stack.map(([name, detail]) => <div key={name} className="rounded-xl border border-line bg-panel p-3"><p className="text-[11px] font-semibold text-main">{name}</p><p className="mt-1 text-[10px] text-muted">{detail}</p></div>)}</div>
        <div className="mt-4 rounded-xl border border-line bg-panel p-3">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-main"><Database size={14} className="text-forest dark:text-accent"/> Request path</div>
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted"><span className="rounded bg-subtle px-2 py-1">React screen</span><ArrowRight size={12}/><span className="rounded bg-subtle px-2 py-1">DRF URL + view</span><ArrowRight size={12}/><span className="rounded bg-subtle px-2 py-1">Django ORM</span><ArrowRight size={12}/><span className="rounded bg-subtle px-2 py-1">Store database</span></p>
        </div>
        {backendLive ? <a href={adminUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-forest-dark">Open Django Admin <ExternalLink size={14}/></a>
          : <p className="mt-4 rounded-xl bg-amber-500/10 p-3 text-[10px] leading-relaxed text-amber-800 dark:text-amber-200">You’re viewing browser demo mode. Django Admin appears when the local or hosted Django API is running and connected.</p>}
      </article>

      <article className="rounded-2xl border border-line bg-subtle/45 p-4 sm:p-5">
        <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-700 dark:text-violet-300"><BrainCircuit size={19}/></span><div><h3 className="text-base font-semibold text-main">AI & machine learning</h3><p className="mt-1 text-[11px] leading-relaxed text-muted">Each method has a specific job. Predictions are estimates and can improve as the store records sales.</p></div></div>
        <div className="mt-4 space-y-2.5">
          <div className="flex gap-3 rounded-xl border border-line bg-panel p-3"><span className="mt-0.5 text-violet-600 dark:text-violet-300"><Braces size={15}/></span><div><p className="text-[11px] font-semibold text-main">Demand forecast · {forecastEngine}</p><p className="mt-1 text-[10px] leading-relaxed text-muted">{backendLive ? 'Gradient Boosting uses dated sales, weekday, trend, and a seven-day average when enough varied history exists. Short histories use a moving-average fallback.' : 'This Pages demo estimates demand in the browser using recent sales and weekday patterns. Connect the Django API to run scikit-learn Gradient Boosting.'}</p></div></div>
          <div className="flex gap-3 rounded-xl border border-line bg-panel p-3"><span className="mt-0.5 text-amber-600 dark:text-amber-300"><Thermometer size={15}/></span><div><p className="text-[11px] font-semibold text-main">Effective expiry · thermal Q10</p><p className="mt-1 text-[10px] leading-relaxed text-muted">A temperature-adjusted shelf-life estimate pulls the effective date forward when a batch is warmer than its target. It never extends the printed date.</p></div></div>
          <div className="flex gap-3 rounded-xl border border-line bg-panel p-3"><span className="mt-0.5 text-sky-600 dark:text-sky-300"><ScanLine size={15}/></span><div><p className="text-[11px] font-semibold text-main">Label vision · {vision}</p><p className="mt-1 text-[10px] leading-relaxed text-muted">Reads product, SKU, quantity, and printed expiry from a label. Cloud vision is optional. Local OCR is the fallback.</p></div></div>
          <p className="flex gap-2 rounded-xl bg-amber-500/10 p-3 text-[10px] leading-relaxed text-muted"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300"/>These are decision-support estimates. The current temperature is a recorded reading, not continuous sensor history. The expiry model needs real spoilage observations for product-specific calibration.</p>
        </div>
      </article>
    </div>
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-[10px] text-muted sm:px-6"><span className="inline-flex items-center gap-2"><GitBranch size={13} className="text-forest dark:text-accent"/>Project source: Python / Django backend + React / Vite frontend</span><span>Django Admin route: /admin/</span></footer>
  </section>
}
