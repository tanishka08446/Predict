import { useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { AlertCircle, Check, Download, FileSpreadsheet, LoaderCircle, UploadCloud, X } from 'lucide-react'

const REQUIRED = ['sku', 'product_name', 'category', 'base_price', 'quantity', 'printed_expiry']
const HEADER_ALIASES = {
  sku: ['sku', 'item_code', 'product_code'],
  product_name: ['product_name', 'product', 'item_name', 'item'],
  category: ['category', 'department'],
  base_price: ['base_price', 'unit_price', 'price'],
  optimal_temp: ['optimal_temp', 'target_temperature', 'target_temp'],
  quantity: ['quantity', 'qty', 'units'],
  printed_expiry: ['printed_expiry', 'expiry', 'expiry_date', 'printed_expiry_date'],
  current_temp: ['current_temp', 'storage_temperature', 'storage_temp'],
  received_date: ['received_date', 'date_received'],
  daily_demand_prior: ['daily_demand_prior', 'daily_demand_forecast', 'average_daily_sales', 'daily_demand'],
  image_url: ['image_url', 'product_image_url', 'image'],
}
const normalizeHeader = (value) => String(value || '').trim().toLowerCase().replace(/[°]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const csvCell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const defaultTempFor = (category) => /fruit|vegetable|dairy|meat|produce/i.test(String(category || '')) ? 4 : 20

function isoDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10)
  if (typeof value === 'number' && value > 0) {
    const date = XLSX.SSF.parse_date_code(value)
    if (date) return `${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`
  }
  const text = String(value ?? '').trim()
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  const local = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (local) return `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}`
  return text
}

async function toImportCsv(file) {
  if (file.name.toLowerCase().endsWith('.csv')) return file
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new Error('The workbook has no worksheet to import.')
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' })
  if (rows.length < 2) throw new Error('Add a header row and at least one inventory row to the worksheet.')
  const sourceHeaders = rows[0].map(normalizeHeader)
  const columns = Object.fromEntries(Object.entries(HEADER_ALIASES).map(([field, aliases]) => [field, sourceHeaders.findIndex((header) => aliases.includes(header))]))
  const missing = REQUIRED.filter((field) => columns[field] < 0)
  if (missing.length) throw new Error(`Missing required columns: ${missing.join(', ')}.`)
  const fields = ['sku', 'product_name', 'category', 'base_price', 'optimal_temp', 'quantity', 'printed_expiry', 'current_temp', 'received_date', 'daily_demand_prior', 'image_url']
  const dataRows = rows.slice(1).filter((row) => row.some((cell) => String(cell ?? '').trim()))
  if (!dataRows.length) throw new Error('The inventory worksheet has no batch rows yet.')
  const csvRows = [fields, ...dataRows.map((row) => {
    const category = columns.category >= 0 ? row[columns.category] : ''
    const target = columns.optimal_temp >= 0 && row[columns.optimal_temp] !== '' ? row[columns.optimal_temp] : defaultTempFor(category)
    return fields.map((field) => {
      let value = columns[field] >= 0 ? row[columns[field]] : ''
      if (field === 'optimal_temp' && value === '') value = target
      if (field === 'current_temp' && value === '') value = target
      return ['printed_expiry', 'received_date'].includes(field) && value !== '' ? isoDate(value) : value
    })
  })]
  const content = csvRows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  return new File([`\uFEFF${content}`], file.name.replace(/\.xlsx?$/i, '.csv'), { type: 'text/csv;charset=utf-8' })
}

