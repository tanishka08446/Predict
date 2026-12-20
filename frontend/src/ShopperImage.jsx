import { useState } from 'react'
import { ShoppingBasket } from 'lucide-react'
import { resolveImage } from './imageCatalog.js'

// Named, product-specific Unsplash photos. The imported catalog contains
// repeated generic fruit photos for these varieties.
const namedPhotos = [
  [/green.*grape|grape.*green|sultana/i, 'photo-1675071491095-c13405f1f2f8'],
  [/(black|dark|purple).*grape|grape.*(black|dark|purple)/i, 'photo-1571552649017-7b868a384efd'],
  [/raspberr/i, 'photo-1753361722286-9f3ddd992bb6'],
]
export function shopperImageSource(product) {
  const named = namedPhotos.find(([pattern]) => pattern.test(product.name || ''))
  const source = product.image_url || ''
  if (named && (!source || /^https?:\/\/images\.unsplash\.com\//i.test(source))) {
    return `https://images.unsplash.com/${named[1]}?auto=format&fit=crop&w=800&q=85`
  }
  return source || resolveImage(product.name, product.category)
}

export default function ShopperImage({ product }) {
  const source = shopperImageSource(product)
  return <Photo key={source} source={source} name={product.name} />
}
function Photo({ source, name }) {
  const [failed, setFailed] = useState(false)
  return <div className="aspect-[4/3] w-full overflow-hidden bg-subtle">
    {failed ? <div role="img" aria-label={name} className="grid h-full place-items-center text-forest dark:text-accent"><ShoppingBasket size={32} strokeWidth={1.3}/></div>
      : <img src={source} alt={name} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-full w-full object-cover" />}
  </div>
}
