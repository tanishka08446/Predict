export default function ExpiryExposure({ buckets, selected, hasStock }) {
  const max = Math.max(1, ...buckets.map((bucket) => bucket.units))
  const expired = buckets[0].units
  const visible = selected ? buckets.filter((bucket) => bucket.units > 0) : buckets
  return <div className="rounded-xl border border-line bg-subtle/40 p-4">
    <p className="text-xs font-semibold text-main">Stock by expiry window</p>
    <p className="mt-1 text-[11px] leading-relaxed text-muted">
      {!hasStock ? 'Receive stock to see expiry exposure.' : expired && selected
        ? 'This batch has passed its effective expiry. Review the units for disposal in inventory.'
        : 'A sales forecast is unavailable for this selection. These are recorded stock quantities by effective expiry.'}
    </p>
    {hasStock && <div className="mt-4 space-y-3">
      {visible.map((bucket) => <div key={bucket.name}>
        <div className="mb-1 flex justify-between gap-2 text-[11px]"><span className="text-muted">{bucket.name}</span><strong className="tabular-nums text-main">{new Intl.NumberFormat('en-IN').format(bucket.units)} units</strong></div>
        <div className="h-2 overflow-hidden rounded-full bg-panel"><div className={`h-full rounded-full ${bucket.name === 'Expired' ? 'bg-red-500' : bucket.name === 'Today' || bucket.name === '1–3 days' ? 'bg-amber-500' : 'bg-forest'}`} style={{ width: `${bucket.units / max * 100}%` }} /></div>
      </div>)}
    </div>}
    {expired > 0 && <a href="#inventory" className="mt-4 inline-flex rounded-lg bg-forest px-3 py-2 text-[11px] font-semibold text-white hover:bg-forest-dark">Review inventory</a>}
  </div>
}