export default function InventoryCsvModal({ onClose, onImported }) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const importFile = async (sourceFile) => {
    if (!sourceFile) return setError('Choose an Excel workbook or CSV file first.')
    if (sourceFile.size > 5 * 1024 * 1024) return setError('This file is larger than the 5 MB import limit.')
    setBusy(true)
    setError('')
    try {
      const csvFile = await toImportCsv(sourceFile)
      const form = new FormData()
      form.append('file', csvFile)
      const response = await fetch('/api/import-inventory-csv', { method: 'POST', credentials: 'include', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Inventory import failed.')
      await onImported(data)
    } catch (cause) {
      setError(cause.message || 'Inventory import failed.')
    } finally { setBusy(false) }
  }

  const submit = () => importFile(file)
  const importIncludedDataset = async () => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}data/freshstock-1000-mall-import.csv`)
      if (!response.ok) throw new Error('The included inventory dataset could not be loaded.')
      const dataset = await response.blob()
      await importFile(new File([dataset], 'freshstock-1000-mall-import.csv', { type: 'text/csv' }))
    } catch (cause) { setError(cause.message || 'The included inventory dataset could not be loaded.') }
  }

  const downloadTemplate = () => {
    const workbook = XLSX.utils.book_new()
    const inventory = XLSX.utils.aoa_to_sheet([['sku', 'product_name', 'category', 'base_price', 'optimal_temp', 'quantity', 'printed_expiry', 'current_temp', 'received_date']])
    inventory['!cols'] = [14, 28, 18, 14, 16, 12, 18, 16, 16].map((wch) => ({ wch }))
    XLSX.utils.book_append_sheet(workbook, inventory, 'Inventory import')
    const instructions = XLSX.utils.aoa_to_sheet([
      ['Freshstock inventory import'],
      ['Each inventory row adds one batch. Keep the column headers in row 1.'],
      ['Required columns: sku, product_name, category, base_price, quantity, printed_expiry'],
      ['Optional columns: optimal_temp, current_temp, received_date, daily_demand_forecast'],
      ['Expiry dates should be entered as Excel dates or YYYY-MM-DD.'],
      ['Rows with an existing SKU are added as batches to that product.'],
    ])
    instructions['!cols'] = [{ wch: 92 }]
    XLSX.utils.book_append_sheet(workbook, instructions, 'Instructions')
    XLSX.writeFile(workbook, 'freshstock-inventory-template.xlsx')
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="csv-title" className="my-auto w-full max-w-lg rounded-3xl border border-line bg-panel p-5 shadow-2xl sm:p-6">
      <header className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><FileSpreadsheet size={18} /></span><div><h2 id="csv-title" className="text-sm font-semibold text-main">Import inventory spreadsheet</h2><p className="mt-1 text-[10px] text-muted">Excel workbook or CSV · each row adds one batch.</p></div></div><button onClick={onClose} disabled={busy} className="icon-button" aria-label="Close import"><X size={15} /></button></header>
      <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files?.[0] || null); setError('') }} className="mt-5 flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-subtle/50 p-5 text-center hover:border-forest/30"><UploadCloud size={22} className="mb-2 text-forest dark:text-accent" /><span className="text-xs font-semibold text-main">{file?.name || 'Choose an Excel file or drop it here'}</span><span className="mt-1 text-[10px] text-muted">.xlsx, .xls, or .csv · maximum 5 MB</span></button>
      <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); setError('') }} />
      <div className="mt-4 rounded-xl bg-subtle p-3 text-[10px] leading-relaxed text-muted"><strong className="text-main">Required columns:</strong> sku, product_name, category, base_price, quantity, printed_expiry.<br /><strong className="text-main">Optional:</strong> optimal_temp, current_temp, received_date, daily_demand_forecast. Existing SKU rows add batches to that product.<br /><span className="mt-1 block">Printed expiry is kept as the label date. The workbook’s unverified AI date is not used; missing temperatures use broad category defaults, and its demand estimate is a low-confidence forecast prior. Since no receipt dates are supplied, import makes no claim about prior temperature exposure.</span><button type="button" onClick={downloadTemplate} className="mt-2 inline-flex items-center gap-1.5 font-semibold text-forest underline dark:text-emerald-300"><Download size={12} />Download Excel template</button></div>
      {error && <p role="alert" className="mt-3 flex gap-2 rounded-xl bg-red-500/10 p-3 text-[10px] text-red-700 dark:text-red-300"><AlertCircle size={14} />{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2"><button onClick={onClose} disabled={busy} className="control h-10 px-4 text-xs font-semibold text-muted">Cancel</button><button onClick={importIncludedDataset} disabled={busy} className="control inline-flex h-10 items-center gap-2 px-3 text-[10px] font-semibold disabled:opacity-50">{busy ? <LoaderCircle size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />}Import uploaded 1,000-row dataset</button><button onClick={submit} disabled={busy || !file} className="inline-flex h-10 items-center gap-2 rounded-xl bg-forest px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}{busy ? 'Importing…' : 'Import selected file'}</button></div>
    </section>
  </div>
}
