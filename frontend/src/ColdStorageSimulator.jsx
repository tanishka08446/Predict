import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Thermometer } from 'lucide-react'

export default function ColdStorageSimulator({ onUpdated }) {
  const [zone, setZone] = useState('ALL')
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const [active, setActive] = useState(false)
  const timer = useRef(null)
  const queue = useRef(Promise.resolve())
  useEffect(() => () => clearTimeout(timer.current), [])
  const send = (path, body) => {
    queue.current = queue.current.catch(() => {}).then(async () => {
      const response = await fetch('/api/' + path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Simulation failed.')
      onUpdated(data); setError('')
    }).catch((cause) => setError(cause.message))
  }
  const schedule = (nextZone, value) => {
    setZone(nextZone); setOffset(value); setActive(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => send('simulate-temp', { zone: nextZone, temp_offset: value }), 300)
  }
  const reset = () => {
    clearTimeout(timer.current); setOffset(0); setZone('ALL'); setActive(false)
    send('reset-simulation', {})
  }
  return <details className="panel mt-4 p-4 sm:p-5">
    <summary className="flex cursor-pointer list-none items-center gap-3 text-sm font-semibold"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300"><Thermometer size={18}/></span><span>Cold-Storage IoT Simulator <span className="ml-2 text-[10px] font-normal text-muted">Staff tools</span></span></summary>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="text-xs font-semibold">Storage zone<select value={zone} onChange={(e) => schedule(e.target.value, offset)} className="control mt-2 h-10 w-full px-3"><option value="ALL">All storage</option><option value="DAIRY">Dairy</option><option value="PRODUCE">Produce</option><option value="MEAT">Meat</option><option value="PHARMA">Pharma</option></select></label>
      <label className="text-xs font-semibold">Temperature offset · {offset.toFixed(1)}°C<input type="range" min="-2" max="10" step=".1" value={offset} onChange={(e) => schedule(zone, Number(e.target.value))} className="mt-3 w-full accent-rose-600"/></label>
    </div>
    <div className="mt-4 flex flex-wrap gap-2">{[[0,'Optimal'],[3.5,'Door left open'],[7,'Compressor failure']].map(([value,label]) => <button key={label} onClick={() => schedule(zone,value)} className="control px-3 py-2 text-xs">{label} · {value}°C</button>)}<button onClick={reset} className="control inline-flex items-center gap-1 px-3 py-2 text-xs"><RotateCcw size={13}/>Reset all</button></div>
    <p className="mt-2 text-[10px] text-muted">Offsets apply to recorded temperatures and recalculate expiry predictions. Reset restores the original readings.</p>
    {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
  </details>
}
