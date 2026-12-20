import { AlertTriangle, ArrowRight, CalendarClock, ClipboardList, Thermometer } from 'lucide-react'

function ShelfIllustration() {
  return <svg viewBox="0 0 210 112" aria-hidden="true" className="manager-art" fill="none">
    <ellipse cx="110" cy="101" rx="92" ry="7" fill="#55764b" opacity=".13" />
    <path d="M25 79h163l-8 20H34z" fill="#bd9563" stroke="#906a41" strokeWidth="1.5" />
    <path d="M30 86h153M43 80l5 18m118-18-5 18" stroke="#956e45" strokeWidth="1.5" />
    <path d="M41 77c-10-13 1-27 13-26 8-6 19 1 20 12 2 9-6 17-15 17z" fill="#e6a05c" stroke="#bd7740" strokeWidth="1.5" />
    <path d="M56 52c-1-8 5-12 11-12-1 7-5 10-11 12z" fill="#71905b" />
    <path d="M74 77c-10-14-1-29 13-28 11-4 23 8 18 20-3 8-10 13-18 12z" fill="#9dbb75" stroke="#688b4e" strokeWidth="1.5" />
    <path d="M88 51c-1-8 3-12 10-15-1 8-4 12-10 15z" fill="#64864e" />
    <path d="M109 77c-9-9-5-20 3-24-4-12 4-19 12-17-1-10 10-16 17-11 2-10 13-12 19-5 8-7 19-1 19 8 12 1 17 10 13 20 8 7 5 20-4 28z" fill="#86a96b" stroke="#5c8050" strokeWidth="1.5" />
    <path d="M142 79c-1-18-7-31-16-42m18 39c5-21 14-37 25-49m-25 48c13-14 25-22 41-26" stroke="#577a48" strokeWidth="2" strokeLinecap="round" />
    <path d="M22 79h169v6H22z" fill="#d5b27e" stroke="#a47d50" strokeWidth="1.5" />
    <path d="M18 42c4-9 9-15 17-19m-7 22c3-6 7-10 12-13" stroke="#82a174" strokeWidth="2" strokeLinecap="round" opacity=".65" />
  </svg>
}

export default function ManagerBrief({ counts, onReview, onReceive, onSale }) {
  const actions = [
    { key: 'EXPIRED', title: 'Review expired stock', detail: 'Remove expired units from sale and log disposal.', icon: CalendarClock, tone: 'red' },
    { key: 'NEEDS_ATTENTION', title: 'Review markdowns', detail: 'Check batches unlikely to sell through in time.', icon: AlertTriangle, tone: 'amber' },
    { key: 'TEMP_ALERT', title: 'Check storage temperature', detail: 'Inspect batches above their target temperature.', icon: Thermometer, tone: 'blue' },
    { key: 'UNASSESSED', title: 'Complete sales data', detail: 'Record sales to improve demand estimates.', icon: ClipboardList, tone: 'green' },
  ]
  const tones = { red: 'bg-red-500/10 text-red-700 dark:text-red-300', amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300', blue: 'bg-sky-500/10 text-sky-700 dark:text-sky-300', green: 'bg-forest/10 text-forest dark:text-accent' }
  return <section className="panel manager-brief flex flex-1 flex-col overflow-hidden">
    <div className="manager-banner relative overflow-hidden px-5 py-5 sm:px-6">
      <ShelfIllustration />
      <div className="relative z-10 max-w-[68%]">
        <p className="text-[9px] font-bold uppercase tracking-[.16em] text-forest dark:text-accent">Manager workspace</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-main">Shift action board</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">Prioritize the next steps for this hub using current inventory signals.</p>
      </div>
    </div>
    <div className="grid flex-1 gap-2.5 p-4 sm:grid-cols-2 sm:p-5">
      {actions.map(({ key, title, detail, icon: Icon, tone }) => <button key={key} type="button" onClick={() => onReview(key)} className="group flex items-start gap-2.5 rounded-xl border border-line bg-subtle/40 p-3 text-left transition hover:border-forest/35 hover:bg-subtle">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tones[tone]}`}><Icon size={15} /></span>
        <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-1 text-[11px] font-semibold text-main">{title}<ArrowRight size={13} className="shrink-0 text-muted transition group-hover:translate-x-0.5" /></span>
          <span className="mt-1 block text-[10px] leading-relaxed text-muted">{detail}</span>
          <span className="mt-2 inline-block rounded-full bg-panel px-2 py-0.5 text-[9px] font-semibold text-main">{counts[key] || 0} batches</span>
        </span>
      </button>)}
    </div>
    <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
      <button type="button" onClick={onReceive} className="text-[11px] font-semibold text-forest hover:underline dark:text-accent">Receive shipment</button>
      <span className="text-muted">·</span>
      <button type="button" onClick={onSale} className="text-[11px] font-semibold text-forest hover:underline dark:text-accent">Record sale</button>
      <span className="text-muted">·</span>
      <a href="#history" className="text-[11px] font-semibold text-forest hover:underline dark:text-accent">Shift history</a>
    </div>
  </section>
}
