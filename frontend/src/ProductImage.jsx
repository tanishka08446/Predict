import { useState } from 'react'
import images from './data/productImages.json'

const categoryPhotos = [
  [/pharma|medic|health|tablet|vitamin|drug|medical|capsule/i, 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80'],
  [/fruit|berry|berries/i, 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=600&auto=format&fit=crop&q=80'],
  [/vegetable|produce|greens/i, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600&auto=format&fit=crop&q=80'],
  [/dairy|milk|ghee|cheese/i, 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600&auto=format&fit=crop&q=80'],
  [/nut|dry fruit/i, 'https://images.unsplash.com/photo-1599599810769-bcde5a160d32?w=600&auto=format&fit=crop&q=80'],
]
const general = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80'
export function ProductImage({ product, className = '' }) {
  const source = product.image_url || images[String(product.sku || '').toUpperCase()]
  const fallback = /^MED-/i.test(product.sku || '') ? categoryPhotos[0][1] : categoryPhotos.find(([pattern]) => pattern.test(`${product.category || ''} ${product.name || ''}`))?.[1] || general
  return <ImageWithFallback key={source || fallback} source={source} fallback={fallback} name={product.name || product.product_name || 'Product'} className={className}/>
}
function ImageWithFallback({ source, fallback, name, className }) {
  const [stage, setStage] = useState(source ? 0 : 1)
  if (stage === 2) return <span role="img" aria-label={name} className={`grid place-items-center bg-forest/10 text-forest dark:text-accent ${className}`}><svg width="35%" height="35%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v8l9 5 9-5V8M12 13v8"/></svg></span>
  return <img src={stage === 0 ? source : fallback} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setStage(stage + 1)} className={`object-cover ${className}`}/>
}
