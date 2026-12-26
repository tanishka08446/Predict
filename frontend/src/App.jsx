import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import AddStockModal from './AddStockModal.jsx'
import AlertCenter from './AlertCenter.jsx'
import AuthScreen from './AuthScreen.jsx'
import HistoryPage from './HistoryPage.jsx'
import RecordSaleModal from './RecordSaleModal.jsx'
import StockAdjustmentModal from './StockAdjustmentModal.jsx'
import PickupQueue from './PickupQueue.jsx'
import { hubForProduct } from './Storefront.jsx'
import CustomerPortal from './CustomerPortal.jsx'
import ColdStorageSimulator from './ColdStorageSimulator.jsx'
import PhotoEditor from './PhotoEditor.jsx'
import StoreSettings from './StoreSettings.jsx'
import { ProductImage } from './ProductImage.jsx'
import { expiryDistribution, forecastState, makeChartData, portfolioChartData, sellingDays } from './forecastView.js'
import ExpiryExposure from './ExpiryExposure.jsx'
import ManagerBrief from './ManagerBrief.jsx'
import { useCurrency } from './context/CurrencyContext.jsx'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, Boxes, CalendarDays,
  Check, ChevronDown, CircleHelp, Clock3, ExternalLink, FileClock, LayoutDashboard, Leaf, LogOut, Moon, Package, RefreshCw, ShoppingBag, ShoppingCart, X, ClipboardList, ArrowDownUp,
  Search, Settings2, ShieldCheck, Sparkles, Sun, Thermometer, Trash2, TrendingUp, Truck, Zap,
} from 'lucide-react'

const ForecastChart = lazy(() => import('./ForecastChart.jsx'))
const InventoryCsvModal = lazy(() => import('./InventoryCsvModal.jsx'))

const localDateISO = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}
const formatDate = (value) => value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`)) : '—'
const number = (value) => new Intl.NumberFormat('en-US').format(Number(value) || 0)

const EMPTY_DASHBOARD = { batches: [], products: [], kpis: { batch_count: 0, product_count: 0, total_inventory_value: 0, at_risk_stock_value: 0, predicted_waste_reduction_savings: 0 } }

function statusOf(batch) {
  if (batch.disposed || Number(batch.quantity) <= 0) return 'OUT_OF_STOCK'
  const risk = batch.waste_risk || {}
  if (batch.predicted_expiry < localDateISO() || batch.printed_expiry < localDateISO()) return 'EXPIRED'
  if (String(batch.status).toUpperCase() === 'UNASSESSED' || risk.has_demand_data === false) return 'UNASSESSED'
  const wasteShare = (Number(risk.estimated_waste_units) || 0) / Math.max(1, Number(batch.quantity) || 1)
  if (String(batch.status).toUpperCase() === 'CRITICAL' || (risk.is_at_risk && (Number(risk.days_remaining) <= 2 || wasteShare >= 0.55))) return 'CRITICAL'
  if (String(batch.status).toUpperCase() === 'AT_RISK' || risk.is_at_risk) return 'AT_RISK'
  return 'HEALTHY'
}

function sellThrough(batch) {
  return Math.max(0, Math.min(100, (Number(batch?.waste_risk?.predicted_sales) || 0) / Math.max(1, Number(batch?.quantity) || 1) * 100))
}

function Metric({ label, value, detail, icon: Icon, tone, warning = false }) {
  return <article className={`panel metric-card metric-card--${tone} relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover`}><div className="relative flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs font-medium text-muted">{label}</p><p className="mt-4 break-words text-[27px] font-semibold tracking-[-.055em] tabular-nums text-main">{value}</p><p className="mt-1.5 text-[10px] text-muted">{detail}</p></div><span className="metric-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl"><Icon size={18} /></span></div><div className="relative mt-5 flex items-center gap-1.5 border-t border-line pt-3 text-[10px]"><span className={`inline-flex items-center gap-0.5 font-semibold ${warning ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>{warning ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{warning ? 'FEFO priority' : 'Healthy trend'}</span><span className="text-muted">· AI monitored</span></div></article>
}

function Badge({ status }) {
  const classes = ['CRITICAL', 'EXPIRED'].includes(status) ? 'bg-red-500/10 text-red-600 ring-red-500/20 dark:text-red-400' : status === 'AT_RISK' ? 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300' : ['OUT_OF_STOCK', 'UNASSESSED'].includes(status) ? 'bg-slate-500/10 text-slate-600 ring-slate-500/20 dark:text-slate-300' : 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300'
  const dot = ['CRITICAL', 'EXPIRED'].includes(status) ? 'bg-red-500' : status === 'AT_RISK' ? 'bg-amber-500' : ['OUT_OF_STOCK', 'UNASSESSED'].includes(status) ? 'bg-slate-400' : 'bg-emerald-500'
  const label = status === 'MARKDOWN_ACTIVE' ? 'MARKDOWN' : status === 'OUT_OF_STOCK' ? 'OUT OF STOCK' : status
  return <span title={status === 'MARKDOWN_ACTIVE' ? 'Recommended discount applied' : status} className={`inline-flex max-w-full items-center gap-1 rounded-full px-1.5 py-1 text-[8px] font-bold tracking-[.04em] ring-1 ring-inset sm:px-2 ${classes}`}><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} /><span className="truncate">{label}</span></span>
}

