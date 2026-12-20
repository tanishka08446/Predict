import { createWorker } from 'tesseract.js'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'

export async function readLabelInBrowser(file) {
  const worker = await createWorker('eng', 1, {
    workerPath: new URL(workerUrl, location.href).href,
    corePath: new URL(coreUrl, location.href).href,
    workerBlobURL: false,
  })
  try {
    const { data: { text } } = await worker.recognize(file)
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    const dateMatch = text.match(/(?:exp(?:iry|iration)?|use by|best before)\s*[:.-]?\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/i)
    let expiry = ''
    if (dateMatch) {
      const parts = dateMatch[1].split(/[-/.]/)
      const [year, month, day] = parts[0].length === 4 ? parts : [parts[2], parts[1], parts[0]]
      const candidate = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')
      if (!Number.isNaN(Date.parse(candidate))) expiry = candidate
    }
    return {
      product_name: lines[0] || '',
      sku: text.match(/(?:SKU|item code)\s*[:#-]?\s*([a-z0-9-]+)/i)?.[1] || '',
      quantity: Number(text.match(/(?:qty|quantity)\s*[:#-]?\s*(\d+)/i)?.[1]) || '',
      printed_expiry: expiry,
      recommended_storage_temp: text.match(/(?:storage|store)\s*(?:at|temp(?:erature)?)?\s*[:#-]?\s*(-?\d+(?:\.\d+)?)\s*°?\s*C/i)?.[1] || '',
    }
  } finally { await worker.terminate() }
}