function LiveDateTime({ reportDate, onReportDateChange }) {
  const [now, setNow] = useState(() => new Date())
  const dateInput = useRef(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const selectedDate = new Date(`${reportDate}T12:00:00`)
  const dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(selectedDate)
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(now)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  return <div className="flex flex-wrap items-center gap-2" aria-live="off">
    <span className="relative inline-flex">
      <button type="button" onClick={() => { const input = dateInput.current; if (input?.showPicker) input.showPicker(); else input?.click() }} title="Change reporting date" aria-label={`Change reporting date, currently ${dateLabel}`} className="inline-flex items-center gap-2 rounded-full border border-line/80 bg-panel/80 px-3 py-1.5 text-[9px] font-semibold text-muted shadow-sm transition hover:border-forest/30 hover:bg-subtle hover:text-main focus:outline-none focus:ring-2 focus:ring-forest/20"><CalendarDays size={12} className="text-forest dark:text-accent" />{dateLabel}<span className="text-[8px] text-forest/60 dark:text-accent/70">Change</span></button>
      <input ref={dateInput} type="date" value={reportDate} onChange={(event) => event.target.value && onReportDateChange(event.target.value)} aria-label="Dashboard reporting date" tabIndex={-1} className="pointer-events-none absolute h-px w-px opacity-0" />
    </span>
    {reportDate !== localDateISO(now) && <button type="button" onClick={() => onReportDateChange(localDateISO())} className="rounded-full px-2 py-1 text-[9px] font-semibold text-forest transition hover:bg-forest/5 dark:text-emerald-300">Today</button>}
    <time dateTime={now.toISOString()} title={`Local time · ${timezone}`} className="inline-flex items-center gap-2 rounded-full border border-emerald-600/10 bg-emerald-500/[.06] px-3 py-1.5 text-[9px] font-semibold text-emerald-800 dark:text-emerald-300"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-50" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span><Clock3 size={12} />{time} local time</time>
  </div>
}

function InventoryDashboard({ user, onLogout, onUserChanged }) {
  const { currency, currencies, setCurrency, formatCurrency } = useCurrency()
  const [dashboard, setDashboard] = useState(EMPTY_DASHBOARD)
  const [reportDate, setReportDate] = useState(() => localDateISO())
  const [dataSource, setDataSource] = useState('checking')
  const [hasLiveData, setHasLiveData] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All categories')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [expiryFilter, setExpiryFilter] = useState('ALL')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [selectedId, setSelectedId] = useState(undefined)
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('freshstock-theme') === 'dark')
  const [toast, setToast] = useState('')
  const [markdownsApplying, setMarkdownsApplying] = useState(false)
  const [addStockOpen, setAddStockOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [photoProduct, setPhotoProduct] = useState(null)
  const [currentPage, setCurrentPage] = useState(() => window.location.hash === '#history' ? 'history' : 'overview')
  const [recordSaleOpen, setRecordSaleOpen] = useState(false)
  const [adjustBatch, setAdjustBatch] = useState(null)
  const [pickupQueueOpen, setPickupQueueOpen] = useState(false)
  const [alertCenterOpen, setAlertCenterOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [activeHub, setActiveHub] = useState(() => {
    const hashHub = window.location.hash.slice(1)
    const savedHub = localStorage.getItem('freshstock-active-hub')
    return ['grocery', 'medical', 'shopping'].includes(hashHub) ? hashHub : ['grocery', 'medical', 'shopping'].includes(savedHub) ? savedHub : 'grocery'
  })
  const [hubMenuOpen, setHubMenuOpen] = useState(false)
  const apiOrigin = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
  const djangoAdminUrl = apiOrigin ? apiOrigin + '/admin/' : ['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? 'http://' + window.location.hostname + ':8003/admin/' : '/admin/'

  const acceptDashboard = (data) => {
    setDashboard({ ...EMPTY_DASHBOARD, ...data, batches: data.batches || [], products: data.products || [] })
    setHasLiveData(true)
    setDataSource(window.__FRESHSTOCK_LOCAL_MODE__ ? 'local' : 'live')
    setSelectedId((current) => data.batches.some((batch) => batch.id === current) ? current : undefined)
  }

  const refreshDashboard = async () => {
    setDataSource('syncing')
    try {
      const response = await fetch('/api/dashboard', { cache: 'no-store', credentials: 'include' })
      if (response.status === 401) {
        onLogout()
        throw new Error('Your session expired. Please sign in again.')
      }
      if (!response.ok) throw new Error('Inventory API is unavailable')
      const data = await response.json()
      if (!Array.isArray(data?.batches)) throw new Error('Inventory API returned an invalid dashboard')
      acceptDashboard(data)
      return data
    } catch (error) {
      setDataSource('offline')
      throw error
    }
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    window.localStorage.setItem('freshstock-theme', dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    refreshDashboard().catch(() => {})
    const liveSync = window.setInterval(() => refreshDashboard().catch(() => {}), 30_000)
    return () => window.clearInterval(liveSync)
  }, [])

  useEffect(() => {
    const onModeChange = () => setDataSource(window.__FRESHSTOCK_LOCAL_MODE__ ? 'local' : 'live')
    window.addEventListener('freshstock-data-mode', onModeChange)
    return () => window.removeEventListener('freshstock-data-mode', onModeChange)
  }, [])

  useEffect(() => {
    const syncPage = () => {
      const hash = window.location.hash.slice(1)
      if (['grocery', 'medical', 'shopping'].includes(hash)) { setActiveHub(hash); setCurrentPage('overview') }
      else setCurrentPage(hash === 'history' ? 'history' : 'overview')
    }
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  const allProducts = dashboard.products || []
  const allBatches = dashboard.batches || []
  const products = allProducts.filter((product) => hubForProduct(product) === activeHub)
  const hubProductIds = new Set(products.map((product) => product.id))
  const batches = allBatches.filter((batch) => hubProductIds.has(batch.product_id))
  const selected = batches.find((batch) => batch.id === selectedId)
  const selectedForecastState = forecastState(selected)
  const chartData = useMemo(() => selected ? makeChartData(selected) : portfolioChartData(batches), [selected, batches])
  const expiryBuckets = expiryDistribution(selected ? [selected] : batches)
  const expiredUnits = expiryBuckets[0].units
  const forecastableCount = batches.filter((batch) => forecastState(batch) === 'ready').length
  const categories = useMemo(() => ['All categories', ...new Set(batches.map((batch) => batch.category).filter(Boolean))], [batches])
  const productsForModal = products
  const selectHub = (hub) => {
    setActiveHub(hub)
    setSelectedId(undefined)
    localStorage.setItem('freshstock-active-hub', hub)
    setHubMenuOpen(false)
    setCurrentPage('overview')
    window.location.hash = 'overview'
  }

  const placeStoreOrder = async (items) => {
    for (const item of items) {
      const response = await fetch('/api/sales', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not place store order.')
    }
    const data = await refreshDashboard()
    setToast('Order recorded · inventory and sales history updated')
    window.setTimeout(() => setToast(''), 4500)
  }
  const shown = useMemo(() => batches.filter((batch) => {
    const matchesSearch = `${batch.product_name} ${batch.sku} ${batch.category}`.toLowerCase().includes(query.toLowerCase())
    const matchesCategory = category === 'All categories' || batch.category === category
    const matchesStatus = statusFilter === 'ALL'
      || (statusFilter === 'NEEDS_ATTENTION' && ['AT_RISK', 'CRITICAL'].includes(statusOf(batch)))
      || (statusFilter === 'TEMP_ALERT' && Number(batch.quantity) > 0 && Number(batch.current_temp) > Number(batch.optimal_temp) + 2)
      || statusOf(batch) === statusFilter
    const daysRemaining = Number(batch.waste_risk?.days_remaining)
    const matchesExpiry = expiryFilter === 'ALL' || (Number.isFinite(daysRemaining) && daysRemaining <= Number(expiryFilter))
    return matchesSearch && matchesCategory && matchesStatus && matchesExpiry
  }), [batches, category, expiryFilter, query, statusFilter])
  const activeFilterCount = Number(category !== 'All categories') + Number(statusFilter !== 'ALL') + Number(expiryFilter !== 'ALL')
  const riskCount = batches.filter((batch) => ['AT_RISK', 'CRITICAL'].includes(statusOf(batch))).length
  const atRiskBatches = batches.filter((batch) => ['AT_RISK', 'CRITICAL'].includes(statusOf(batch)))
  const managerCounts = {
    EXPIRED: batches.filter((batch) => statusOf(batch) === 'EXPIRED').length,
    NEEDS_ATTENTION: atRiskBatches.length,
    TEMP_ALERT: batches.filter((batch) => Number(batch.quantity) > 0 && Number(batch.current_temp) > Number(batch.optimal_temp) + 2).length,
    UNASSESSED: batches.filter((batch) => statusOf(batch) === 'UNASSESSED').length,
  }
  const reviewInventory = (filter) => {
    setQuery(''); setCategory('All categories'); setExpiryFilter('ALL')
    setStatusFilter(filter); setFiltersOpen(true)
    document.getElementById('inventory')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const kpis = dashboard.kpis || {}
  const hubRiskValue = atRiskBatches.reduce((sum, batch) => sum + (Number(batch.quantity) || 0) * (Number(batch.base_price) || 0), 0)
  const discountedCount = atRiskBatches.filter((batch) => Boolean(batch.markdown_percent)).length
  const potentialWasteSaved = atRiskBatches.filter((batch) => batch.markdown_percent).reduce((sum, batch) => {
    const wasteUnits = Number(batch.waste_risk?.estimated_waste_units) || 0
    return sum + wasteUnits * (Number(batch.base_price) || 0) * (1 - Number(batch.markdown_percent) / 100)
  }, 0)
  const coldBatches = batches.filter((batch) => Number(batch.optimal_temp) <= 8)
  const coldHealth = coldBatches.length ? Math.round(coldBatches.filter((batch) => Number(batch.current_temp) <= Number(batch.optimal_temp) + 1).length / coldBatches.length * 100) : 100

  const applyDiscount = async (batch) => {
    try {
      const response = await fetch(`/api/batches/${batch.id}/markdown`, { method: 'POST', credentials: 'include' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not apply this markdown.')
      acceptDashboard(result.dashboard)
      setToast(`${result.discount_percent}% markdown recorded for batch #${batch.id}`)
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) { setToast(error.message || 'Markdown could not be saved') }
  }

  const applyAllMarkdowns = async () => {
    const eligible = atRiskBatches.filter((batch) => !batch.markdown_percent)
    if (!eligible.length || markdownsApplying) return
    setMarkdownsApplying(true)
    try {
      const response = await fetch('/api/apply-markdown', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch_ids: eligible.map((batch) => batch.id) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Could not apply AI markdowns.')
      if (result.dashboard) acceptDashboard(result.dashboard)
      setToast(result.count ? `AI markdowns applied to ${result.count} at-risk batches` : 'No eligible at-risk batches were found. Refresh inventory and try again.')
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) {
      setToast(error.message || 'AI markdowns could not be saved')
      window.setTimeout(() => setToast(''), 5000)
    } finally {
      setMarkdownsApplying(false)
    }
  }

  const syncLabel = dataSource === 'local' ? 'BROWSER STORE' : dataSource === 'live' ? 'LIVE INVENTORY' : dataSource === 'syncing' || dataSource === 'checking' ? 'SYNCING' : 'API OFFLINE'
  const syncColor = dataSource === 'live' ? 'bg-emerald-500' : dataSource === 'syncing' || dataSource === 'checking' ? 'bg-amber-500' : 'bg-red-500'
  const syncInventory = () => refreshDashboard()
    .then(() => { setToast(window.__FRESHSTOCK_LOCAL_MODE__ ? 'Browser inventory refreshed' : 'Inventory synced from the API'); window.setTimeout(() => setToast(''), 2600) })
    .catch(() => { setToast(hasLiveData ? 'API offline · showing the last synced inventory' : 'Inventory API offline'); window.setTimeout(() => setToast(''), 3200) })

  const exportInventory = async () => {
    const XLSX = await import('xlsx')
    const columns = [
      ['Product', (batch) => batch.product_name], ['SKU', (batch) => batch.sku], ['Category', (batch) => batch.category],
      ['Batch ID', (batch) => batch.id], ['Quantity', (batch) => batch.quantity], ['Unit price', (batch) => batch.base_price], ['Currency', () => currency], ['Printed expiry', (batch) => batch.printed_expiry],
      ['AI predicted expiry', (batch) => batch.predicted_expiry], ['Current temperature °C', (batch) => batch.current_temp],
      ['Target temperature °C', (batch) => batch.optimal_temp], ['Predicted sell-through %', (batch) => Math.round(sellThrough(batch))],
      ['Status', (batch) => statusOf(batch)], ['Recommended discount %', (batch) => batch.waste_risk?.recommended_discount_percent ?? 0],
      ['Markdown applied %', (batch) => batch.markdown_percent ?? 0], ['Estimated waste units', (batch) => batch.waste_risk?.estimated_waste_units ?? 0],
    ]
    const inventoryRows = shown.map((batch) => Object.fromEntries(columns.map(([heading, value]) => [heading, value(batch)])))
    const workbook = XLSX.utils.book_new()
    const inventorySheet = XLSX.utils.json_to_sheet(inventoryRows, { header: columns.map(([heading]) => heading) })
    inventorySheet['!cols'] = columns.map(([heading]) => ({ wch: Math.max(14, Math.min(28, heading.length + 3)) }))
    XLSX.utils.book_append_sheet(workbook, inventorySheet, 'Inventory')
    const summaryRows = [
      { Metric: 'Exported batches', Value: shown.length, Currency: '' },
      { Metric: 'Inventory value', Value: shown.reduce((sum, batch) => sum + Number(batch.quantity || 0) * Number(batch.base_price || 0), 0), Currency: currency },
      { Metric: 'At-risk batches', Value: shown.filter((batch) => ['AT_RISK', 'CRITICAL'].includes(statusOf(batch))).length, Currency: '' },
      { Metric: 'Filters applied', Value: `${query || 'No search'} · ${category} · ${statusFilter} · expiry ${expiryFilter}` },
      { Metric: 'Generated at', Value: new Date().toLocaleString(), Currency: '' },
    ]
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows)
    summarySheet['!cols'] = [{ wch: 24 }, { wch: 42 }, { wch: 12 }]
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary')
    const localDate = new Date()
    const dateStamp = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
    XLSX.writeFile(workbook, `freshstock-inventory-${dateStamp}.xlsx`)
    setToast(`Exported ${shown.length} inventory ${shown.length === 1 ? 'row' : 'rows'}`)
    window.setTimeout(() => setToast(''), 2600)
  }

  const loadDemoData = async () => {
    try {
      const response = await fetch('/api/store/demo', { method: 'POST', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not load sample data.')
      acceptDashboard(data)
      setToast('Sample data loaded. Clear it before receiving real stock.')
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) { setToast(error.message || 'Could not load sample data') }
  }

  const clearStoreData = async () => {
    if (window.prompt('This permanently removes all products, batches, sales, and history. Type CLEAR ALL DATA to continue.') !== 'CLEAR ALL DATA') return
    try {
      const response = await fetch('/api/store/clear', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'CLEAR ALL DATA' }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not clear store data.')
      acceptDashboard(data)
      setToast('Store data cleared · ready for real inventory')
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) { setToast(error.message || 'Could not clear store data') }
  }

  const disposeBatch = async (batch) => {
    if (!window.confirm(`Dispose all ${batch.quantity} units of ${batch.product_name}, batch #${batch.id}?`)) return
    try {
      const response = await fetch(`/api/batches/${batch.id}/dispose`, { method: 'POST', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not record disposal.')
      acceptDashboard(data.dashboard)
      setToast(`Disposed ${data.disposed_units} expired units · audit history updated`)
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) { setToast(error.message || 'Could not record disposal') }
  }

  const deleteBatch = async (batch) => {
    if (!window.confirm(`Permanently delete ${batch.product_name}, batch #${batch.id}? This removes the batch record and cannot be undone.`)) return
    try {
      const response = await fetch(`/api/batches/${batch.id}`, { method: 'DELETE', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Could not delete batch.')
      acceptDashboard(data.dashboard)
      setToast(`Batch #${batch.id} deleted · audit history updated`)
      window.setTimeout(() => setToast(''), 5000)
    } catch (error) { setToast(error.message || 'Could not delete batch') }
  }

  const resetFilters = () => {
    setQuery('')
    setCategory('All categories')
    setStatusFilter('ALL')
    setExpiryFilter('ALL')
  }

  return <div className="freshstock-shell min-h-screen bg-canvas text-main transition-colors duration-200">
    <aside className="workspace-sidebar fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-line px-4 py-5 lg:flex">
      <a href="#overview" className="mb-6 flex items-center gap-3 px-1"><span className="brand-mark grid h-10 w-10 place-items-center rounded-[14px] text-white shadow-lg shadow-forest/20"><Leaf size={20} /></span><span><strong className="block text-[16px] font-semibold tracking-[-.045em] text-main">Freshstock <span className="text-forest dark:text-accent">AI</span></strong><small className="text-[9px] font-semibold uppercase tracking-[.17em] text-muted">inventory intelligence</small></span></a>
      <button type="button" onClick={() => setSettingsOpen(true)} className="mb-3 flex w-full items-center gap-2 rounded-xl border border-[#C6A77D] bg-[#F4F3EF] p-2.5 text-left text-[#2C2E2B]"><span className="grid h-8 w-8 place-items-center overflow-hidden rounded-lg bg-[#3F6A3B] text-white">{user.store?.logo_url ? <img src={user.store.logo_url} alt="" className="h-full w-full object-cover"/> : <Settings2 size={15}/>}</span><span className="min-w-0 flex-1"><strong className="block truncate text-[11px]">{user.store?.name || 'Main Store'}</strong><small className="text-[9px]">Store settings &amp; switching</small></span></button>
      <div className="relative mb-5"><button type="button" onClick={() => setHubMenuOpen((open) => !open)} aria-expanded={hubMenuOpen} className="flex w-full items-center gap-2.5 rounded-xl border border-forest/15 bg-white/65 px-3 py-2.5 text-left transition hover:border-forest/35 hover:bg-white dark:bg-white/5 dark:hover:bg-white/10"><span className="grid h-8 w-8 place-items-center rounded-lg bg-panel text-forest shadow-sm dark:text-accent"><Boxes size={15} /></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold text-main">{activeHub === 'medical' ? 'Medical Hub' : activeHub === 'shopping' ? 'Shopping Hub' : 'Grocery Hub'}</span><span className="mt-0.5 block text-[8px] text-muted">Inventory department · switch hub</span></span><ChevronDown size={14} className={`text-muted transition ${hubMenuOpen ? 'rotate-180' : ''}`} /></button>{hubMenuOpen && <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-xl border border-line bg-panel p-1.5 shadow-xl">{[['grocery','Grocery Hub','Food and fresh items'],['medical','Medical Hub','Pharmacy and health'],['shopping','Shopping Hub','Other store products']].map(([id,title,detail])=><button key={id} onClick={()=>selectHub(id)} className={`block w-full rounded-lg px-3 py-2.5 text-left transition hover:bg-subtle ${activeHub===id?'bg-forest/5':''}`}><span className="block text-[10px] font-semibold text-main">{title}</span><span className="mt-0.5 block text-[8px] text-muted">{detail}</span></button>)}</div>}</div>
      <p className="section-label">workspace</p>
      <nav className="space-y-1"><a className="nav-item active" href="#overview"><LayoutDashboard size={17} />Overview</a><a className="nav-item" href="#inventory"><Boxes size={17} />FEFO Inventory<span className="nav-count">{batches.length}</span></a><a className="nav-item" href="#forecast"><TrendingUp size={17} />Predictive Analytics</a><button type="button" className="nav-item w-full" onClick={() => setAlertCenterOpen(true)}><Bell size={17} />Action Alerts<span className="ml-auto rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">{riskCount}</span></button><a className="nav-item" href="#history"><FileClock size={17} />History</a></nav>
      <div className="mt-auto rounded-2xl border border-line bg-subtle p-4"><span className="mb-3 grid h-8 w-8 place-items-center rounded-xl bg-panel text-forest shadow-sm"><Sparkles size={15} /></span><p className="text-xs font-semibold text-main">Less waste, more fresh.</p><p className="mt-1 text-[10px] leading-relaxed text-muted">Smart sell-through forecasts keep stock moving.</p></div>
      <div className="mt-5 flex items-center gap-2.5 border-t border-line pt-5"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold uppercase text-forest">{user.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-main">{user.full_name}</p><p className="truncate text-[9px] text-muted">{user.email}</p></div><button type="button" onClick={onLogout} className="icon-button h-8 w-8 shrink-0" aria-label="Sign out" title="Sign out"><LogOut size={14} /></button></div>
    </aside>

    <nav aria-label="Mobile navigation" className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-6 rounded-2xl border border-line bg-panel/95 p-1.5 shadow-2xl backdrop-blur-xl lg:hidden">
      <a href="#overview" className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-forest dark:text-accent"><LayoutDashboard size={16} /><span className="text-[8px] font-semibold">Home</span></a>
      <a href="#inventory" className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-muted hover:bg-subtle hover:text-main"><Boxes size={16} /><span className="text-[8px] font-semibold">FEFO</span></a>
      <a href="#forecast" className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-muted hover:bg-subtle hover:text-main"><TrendingUp size={16} /><span className="text-[8px] font-semibold">Forecast</span></a>
      <button type="button" onClick={() => setAlertCenterOpen(true)} className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-muted hover:bg-subtle hover:text-main"><Bell size={16} /><span className="text-[8px] font-semibold">Alerts</span></button>
      <a href="#history" className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-muted hover:bg-subtle hover:text-main"><FileClock size={16} /><span className="text-[8px] font-semibold">History</span></a>
    </nav>

    <main id="top" className="lg:pl-[240px]">
      <header id="overview" className="sticky top-0 z-20 flex min-h-[76px] flex-wrap items-center justify-between gap-4 border-b border-line bg-panel/90 px-5 py-3 backdrop-blur-xl md:px-8"><div className="min-w-[220px]"><h1 className="text-[17px] font-semibold tracking-[-.04em] text-main sm:text-[19px]">Inventory &amp; Expiry Intelligence</h1><div className="mt-1 flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 text-[9px] font-medium text-muted"><span className={`h-1.5 w-1.5 rounded-full ${syncColor} ${dataSource === 'syncing' || dataSource === 'checking' ? 'animate-pulse' : ''}`} />{dataSource === 'local' ? 'Browser-local demo · saved on this device' : `Inventory API ${syncLabel.toLowerCase()}`}</span><span className="text-line">·</span><LiveDateTime reportDate={reportDate} onReportDateChange={setReportDate} /></div></div><div className="ml-auto flex items-center gap-2"><select aria-label="Select store hub" value={activeHub} onChange={(event) => selectHub(event.target.value)} className="control h-9 max-w-[118px] px-2 text-[9px] lg:hidden"><option value="grocery">Grocery Hub</option><option value="medical">Medical Hub</option><option value="shopping">Shopping Hub</option></select><button onClick={() => setAddStockOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-xl bg-forest px-3.5 text-[10px] font-semibold text-white shadow-md shadow-forest/15 transition hover:-translate-y-0.5 hover:bg-forest-dark sm:px-4 sm:text-xs"><Package size={14} /><span>Add stock</span></button><button type="button" onClick={() => setSettingsOpen(true)} aria-label="Store settings" title="Store settings" className="icon-button"><Settings2 size={15} /></button><button type="button" onClick={() => setRecordSaleOpen(true)} aria-label="Record a sale" title="Record a sale" className="icon-button"><ShoppingCart size={15} /></button><button type="button" onClick={() => setPickupQueueOpen(true)} aria-label="Pickup queue" title="Pickup queue" className="icon-button"><ClipboardList size={15} /></button><button type="button" onClick={syncInventory} disabled={dataSource === 'syncing' || dataSource === 'checking'} title="Refresh inventory from the API" aria-label="Refresh live inventory" className="icon-button hidden sm:grid"><RefreshCw size={15} className={dataSource === 'syncing' || dataSource === 'checking' ? 'animate-spin' : ''} /></button><label className="control inline-flex h-9 items-center gap-1.5 rounded-xl px-2 text-[10px] font-semibold text-muted" title="Display currency"><span className="sr-only">Display currency</span><select value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label="Display currency" className="max-w-[92px] cursor-pointer appearance-none bg-transparent pr-1 text-[10px] font-semibold text-main outline-none">{currencies.map((item) => <option key={item.code} value={item.code}>{item.symbol} {item.code}</option>)}</select><ChevronDown size={12} className="pointer-events-none -ml-1" /></label><button onClick={() => setDark((value) => !value)} className="icon-button" aria-label={`Switch to ${dark ? 'light' : 'dark'} mode`}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button><button onClick={() => setAlertCenterOpen(true)} className="icon-button relative" aria-label="Open Alert Center"><Bell size={16} /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-amber-500 ring-2 ring-panel" /></button><button onClick={() => setHelpOpen(true)} className="icon-button hidden sm:grid" aria-label="Help" title="Help"><CircleHelp size={16} /></button><button onClick={onLogout} className="icon-button" aria-label="Sign out" title="Sign out"><LogOut size={15} /></button></div></header>

      <div className="mx-auto max-w-[1500px] px-4 py-5 pb-24 sm:px-6 sm:py-7 md:px-8 md:py-8 md:pb-24 lg:pb-8">
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Total active batches" value={number(batches.filter((batch) => batch.quantity > 0).length)} detail={`${products.length} products in ${activeHub === 'medical' ? 'Medical' : activeHub === 'shopping' ? 'Shopping' : 'Grocery'} Hub`} icon={Boxes} tone="sage" />
          <Metric label="High-risk expiring value" value={formatCurrency(hubRiskValue)} detail={`${riskCount} batches need attention`} icon={AlertTriangle} tone="peach" warning />
          <Metric label="Potential waste saved" value={formatCurrency(potentialWasteSaved)} detail={discountedCount ? `Markdown applied to ${discountedCount} of ${riskCount} at-risk batches` : 'Estimated markdown recovery'} icon={Leaf} tone="lilac" />
          <Metric label="Storage temperature health" value={`${coldHealth}%`} detail="Based on recorded batch temperatures" icon={Thermometer} tone="blue" warning={coldHealth < 90} />
        </section>

          <ColdStorageSimulator onUpdated={acceptDashboard}/>
          <details className="panel ai-panel mt-4 overflow-hidden" open={false}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <span className="flex items-center gap-2 text-[11px] font-semibold text-main"><Sparkles size={15} className="text-forest dark:text-accent" />AI Engine Status &amp; Explainability</span>
            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">{dashboard.ai_telemetry?.status === 'online' ? 'Models active' : 'AI ready'}</span>
          </summary>
          <div className="grid gap-2 border-t border-line bg-subtle/35 p-4 sm:grid-cols-3">
            {(dashboard.ai_telemetry?.models || ['Demand Forecaster: GradientBoosting', 'Thermal Spoilage Model', 'Vision Label Extractor']).map((model) => <div key={model} className="rounded-xl border border-line bg-panel px-3 py-2.5 text-[9px] font-medium text-main"><span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />{model}</div>)}
            <p className="text-[9px] leading-relaxed text-muted sm:col-span-3">Demand uses historical daily sales, weekday patterns, moving averages, and a price-elasticity markdown response. Thermal spoilage applies an Arrhenius-inspired Q10 decay model. Packaging vision uses the configured multimodal provider with local OCR fallback.</p>
          </div>
        </details>

        {batches.length === 0 ? <section className="onboarding-panel mt-5 panel overflow-hidden p-6 sm:p-9"><div className="mx-auto max-w-3xl text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest/10 text-forest dark:text-accent"><Boxes size={24} /></span><p className="mt-5 text-[9px] font-bold uppercase tracking-[.18em] text-forest dark:text-accent">Store onboarding</p><h2 className="mt-2 text-xl font-semibold tracking-tight text-main sm:text-2xl">Your inventory starts here</h2><p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-muted">This clean workspace has no sample stock. Add a first shipment and try each step of the inventory workflow yourself.</p><div className="mt-6 grid gap-3 text-left sm:grid-cols-2 xl:grid-cols-5">{[['01','Add stock','Enter a product and its batch details.'],['02','FEFO & AI expiry','See predicted expiry and sell-through risk.'],['03','Storage temperature','Enter the shipment temperature to calculate expiry risk.'],['04','Dynamic markdowns','Apply suggested discounts to at-risk batches.'],['05','History log','Review every stock, sale, and markdown action.']].map(([step,title,description]) => <article key={step} className="rounded-2xl border border-line bg-subtle/45 p-3.5"><span className="text-[9px] font-bold tracking-widest text-forest dark:text-accent">{step}</span><h3 className="mt-2 text-[10px] font-semibold text-main">{title}</h3><p className="mt-1 text-[9px] leading-relaxed text-muted">{description}</p></article>)}</div><div className="mt-6 grid gap-3 sm:grid-cols-2"><button onClick={() => setAddStockOpen(true)} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-forest px-5 py-4 text-xs font-semibold text-white transition hover:bg-forest-dark"><Package size={19} />Add First Batch</button><button onClick={() => setCsvImportOpen(true)} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-subtle/60 px-5 py-4 text-xs font-semibold text-main transition hover:border-forest/30 hover:bg-subtle"><FileClock size={19} />Import Excel inventory</button></div><p className="mt-5 text-[9px] text-muted">{window.__FRESHSTOCK_LOCAL_MODE__ ? 'Browser demo: changes are saved only in this browser using local storage.' : 'Freshstock will calculate expiry and FEFO priority as batches arrive.'}</p><details className="mt-6 rounded-xl border border-line bg-subtle/40 p-4 text-left"><summary className="cursor-pointer text-[10px] font-semibold text-muted">Store settings · sample data and cleanup</summary><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold text-main">Sample data is optional</p><p className="mt-1 text-[9px] text-muted">Only use it for a practice walkthrough. It will not load automatically.</p></div><button onClick={loadDemoData} disabled={dashboard.products.length > 0} className="control h-9 px-3 text-[10px] font-semibold disabled:opacity-50">Load Sample Demo Data</button></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"><p className="text-[9px] text-muted">Clear removes products, stock, sales, and audit history. Staff accounts remain.</p><button onClick={clearStoreData} className="rounded-lg border border-red-500/20 px-3 py-2 text-[9px] font-semibold text-red-700 hover:bg-red-500/5 dark:text-red-300">Clear All Store Data</button></div></details></div></section> : <section className="dashboard-grid mt-5">
          <div id="inventory" className="panel min-w-0 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h2 className="text-[15px] font-semibold tracking-[-.025em] text-main">FEFO smart inventory</h2><span className="rounded-md bg-forest/10 px-2 py-1 text-[8px] font-bold tracking-[.1em] text-forest dark:text-accent">AI MONITORED</span></div><p className="mt-1 text-[11px] text-muted">First-expired, first-out · sorted by predicted expiry</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setCsvImportOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[10px] font-semibold text-muted transition hover:bg-subtle"><FileClock size={12} />Import Excel</button><button type="button" onClick={exportInventory} disabled={!shown.length} className="inline-flex items-center rounded-lg border border-line px-3 py-2 text-[10px] font-semibold text-muted transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50" title={`Download ${shown.length} visible inventory rows as an Excel workbook`}>Export Excel <ArrowUpRight size={12} className="ml-1 inline" /></button></div></div>
            <div className="mb-4 space-y-3"><div className="flex flex-wrap gap-2"><label className="relative min-w-[190px] flex-1"><Search size={14} className="absolute left-3 top-2.5 text-muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search product or SKU" className="control h-9 w-full pl-9 pr-3 text-[11px]" /></label><select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)} className="control h-9 min-w-[140px] px-3 text-[11px]">{categories.map((item) => <option key={item}>{item}</option>)}</select><button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)} className={`control inline-flex h-9 items-center gap-2 px-3 text-[11px] transition ${activeFilterCount ? 'border-forest/30 bg-forest/5 text-forest dark:text-accent' : 'text-muted'}`}><Settings2 size={13} />Filters{activeFilterCount > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-forest px-1 text-[9px] font-bold text-white">{activeFilterCount}</span>}</button></div>
              {filtersOpen && <div className="grid gap-3 rounded-xl border border-line bg-subtle/60 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="space-y-1.5"><span className="block text-[9px] font-semibold uppercase tracking-wide text-muted">Batch status</span><select aria-label="Filter by batch status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="control h-9 w-full px-2.5 text-[10px]"><option value="ALL">All statuses</option><option value="NEEDS_ATTENTION">At risk or critical</option><option value="TEMP_ALERT">Above target +2 C</option><option value="HEALTHY">Healthy</option><option value="AT_RISK">At risk</option><option value="CRITICAL">Critical</option><option value="EXPIRED">Expired</option><option value="UNASSESSED">Awaiting sales data</option><option value="OUT_OF_STOCK">Out of stock</option></select></label><label className="space-y-1.5"><span className="block text-[9px] font-semibold uppercase tracking-wide text-muted">Predicted expiry</span><select aria-label="Filter by expiry window" value={expiryFilter} onChange={(event) => setExpiryFilter(event.target.value)} className="control h-9 w-full px-2.5 text-[10px]"><option value="ALL">Any date</option><option value="3">Within 3 days</option><option value="7">Within 7 days</option><option value="14">Within 14 days</option></select></label><div className="flex items-center justify-between gap-3 sm:justify-end"><span className="text-[9px] text-muted">{shown.length} matching</span><button type="button" onClick={resetFilters} disabled={!activeFilterCount && !query} className="h-9 rounded-lg px-2 text-[10px] font-semibold text-forest hover:bg-forest/5 disabled:cursor-not-allowed disabled:text-muted">Reset filters</button></div></div>}
            </div>
            <div className="max-h-[64vh] w-full min-w-0 overflow-auto xl:max-h-[min(46vh,520px)]"><table className="w-full min-w-[620px] table-fixed text-left xl:min-w-0"><colgroup><col className="w-[24%]" /><col className="w-[8%]" /><col className="w-[15%]" /><col className="w-[12%]" /><col className="w-[10%]" /><col className="w-[13%]" /><col className="w-[18%]" /></colgroup><thead className="sticky top-0 z-10 bg-panel"><tr className="border-y border-line text-[7px] font-bold uppercase tracking-[.08em] text-muted sm:text-[8px]"><th className="px-1 py-3 font-semibold">Product / batch</th><th className="px-1 py-3 font-semibold">Stock</th><th className="px-1 py-3 font-semibold">Printed / AI expiry</th><th className="px-1 py-3 font-semibold">Storage temp</th><th className="px-1 py-3 font-semibold">Sell-through</th><th className="px-1 py-3 font-semibold">Status</th><th className="px-1 py-3 text-center font-semibold">Action</th></tr></thead><tbody>
              {shown.map((batch) => {
                const status = statusOf(batch)
                const rate = sellThrough(batch)
                const discount = Number(batch.waste_risk?.recommended_discount_percent) || 0
                const canDiscount = ['AT_RISK', 'CRITICAL'].includes(status) && discount > 0
                const wasApplied = ['AT_RISK', 'CRITICAL'].includes(status) && batch.markdown_percent
                return <tr key={batch.id} title={batch.waste_risk?.explanation || 'AI expiry and demand forecast'} className="border-b border-line/80 transition hover:bg-subtle/70 last:border-0"><td className="min-w-0 px-1 py-3"><div className="flex min-w-0 items-center gap-1.5"><ProductImage product={{ name: batch.product_name, sku: batch.sku, category: batch.category, image_url: batch.image_url }} className="h-9 w-9 shrink-0 rounded-lg"/><div className="min-w-0"><p className="truncate text-[10px] font-semibold text-main">{batch.product_name}</p><p className="mt-0.5 truncate text-[8px] text-muted">{batch.sku}<span className="mx-1 opacity-50">·</span>#{batch.id}</p><button type="button" onClick={() => setPhotoProduct({ id: batch.product_id, name: batch.product_name, sku: batch.sku, image_url: batch.image_url })} className="mt-1 rounded-md border border-[#C6A77D] bg-[#F4F3EF] px-2 py-1 text-[9px] font-semibold text-[#3F6A3B] hover:bg-[#e3ebdc]">Change Photo</button><button type="button" onClick={() => setAdjustBatch(batch)} className="mt-1 inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[9px] font-semibold text-muted hover:bg-subtle"><ArrowDownUp size={10}/>Adjust stock</button></div></div></td><td className="px-1 py-3 text-[10px] font-semibold text-main">{number(batch.quantity)}<span className="ml-0.5 text-[8px] font-normal text-muted">u</span></td><td className="px-1 py-3"><p className="text-[9px] text-muted">Print <span className="font-medium text-main">{formatDate(batch.printed_expiry)}</span></p><p className="mt-1 flex items-center gap-0.5 text-[9px] text-forest dark:text-accent"><Sparkles size={9} />AI <span className="font-semibold">{formatDate(batch.predicted_expiry)}</span></p></td><td className="px-1 py-3"><span className="inline-flex items-center gap-0.5 text-[9px] font-medium text-main"><Thermometer size={11} className="shrink-0" />{Number(batch.current_temp).toFixed(1)}°</span><p className="mt-0.5 text-[8px] text-muted">Target {Number(batch.optimal_temp).toFixed(1)}°C</p></td><td className="px-1 py-3"><div className="flex items-center gap-1"><div className="h-1.5 w-7 shrink-0 overflow-hidden rounded-full bg-subtle"><div className={`h-full rounded-full ${rate < 35 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${rate}%` }} /></div><span className="text-[9px] font-semibold text-main">{['UNASSESSED', 'EXPIRED', 'OUT_OF_STOCK'].includes(status) ? 'N/A' : `${Math.round(rate)}%`}</span></div><p className="mt-1 text-[8px] text-muted">by expiry</p></td><td className="px-1 py-3"><Badge status={wasApplied ? 'MARKDOWN_ACTIVE' : status} /></td><td className="px-1 py-3 text-center">{(batch.predicted_expiry <= localDateISO() || batch.printed_expiry <= localDateISO()) && <button type="button" onClick={() => disposeBatch(batch)} className="mb-1 inline-flex w-full items-center justify-center rounded-lg border border-red-500/20 px-1.5 py-1.5 text-[8px] font-semibold text-red-700 hover:bg-red-500/5 dark:text-red-300">Mark as disposed</button>}<button aria-label={`${wasApplied ? 'Markdown applied' : canDiscount ? `Apply ${discount}% discount to ${batch.product_name}` : 'No markdown available'}`} disabled={!canDiscount || Boolean(wasApplied)} onClick={() => applyDiscount(batch)} className={`mx-auto inline-flex max-w-full items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[8px] font-semibold leading-tight transition ${wasApplied ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : canDiscount ? 'bg-forest text-white hover:bg-forest-dark' : 'cursor-not-allowed bg-subtle text-muted opacity-70'}`}>{wasApplied ? <><Check size={11} className="shrink-0" />{wasApplied}% active</> : canDiscount ? <><Zap size={11} className="shrink-0" />Apply {discount}%</> : 'No markdown'}</button><button type="button" onClick={() => deleteBatch(batch)} className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-red-500/25 px-1.5 py-1.5 text-[9px] font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300"><Trash2 size={11}/>Delete batch</button></td></tr>
              })}
            </tbody></table></div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[9px] text-muted"><span>Showing {shown.length} of {batches.length} batches</span><span className="inline-flex items-center gap-1"><Clock3 size={11} />Forecasts refresh with each dashboard sync</span></div>
          </div>
          <div id="storage" className="panel watch-panel flex min-w-0 flex-col p-5"><div className="flex items-start justify-between"><div><h2 className="text-[15px] font-semibold tracking-[-.025em] text-main">Expiry watch</h2><p className="mt-1 text-[11px] text-muted">Prioritize stock that moves first</p></div><span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300"><Clock3 size={15} /></span></div>
            <div className="mt-4 flex flex-1 flex-col gap-2.5">{atRiskBatches.slice(0, 4).map((batch) => { const status = statusOf(batch); const days = Math.max(0, Number(batch.waste_risk?.days_remaining) || 0); return <button key={batch.id} onClick={() => { setSelectedId(batch.id); document.getElementById('forecast')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }} className="group flex w-full flex-1 items-center gap-3 rounded-xl border border-line bg-subtle/60 p-3 text-left transition hover:border-forest/20 hover:bg-subtle"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${status === 'CRITICAL' ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}><AlertTriangle size={15} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-semibold text-main">{batch.product_name}</span><span className="mt-1 block text-[9px] text-muted">Batch #{batch.id} · {number(batch.quantity)} units</span></span><span className="shrink-0 text-right"><span className={`block text-[10px] font-bold ${status === 'CRITICAL' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300'}`}>{days === 0 ? (batch.predicted_expiry < localDateISO() ? 'Expired' : 'Expires today') : `${days}d left`}</span><span className="mt-1 block text-[9px] text-muted">{formatDate(batch.predicted_expiry)}</span></span></button>})}{!riskCount && <div className="space-y-2"><div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs text-emerald-700 dark:text-emerald-300">No forecasted markdown risks right now.</div>{[['EXPIRED', 'Expired batches'], ['UNASSESSED', 'Awaiting sales data'], ['TEMP_ALERT', 'Temperature alerts']].map(([key, label]) => <button key={key} type="button" onClick={() => reviewInventory(key)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-panel px-3 py-2.5 text-left text-[11px] text-muted hover:bg-subtle"><span>{label}</span><strong className="text-main">{number(managerCounts[key])}</strong></button>)}</div>}</div><div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3 text-[9px] text-muted"><span>Showing {Math.min(4, riskCount)} of {number(riskCount)} in-stock at-risk batches</span><a href="#inventory" className="font-semibold text-forest hover:underline dark:text-accent">View inventory</a></div>
            <button type="button" onClick={applyAllMarkdowns} disabled={markdownsApplying || !atRiskBatches.some((batch) => !batch.markdown_percent)} className="group mt-4 flex w-full items-center gap-2.5 rounded-xl border border-forest/10 bg-forest/[.045] p-3.5 text-left transition hover:border-forest/25 hover:bg-forest/[.08] focus:outline-none focus:ring-2 focus:ring-forest/20 disabled:cursor-default disabled:opacity-75"><span className="mt-0.5 text-forest dark:text-accent"><Sparkles size={14} /></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold text-main">{markdownsApplying ? 'Applying AI markdowns…' : discountedCount === atRiskBatches.length && atRiskBatches.length ? 'AI markdowns applied' : 'Smart action'}</span><span className="mt-1 block text-[9px] leading-relaxed text-muted">{discountedCount === atRiskBatches.length && atRiskBatches.length ? `Discounts active on all ${atRiskBatches.length} at-risk batches.` : 'Apply AI Markdowns · use recommended discounts on all at-risk batches.'}</span></span><span className="shrink-0 rounded-lg bg-forest px-2.5 py-2 text-[9px] font-semibold text-white transition group-hover:bg-forest-dark">{markdownsApplying ? 'Applying…' : discountedCount === atRiskBatches.length && atRiskBatches.length ? 'Applied' : 'Apply AI Markdowns'}</span></button>
          </div>
          <ManagerBrief counts={managerCounts} onReview={reviewInventory} onReceive={() => setAddStockOpen(true)} onSale={() => setRecordSaleOpen(true)} />
          <section id="forecast" className="panel flex min-w-0 flex-col p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-.025em] text-main">Sales & spoilage</h2>
                <p className="mt-1 text-[11px] text-muted">Inventory outlook for this hub</p>
              </div>
              <label className="flex items-center gap-2 text-[10px] text-muted"><span>Scope</span><select aria-label="Forecast scope" value={selected?.id ?? 'all'} onChange={(event) => setSelectedId(event.target.value === 'all' ? undefined : Number(event.target.value))} className="control h-9 max-w-[230px] px-3 text-[10px]"><option value="all">All batches</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.product_name} - #{batch.id}</option>)}</select></label>
            </div>
            {selected ? <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted">
              <span className="font-semibold text-main">{selected.product_name} #{selected.id}</span>
              <span className="inline-flex items-center gap-1"><Package size={11} />{number(selected.quantity)} units</span>
              <span className="inline-flex items-center gap-1"><CalendarDays size={11} />AI expiry {formatDate(selected.predicted_expiry)}</span>
              <span>{selectedForecastState === 'expired' ? 'Expired' : selectedForecastState === 'out' ? 'Out of stock' : sellingDays(selected) + ' selling days'}</span>
            </div> : <div className="mb-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-subtle/70 p-3"><p className="text-[10px] text-muted">Forecastable batches</p><p className="mt-1 text-lg font-semibold text-main">{number(forecastableCount)}</p></div>
              <div className="rounded-xl bg-subtle/70 p-3"><p className="text-[10px] text-muted">Expired units</p><p className="mt-1 text-lg font-semibold text-main">{number(expiredUnits)}</p></div>
            </div>}
            {chartData.length ? <>
              {selected && <div className="mb-3 grid grid-cols-2 gap-2"><div className="rounded-xl bg-subtle/70 p-3"><p className="text-[10px] text-muted">Expected sell-through</p><p className="mt-1 text-lg font-semibold text-main">{Math.round(sellThrough(selected))}%</p></div><div className="rounded-xl bg-subtle/70 p-3"><p className="text-[10px] text-muted">Units at risk by expiry</p><p className="mt-1 text-lg font-semibold text-main">{number(selected.waste_risk?.estimated_waste_units)}</p></div></div>}
              <p className="mb-2 text-[11px] font-semibold text-main">Projected demand and remaining stock</p>
              <div className="h-[250px] min-h-[250px] w-full flex-1 sm:min-h-[285px]"><Suspense fallback={<div className="grid h-full place-items-center text-xs text-muted">Loading forecast chart...</div>}><ForecastChart data={chartData} /></Suspense></div>
              <p className="mt-3 text-[10px] leading-relaxed text-muted">Forecasts include batches with a selling window and sales evidence. Demand goes to earlier-expiring batches first. Longer forecasts are grouped weekly.</p>
            </> : <ExpiryExposure buckets={expiryBuckets} selected={Boolean(selected)} hasStock={expiryBuckets.some((bucket) => bucket.units > 0)} />}
          </section>
          <section id="hub-pulse" className="panel p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-forest dark:text-accent">{activeHub === 'medical' ? 'Medical' : activeHub === 'shopping' ? 'Shopping' : 'Grocery'} hub pulse</p><h2 className="mt-1 text-sm font-semibold text-main">A quick read on this store</h2><p className="mt-1 text-[10px] text-muted">Stock and expiry signals update with each inventory refresh.</p></div><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#f1e2f2] text-forest dark:bg-[#49364f] dark:text-accent"><Sparkles size={16} /></span></div><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Units on hand</p><p className="mt-1 text-lg font-semibold tabular-nums text-main">{number(batches.reduce((sum, batch) => sum + (Number(batch.quantity) || 0), 0))}</p></div><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Healthy batches</p><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{number(batches.filter((batch) => statusOf(batch) === 'HEALTHY').length)}</p></div><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Need attention</p><p className="mt-1 text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-300">{number(riskCount)}</p></div><div className="rounded-xl bg-subtle/75 p-3"><p className="text-[9px] text-muted">Expiring in 7 days</p><p className="mt-1 text-lg font-semibold tabular-nums text-main">{number(batches.filter((batch) => Number(batch.quantity) > 0 && batch.predicted_expiry >= localDateISO() && Number(batch.waste_risk?.days_remaining) <= 7).length)}</p></div></div><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setAddStockOpen(true)} className="rounded-lg bg-forest px-3 py-2 text-[10px] font-semibold text-white hover:bg-forest-dark">Receive stock</button><button type="button" onClick={() => setRecordSaleOpen(true)} className="rounded-lg border border-line bg-panel px-3 py-2 text-[10px] font-semibold text-muted hover:text-main">Record sale</button><a href="#history" className="rounded-lg border border-line bg-panel px-3 py-2 text-[10px] font-semibold text-muted hover:text-main">Open activity log</a></div></section>
        </section>}

        <footer className="flex flex-wrap items-center justify-between gap-2 py-5 text-[9px] text-muted"><span>© 2026 Freshstock · Inventory intelligence</span><span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{dataSource === 'local' ? 'Browser storage active · this demo stays on this device' : dataSource === 'live' ? 'All systems operational · synced with inventory API' : 'Waiting for inventory API'}</span></footer>
      </div>
    </main>
    {currentPage === 'history' && <HistoryPage onBack={() => { window.location.hash = 'overview' }} />}
    {toast && <div role="status" className="fixed bottom-5 right-5 z-50 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/20 bg-panel px-4 py-3 text-xs font-medium text-main shadow-2xl"><span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><Check size={13} /></span><span>{toast}</span><a href="#history" className="ml-1 font-semibold text-forest underline underline-offset-2 dark:text-emerald-300">View history</a></div>}
    {alertCenterOpen && <AlertCenter staffEmail={user.email} onClose={() => setAlertCenterOpen(false)} />}
    {helpOpen && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false) }}><section role="dialog" aria-modal="true" aria-labelledby="help-title" className="max-h-[min(88vh,700px)] w-full max-w-[480px] overflow-y-auto rounded-2xl border border-line bg-panel p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-forest/10 text-forest dark:text-accent"><CircleHelp size={17} /></span><div><h2 id="help-title" className="text-sm font-semibold text-main">Dashboard help</h2><p className="mt-0.5 text-[10px] text-muted">A quick guide to Freshstock</p></div></div><button onClick={() => setHelpOpen(false)} className="icon-button" aria-label="Close help"><X size={15} /></button></div><div className="mt-5 space-y-3 text-[11px] leading-relaxed text-muted"><p><strong className="text-main">Overview:</strong> review live inventory, current risk, and expiry forecasts.</p><p><strong className="text-main">Live inventory:</strong> select the sync icon to refresh current database values. If the API is offline, the page keeps its last snapshot; a new store stays empty until its first stock is added.</p><p><strong className="text-main">FEFO inventory:</strong> batches are ordered by predicted expiry. Discounts, sales, and expired-stock disposals are saved to the store audit log.</p><p><strong className="text-main">History:</strong> use the History tab to filter shift activity or export reconciliation data.</p><p><strong className="text-main">Alert Center:</strong> open the bell for printable discount tags and simulated WhatsApp/email alert previews.</p></div><div className="mt-4 rounded-xl border border-line bg-subtle/60 p-4"><h3 className="text-[11px] font-semibold text-main">Core project architecture: Django + AI</h3><p className="mt-2 text-[10px] leading-relaxed text-muted"><strong className="text-main">Django</strong> is the Python framework for store rules and database records. <strong className="text-main">DRF</strong> connects the React screens to Django APIs; the Django ORM maps products, batches, sales, and activity into database tables.</p><p className="mt-2 text-[10px] leading-relaxed text-muted"><strong className="text-main">AI integration:</strong> scikit-learn forecasts demand from sales history when enough data exists; a temperature-based Q10 estimate adjusts effective expiry; label scanning uses optional Gemini/OpenAI vision or local OCR. Predictions support decisions and are not guaranteed shelf-life results.</p><p className="mt-2 rounded-lg bg-panel px-3 py-2 text-[10px] leading-relaxed text-muted"><strong className="text-main">Request path:</strong> React → DRF API → Django ORM → store database. {dataSource === 'live' ? 'Django API connected.' : 'This page is in browser demo mode; inventory is saved in this browser, and Django/scikit-learn run only when the API is connected.'}</p>{dataSource === 'live' ? <a href={djangoAdminUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-2 text-[10px] font-semibold text-white hover:bg-forest-dark">Open Django Admin <ExternalLink size={12}/></a> : <p className="mt-2 text-[10px] text-muted">To demonstrate Django Admin, run the backend and sign in at /admin/ using a Django superuser.</p>}</div><p className="mt-3 rounded-lg bg-subtle px-3 py-2 text-[10px] text-muted">Tip: the Django API runs on port 8003 locally and port 8000 in the container.</p><div className="mt-5 flex justify-end"><button onClick={() => setHelpOpen(false)} className="rounded-lg bg-forest px-4 py-2 text-[10px] font-semibold text-white hover:bg-forest-dark">Got it</button></div></section></div>}
    {addStockOpen && <AddStockModal products={productsForModal} defaultCategory={activeHub === 'medical' ? 'Pharmacy' : activeHub === 'shopping' ? 'Shopping' : 'Grocery'} onClose={() => setAddStockOpen(false)} onCreated={async () => { await refreshDashboard(); setAddStockOpen(false); setToast('Shipment received · stock added to history'); window.setTimeout(() => setToast(''), 5000) }} />}
    {csvImportOpen && <Suspense fallback={null}><InventoryCsvModal onClose={() => setCsvImportOpen(false)} onImported={async (result) => { acceptDashboard(result.dashboard); setCsvImportOpen(false); setToast(`${result.imported_batches ?? result.created_batches ?? 0} batches imported · audit history updated`); window.setTimeout(() => setToast(''), 5000) }} /></Suspense>}
    {settingsOpen && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false) }}><section role="dialog" aria-modal="true" aria-labelledby="store-settings-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-panel p-5 shadow-2xl"><div className="flex items-start justify-between"><div><h2 id="store-settings-title" className="text-sm font-semibold">Store settings</h2><p className="mt-1 text-[10px] text-muted">Manage sample data or prepare this store for a fresh inventory.</p></div><button onClick={() => setSettingsOpen(false)} className="icon-button" aria-label="Close settings"><X size={15} /></button></div><StoreSettings key={user.store?.slug} user={user} onUserChanged={onUserChanged}/><div className="mt-5 divide-y divide-line rounded-xl border border-line"><div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-[11px] font-semibold">Load Sample Demo Data</p><p className="mt-1 max-w-xs text-[9px] text-muted">Practice data can only be loaded when the store catalog is empty.</p></div><button onClick={() => { setSettingsOpen(false); loadDemoData() }} disabled={dashboard.products.length > 0} className="control h-9 px-3 text-[10px] font-semibold disabled:opacity-40">Load sample</button></div><div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-[11px] font-semibold text-red-700 dark:text-red-300">Clear All Store Data</p><p className="mt-1 max-w-xs text-[9px] text-muted">Removes products, batches, sales, and history. Staff accounts remain.</p></div><button onClick={() => { setSettingsOpen(false); clearStoreData() }} className="rounded-lg border border-red-500/20 px-3 py-2 text-[10px] font-semibold text-red-700 hover:bg-red-500/5 dark:text-red-300">Clear all data…</button></div></div></section></div>}
    {photoProduct && <PhotoEditor product={photoProduct} onClose={() => setPhotoProduct(null)} onSaved={(product) => {
      setDashboard((old) => ({ ...old, products: old.products.map((p) => p.id === product.id ? { ...p, image_url: product.image_url } : p),
        batches: old.batches.map((b) => b.product_id === product.id ? { ...b, image_url: product.image_url } : b) }))
      setToast('Product photo updated'); window.setTimeout(() => setToast(''), 3500)
    }}/>}
    {adjustBatch && <StockAdjustmentModal batch={adjustBatch} onClose={() => setAdjustBatch(null)} onUpdated={(data) => { acceptDashboard(data); setAdjustBatch(null); setToast("Stock count adjusted - reason saved to history"); window.setTimeout(() => setToast(""), 4000) }} />}
    {pickupQueueOpen && <PickupQueue onClose={() => setPickupQueueOpen(false)} />}
    {recordSaleOpen && <RecordSaleModal products={productsForModal} onClose={() => setRecordSaleOpen(false)} onRecorded={async (result) => { acceptDashboard(result.dashboard); setRecordSaleOpen(false); setToast(`Recorded ${result.sale.units_sold} units sold · FEFO stock updated`); window.setTimeout(() => setToast(''), 3000) }} />}
  </div>
}

export default function App() {
  const [user, setUser] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const { setCurrency } = useCurrency()
  useEffect(() => { if (user?.store?.currency) setCurrency(user.store.currency) }, [user?.store?.slug, user?.store?.currency, setCurrency])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', window.localStorage.getItem('freshstock-theme') === 'dark')
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => response.ok ? (await response.json()).user : null)
      .then((sessionUser) => { if (sessionUser) setUser(sessionUser) })
      .catch(() => {})
      .finally(() => setCheckingSession(false))
  }, [])

  const signOut = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch { /* Clear the local view even while offline. */ }
    localStorage.removeItem('freshstock-access-token')
    setUser(null)
  }

  if (checkingSession) return <main className="grid min-h-screen place-items-center bg-canvas text-main"><div className="flex items-center gap-2 text-xs text-muted"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />Checking secure session…</div></main>
  if (!user) return <AuthScreen onAuthenticated={setUser} />
  if (user.role === 'customer') return <CustomerPortal key={`${user.id}-${user.store?.slug}`} user={user} onLogout={signOut} onUserChanged={setUser} />
  return <InventoryDashboard key={`${user.id}-${user.store?.slug}`} user={user} onLogout={signOut} onUserChanged={setUser} />
}
